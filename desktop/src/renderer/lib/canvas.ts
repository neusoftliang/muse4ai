import { useSyncExternalStore } from "react";
import type { RefView } from "./composer";

export type Point = { x: number; y: number };
export type Mention = { key: string };
export type Prompt = (string | Mention)[];
export type Media = { key: string; title: string; type: "image" | "video"; reference?: RefView; assetId?: string; url: string };
export type Source = { nodeId: string; media: Media };
export type MediaUpload = { name: string; kind: "image" | "video"; status: "uploading" | "failed"; error?: string };
export type CanvasNode = Point & { id: string; title: string } & (
  | { type: "media"; media?: Media; upload?: MediaUpload; prompt?: Prompt; accountPref?: string }
  | { type: "image" | "video"; prompt: Prompt; inputs: Source[]; linkedNodes?: string[]; uploaded?: Media; accountPref?: string }
);
export type GenerationNode = Extract<CanvasNode, { prompt: Prompt }>;
export type Run = {
  requestId: string;
  nodeId: string;
  jobId?: string;
  input: { kind: "image" | "video"; mode: "text" | "reference"; prompt: string; referenceIds: string[]; accountPref?: string };
};
export type Board = { id: string; name: string; nodes: CanvasNode[]; view: Point & { zoom: number }; runs: Run[] };

const key = "muse4ai.canvas.v1";
function read(): { active: string | null; boards: Board[] } {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(parsed?.boards)) return parsed;
  } catch { /* Start with an empty workspace if the previous snapshot cannot be read. */ }
  return { active: null, boards: [] };
}
let state = read();
const listeners = new Set<() => void>();
const history = new Map<string, { past: CanvasNode[][]; future: CanvasNode[][]; group?: string }>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function save(next: typeof state) {
  localStorage.setItem(key, JSON.stringify(next));
  state = next;
  for (const listener of listeners) listener();
}

export function useCanvas() {
  return useSyncExternalStore(subscribe, () => state);
}

export function selectBoard(id: string) {
  save({ ...state, active: id });
}

export function createBoard(name: string) {
  const board: Board = { id: crypto.randomUUID(), name, nodes: [], view: { x: 0, y: 0, zoom: 1 }, runs: [] };
  save({ active: board.id, boards: [...state.boards, board] });
}

export function deleteBoard(id: string) {
  const index = state.boards.findIndex((board) => board.id === id);
  if (index < 0) return;
  const boards = state.boards.filter((board) => board.id !== id);
  const active = state.active === id ? (boards[index] ?? boards[index - 1])?.id ?? null : state.active;
  save({ active, boards });
  history.delete(id);
}

export function updateBoard(id: string, update: (board: Board) => Board) {
  if (!state.boards.some((board) => board.id === id)) return;
  save({ ...state, boards: state.boards.map((board) => board.id === id ? update(board) : board) });
}

export function boardHistory(id: string) {
  let entry = history.get(id);
  if (!entry) {
    entry = { past: [], future: [] };
    history.set(id, entry);
  }
  return entry;
}

export function editNodes(id: string, update: (nodes: CanvasNode[]) => CanvasNode[], group?: string) {
  const board = state.boards.find((item) => item.id === id);
  if (!board) return;
  const nodes = update(board.nodes);
  if (nodes === board.nodes) return;
  const stack = boardHistory(id);
  const past = group && stack.group === group ? stack.past : [...stack.past.slice(-49), board.nodes];
  history.set(id, { past, future: [], group });
  try {
    updateBoard(id, (item) => ({ ...item, nodes }));
  } catch (error) {
    history.set(id, stack);
    throw error;
  }
}

export function endEditGroup(id: string, group: string) {
  const stack = boardHistory(id);
  if (stack.group === group) delete stack.group;
}

export function stepHistory(id: string, redo: boolean) {
  const board = state.boards.find((item) => item.id === id);
  const stack = boardHistory(id);
  const source = redo ? stack.future : stack.past;
  const nodes = source.at(-1);
  if (!board || !nodes) return;
  history.set(id, redo
    ? { past: [...stack.past, board.nodes], future: source.slice(0, -1) }
    : { past: source.slice(0, -1), future: [...stack.future, board.nodes] });
  try {
    updateBoard(id, (item) => ({ ...item, nodes }));
  } catch (error) {
    history.set(id, stack);
    throw error;
  }
}

export function inputLabel(inputs: Source[], key: string, labels: { image: (n: number) => string; video: string }): string | null {
  const index = inputs.findIndex(({ media }) => media.key === key);
  if (index < 0) return null;
  return inputs[index].media.type === "video" ? labels.video : labels.image(inputs.slice(0, index + 1).filter(({ media }) => media.type === "image").length);
}

export function compilePrompt(prompt: Prompt, inputs: Source[], labels: Parameters<typeof inputLabel>[2]): string | null {
  const parts = prompt.map((part) => typeof part === "string" ? part : inputLabel(inputs, part.key, labels));
  return parts.includes(null) ? null : parts.join("").trim();
}
