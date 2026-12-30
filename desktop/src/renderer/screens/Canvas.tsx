import { ChevronDown, Download, Eye, Focus, Image, ImagePlus, MessageCircle, Minus, Pause, Pencil, Play, Plus, Redo2, Scissors, Sparkles, Trash2, Undo2, Upload, Video, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { t } from "@shared/i18n";
import { formatElapsed } from "@shared/format";
import { REF_MAX_BYTES } from "@shared/constants";
import { TERMINAL } from "@shared/jobMachine";
import type { Asset, Job } from "@shared/types";
import { Confirm, Dialog, Menu } from "../components/Overlay";
import { Button, Field } from "../components/ui";
import { ApiError, call } from "../lib/api";
import { boardHistory, compilePrompt, createBoard, deleteBoard, editNodes, endEditGroup, selectBoard, stepHistory, updateBoard, useCanvas, type Board, type CanvasNode, type GenerationNode, type Media, type Point, type Run, type Source } from "../lib/canvas";
import type { RefView } from "../lib/composer";
import { navigate } from "../lib/router";
import { pushToast, useUi } from "../lib/store";
import { useNow } from "../lib/hooks";
import { assetUrl, jobLabel, jobPhase, PHASES, thumbUrl } from "../lib/ui";
import { CanvasConversation, type CanvasRunDetail, type CanvasTurn } from "./CanvasConversation";
import { CanvasPrompt, type PromptReference } from "./CanvasPrompt";
import "./canvas.css";

const WIDTH = 300;
const PREVIEW_CENTER = 118;
const labels = { image: (n: number) => t("Ảnh tham chiếu {n}", { n }), get video() { return t("Video nguồn"); } };
type Gesture =
  | { type: "move"; start: Point; ids: string[]; node: CanvasNode; button: number; dragging: boolean; rename: boolean }
  | { type: "pan"; start: Point; origin: Point }
  | { type: "box"; start: Point }
  | { type: "wire"; nodeId: string; start: Point; dragging: boolean };

function failure(error: unknown) {
  pushToast({ tone: "danger", title: t("Không thực hiện được thao tác trên bảng"), body: error instanceof Error ? error.message : undefined });
}

function change(action: () => void) {
  try { action(); } catch (error) { failure(error); }
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function nodeTitle(type: "image" | "video") {
  return type === "image" ? t("Nút ảnh") : t("Nút video");
}

async function downloadMedia(media: Media) {
  try {
    const response = await fetch(media.url);
    if (!response.ok) throw new Error(String(response.status));
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const fallback = media.type === "video" ? "video.mp4" : "image.png";
    const name = media.title.trim() || fallback;
    link.href = url;
    link.download = /\.[a-z0-9]{2,5}$/i.test(name) ? name : `${name}.${fallback.split(".").pop()}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch (error) {
    failure(error);
  }
}

function MediaPreview({ media, onActivate, openToken, onVideo, onPlayback }: { media: Media; onActivate?: () => void; openToken: number; onVideo?: (element: HTMLVideoElement | null) => void; onPlayback?: (playing: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const thumbId = media.assetId ?? media.reference?.id;
  useEffect(() => { if (openToken > 0) setOpen(true); }, [openToken]);
  const reveal = onActivate ?? (() => setOpen(true));
  return <>
    {media.type === "video" ?
      open ? <>
        <video ref={onVideo} src={media.url} controls autoPlay preload="metadata" onPlay={() => onPlayback?.(true)} onPause={() => onPlayback?.(false)} onEnded={() => onPlayback?.(false)} />
        <div className="canvas-video-hit" onClick={(event) => { event.stopPropagation(); onActivate?.(); }} />
      </> :
        <button type="button" className="canvas-image-preview" onClick={reveal}
          aria-label={onActivate ? t("Mô tả nội dung cần tạo") : t("Phát video")}>
          {thumbId && !thumbFailed && <img src={thumbUrl(thumbId)} alt="" loading="lazy" draggable={false} onError={() => setThumbFailed(true)} />}
        </button> :
      <button type="button" className="canvas-image-preview" onClick={reveal}
        aria-label={onActivate ? t("Mô tả nội dung cần tạo") : t("Xem ảnh")}>
        <img src={thumbId && !thumbFailed ? thumbUrl(thumbId) : media.url} alt={media.title} loading="lazy" draggable={false} onError={() => setThumbFailed(true)} />
      </button>}
    {media.type === "image" && open && createPortal(<div className="canvas-lightbox" onPointerDown={(event) => event.stopPropagation()} onClick={() => setOpen(false)}>
      <button type="button" title={t("Đóng")} onClick={() => setOpen(false)}><X /></button>
      <img src={media.url} alt={media.title} />
    </div>, document.body)}
  </>;
}

function resultMedia(asset: Asset, index: number): Media {
  return { key: asset.id, assetId: asset.id, type: asset.kind === "video" ? "video" : "image", url: assetUrl(asset.id), title: asset.filename ?? t("Kết quả {n}", { n: index + 1 }) };
}

export function Canvas() {
  const { boards, active } = useCanvas();
  const board = boards.find((item) => item.id === active);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);

  function addBoard() {
    const base = t("Bảng chưa đặt tên");
    const names = new Set(boards.map((item) => item.name));
    let name = base;
    for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
    setNewName(name);
  }

  return <div className="canvas-shell">
    <header className="canvas-project-bar">
      {!board ? <span className="canvas-project-title">{t("Bảng sáng tạo")}</span> :
        renaming === board.id ? <input
          className="canvas-project-rename"
          aria-label={t("Tên bảng")}
          defaultValue={board.name}
          maxLength={120}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onBlur={(event) => {
            const name = event.currentTarget.value.trim();
            if (name && name !== board.name) change(() => updateBoard(board.id, (item) => ({ ...item, name })));
            setRenaming(null);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") event.currentTarget.value = board.name;
            if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
          }}
        /> :
        <Menu
          label={t("Dự án trên bảng")}
          trigger={(props) => <button {...props} type="button" className="canvas-project-trigger" title={board.name}>
            <span>{board.name}</span><ChevronDown size={15} aria-hidden />
          </button>}
          items={[
            { label: t("Bảng mới"), icon: <Plus size={15} />, onSelect: addBoard },
            { label: t("Đổi tên bảng"), icon: <Pencil size={14} />, onSelect: () => setRenaming(board.id) },
            { label: "", separator: true },
            ...boards.map((item) => ({
              label: item.name,
              checked: item.id === board.id,
              onSelect: () => { if (item.id !== board.id) change(() => selectBoard(item.id)); },
            })),
            { label: "", separator: true },
            { label: t("Xoá bảng"), icon: <Trash2 size={15} />, danger: true, onSelect: () => setDeleting(board) },
          ]}
        />}
    </header>
    {board ? <Workspace key={board.id} board={board} /> : <div className="canvas-start">
      <button type="button" onClick={addBoard}><Plus size={18} />{t("Bảng mới")}</button>
    </div>}
    {newName !== null && <Dialog
      open
      title={t("Bảng mới")}
      onClose={() => setNewName(null)}
      footer={<>
        <Button variant="ghost" onClick={() => setNewName(null)}>{t("Huỷ")}</Button>
        <Button variant="primary" type="submit" form="canvas-create-form" disabled={!newName.trim()}>{t("Tạo bảng")}</Button>
      </>}
    >
      <form id="canvas-create-form" onSubmit={(event) => {
        event.preventDefault();
        const name = newName.trim();
        if (!name) return;
        change(() => {
          createBoard(name);
          setNewName(null);
        });
      }}>
        <Field label={t("Tên bảng")} htmlFor="canvas-create-name">
          <input
            id="canvas-create-name"
            className="w-full rounded-md border border-line bg-surface px-3 py-2 text-ink focus:border-accent focus:outline-none"
            data-autofocus
            maxLength={120}
            value={newName}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setNewName(event.currentTarget.value)}
          />
        </Field>
      </form>
    </Dialog>}
    {deleting && <Confirm
      open
      danger
      title={t("Xoá bảng “{name}”?", { name: deleting.name })}
      body={t("Bố cục, nút và đường nối của bảng sẽ bị xoá vĩnh viễn. Kết quả đã tạo và lượt đã gửi vẫn có trong thư viện và hàng chờ.")}
      confirmLabel={t("Xoá bảng")}
      cancelLabel={t("Huỷ")}
      onCancel={() => setDeleting(null)}
      onConfirm={() => change(() => {
        deleteBoard(deleting.id);
        setDeleting(null);
      })}
    />}
  </div>;
}

function Workspace({ board }: { board: Board }) {
  const viewport = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<GenerationNode>(undefined);
  const uploadNodeId = useRef<string | null>(null);
  const uploadFiles = useRef(new Map<string, File>());
  const uploadingIds = useRef(new Set<string>());
  const [view, setView] = useState(board.view);
  const viewRef = useRef(view);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gesture = useRef<Gesture | undefined>(undefined);
  const suppressClick = useRef(false);
  const [point, setPoint] = useState<Point | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [menuNodeId, setMenuNodeId] = useState<string | null>(null);
  const [wireHover, setWireHover] = useState<{ id: string; ok: boolean } | null>(null);
  const [hotWire, setHotWire] = useState<{ key: string; x: number; y: number } | null>(null);
  const [previewOpen, setPreviewOpen] = useState<{ id: string; n: number } | null>(null);
  const [playing, setPlaying] = useState<Record<string, boolean>>({});
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const now = useNow(1000);
  const [importing, setImporting] = useState(false);
  const importLock = useRef(false);
  const [details, setDetails] = useState<Record<string, CanvasRunDetail>>({});
  const [chat, setChat] = useState<string | null>(null);
  const refreshRun = useRef<((run: Run) => void) | null>(null);
  const [preparing, setPreparing] = useState<string[]>([]);
  const [promptNodeId, setPromptNodeId] = useState<string | null>(null);
  const promptCard = useRef<HTMLElement>(null);
  const locked = useRef(new Set<string>());
  const connected = useUi((state) => state.connected);
  const accounts = useUi((state) => state.snap?.accounts ?? []);
  const chatConfig = useUi((state) => {
    const snap = state.snap;
    return snap ? `${snap.settings.bridgeHttpEnabled}:${snap.accounts.map(({ id, execMode }) => `${id}/${execMode}`).join(",")}` : "";
  });
  const stack = boardHistory(board.id);

  const rememberView = (next: Board["view"]) => {
    viewRef.current = next;
    setView(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = undefined;
      change(() => updateBoard(board.id, (item) => ({ ...item, view: viewRef.current })));
    }, 180);
  };
  useEffect(() => () => {
    if (saveTimer.current !== undefined) {
      clearTimeout(saveTimer.current);
      change(() => updateBoard(board.id, (item) => ({ ...item, view: viewRef.current })));
    }
  }, [board.id]);

  useEffect(() => {
    if (!connected) return;
    let ended = false;
    const inFlight = new Set<string>();
    const again = new Set<string>();
    const observed = new Map<string, CanvasRunDetail>();
    const load = async (run: Run) => {
      if (inFlight.has(run.requestId)) {
        again.add(run.requestId);
        return;
      }
      inFlight.add(run.requestId);
      try {
        const detail = await call<CanvasRunDetail | null>("canvas.run", { clientRequestId: run.requestId, jobId: run.jobId }, { quiet: true });
        if (!ended && detail) {
          observed.set(run.requestId, detail);
          setDetails((current) => ({ ...current, [run.requestId]: detail }));
          if (!run.jobId) change(() => updateBoard(board.id, (item) => ({
            ...item, runs: item.runs.map((entry) => entry.requestId === run.requestId ? { ...entry, jobId: detail.job.id } : entry),
          })));
        }
      } catch (error) {
        if (!ended && error instanceof ApiError && error.code === "not_found") {
          setDetails((current) => {
            const next = { ...current };
            delete next[run.requestId];
            return next;
          });
        }
      } finally {
        inFlight.delete(run.requestId);
        if (!ended && again.delete(run.requestId)) void load(run);
      }
    };
    refreshRun.current = (run) => void load(run);
    const off = window.muse.onEvents((events) => {
      const changed = new Set<string>();
      const conversations = new Set<string>();
      for (const { type, payload } of events) {
        if (type === "job" || type === "job.deleted") {
          const job = payload as Job;
          changed.add(job.id);
          if (job.conversationId) conversations.add(job.conversationId);
        } else if (type === "asset" || type === "asset.deleted") changed.add((payload as Asset).jobId);
      }
      if (!changed.size) return;
      for (const run of board.runs) {
        const detail = observed.get(run.requestId);
        if (!detail || changed.has(detail.job.id) || detail.turns.some(({ job }) => changed.has(job.id)) ||
          (detail.conversationId && conversations.has(detail.conversationId))) void load(run);
      }
    });
    for (const run of board.runs) void load(run);
    return () => { ended = true; refreshRun.current = null; off(); };
  }, [board.id, board.runs, connected, chatConfig]);

  const closePrompt = useCallback(() => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.matches(".canvas-prompt") && promptCard.current?.contains(focused)) {
      focused.blur();
    }
    setPromptNodeId(null);
  }, []);

  useEffect(() => {
    if (!promptNodeId) return;
    function dismiss(event: PointerEvent) {
      if (promptCard.current && !event.composedPath().includes(promptCard.current)) closePrompt();
    }
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [promptNodeId, closePrompt]);

  const edit = (update: (nodes: CanvasNode[]) => CanvasNode[]) => change(() => editNodes(board.id, update));
  const patchNode = (id: string, update: (node: CanvasNode) => CanvasNode) => edit((nodes) => nodes.map((node) => node.id === id ? update(node) : node));
  const patchGeneration = (id: string, update: (node: GenerationNode) => GenerationNode) => patchNode(id, (node) => node.type === "media" ? node : update(node));
  const clearMaterial = (id: string) => {
    edit((nodes) => nodes.map((node) => node.id === id && node.type !== "media" ? { ...node, uploaded: undefined } : node));
    updateBoard(board.id, (item) => ({ ...item, runs: item.runs.filter((run) => run.nodeId !== id) }));
  };
  const remove = (ids: string[]) => {
    if (!ids.length) return;
    if (promptNodeId && ids.includes(promptNodeId)) closePrompt();
    edit((nodes) => nodes.filter((node) => !ids.includes(node.id)).map((node) => node.type === "media" ? node : {
      ...node, inputs: node.inputs.filter((input) => !ids.includes(input.nodeId)),
      linkedNodes: node.linkedNodes?.filter((id) => !ids.includes(id)),
    }));
    setSelected([]);
    setMenuNodeId(null);
  };

  function toCanvas(client: Point) {
    const rect = viewport.current!.getBoundingClientRect();
    const current = viewRef.current;
    return { x: (client.x - rect.left - current.x) / current.zoom, y: (client.y - rect.top - current.y) / current.zoom };
  }

  function viewportBox() {
    const rect = viewport.current?.getBoundingClientRect();
    const live = viewRef.current;
    const nodeHeight = 34 + WIDTH * 9 / 16;
    return { width: rect?.width || 0, height: rect?.height || 0, live, nodeHeight };
  }

  function viewportCenter(): Point {
    const { width, height, live, nodeHeight } = viewportBox();
    return {
      x: ((width || 600) / 2 - live.x) / live.zoom - WIDTH / 2,
      y: ((height || 400) / 2 - live.y) / live.zoom - nodeHeight / 2,
    };
  }

  function insideViewport(point: Point) {
    const { width, height, live, nodeHeight } = viewportBox();
    if (width < 80 || height < 80) return true;
    const left = live.x + point.x * live.zoom;
    const top = live.y + point.y * live.zoom;
    return left >= 12 && top >= 12 && left + WIDTH * live.zoom <= width - 12 && top + nodeHeight * live.zoom <= height - 12;
  }

  function placement(nodes: CanvasNode[]) {
    const center = viewportCenter();
    const { nodeHeight } = viewportBox();
    const overlaps = (point: Point) => nodes.some((node) => Math.abs(point.x - node.x) < WIDTH + 16 && Math.abs(point.y - node.y) < nodeHeight + 16);
    if (!overlaps(center)) return center;
    const stepX = WIDTH + 24;
    const stepY = nodeHeight + 24;
    for (let ring = 1; ring <= 3; ring++) {
      for (const point of [
        { x: center.x + ring * stepX, y: center.y },
        { x: center.x - ring * stepX, y: center.y },
        { x: center.x, y: center.y - ring * stepY },
        { x: center.x, y: center.y + ring * stepY },
      ]) {
        if (insideViewport(point) && !overlaps(point)) return point;
      }
    }
    return center;
  }

  function showInView(point: Point) {
    const { width, height, live, nodeHeight } = viewportBox();
    if (width < 80 || height < 80 || insideViewport(point)) return;
    rememberView({
      zoom: live.zoom,
      x: width / 2 - (point.x + WIDTH / 2) * live.zoom,
      y: height / 2 - (point.y + nodeHeight / 2) * live.zoom,
    });
  }

  function add(type: "image" | "video", from?: CanvasNode) {
    const id = crypto.randomUUID();
    const bounds = viewport.current!.getBoundingClientRect();
    const live = viewRef.current;
    const spacing = WIDTH + 96;
    const placeLeft = from && (from.x + spacing + WIDTH) * live.zoom + live.x > bounds.width &&
      (from.x - spacing) * live.zoom + live.x >= 16;
    let placed: Point | undefined;
    edit((nodes) => {
      const position = from ? { x: from.x + (placeLeft ? -spacing : spacing), y: from.y } : placement(nodes);
      while (from && nodes.some((node) => Math.abs(node.x - position.x) < WIDTH + 20 && Math.abs(node.y - position.y) < 240)) {
        position.y += 250;
      }
      placed = position;
      return [...nodes, { id, type, title: nodeTitle(type), prompt: [], inputs: [], accountPref: "auto", linkedNodes: from ? [from.id] : undefined, ...position }];
    });
    if (!from && placed) showInView(placed);
    setSelected([id]);
    setMenuNodeId(null);
  }

  function pickFiles(target?: GenerationNode) {
    uploadTarget.current = target;
    const input = fileInput.current!;
    input.multiple = !target;
    input.accept = target?.type === "image" ? "image/png,image/jpeg,image/webp"
      : target?.type === "video" ? "video/mp4,.mp4" : "image/png,image/jpeg,image/webp,video/mp4,.mp4";
    input.click();
  }

  function fileKind(file: File): "image" | "video" | null {
    if (file.type.startsWith("video/") || /\.(mp4|mov|webm|avi|mkv)$/i.test(file.name)) return "video";
    if (file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name)) return "image";
    return null;
  }

  function updateMedia(id: string, update: (node: Extract<CanvasNode, { type: "media" }>) => CanvasNode) {
    updateBoard(board.id, (item) => ({ ...item, nodes: item.nodes.map((node) => node.id === id && node.type === "media" ? update(node) : node) }));
  }

  async function uploadMediaFile(nodeId: string, file: File) {
    const kind = fileKind(file) === "video" ? "video" : "image";
    uploadFiles.current.set(nodeId, file);
    uploadingIds.current.add(nodeId);
    updateMedia(nodeId, (node) => ({ ...node, title: file.name, media: undefined, upload: { name: file.name, kind, status: "uploading" } }));
    try {
      if (file.size > REF_MAX_BYTES) throw new Error(t("Tệp tham chiếu lớn hơn 20 MB"));
      const filePath = window.muse?.pathForFile(file) ?? "";
      const reference = filePath
        ? await call<RefView>("reference.addPath", { filePath }, { quiet: true })
        : await call<RefView>("reference.addBytes", { data: await readFile(file), name: file.name }, { quiet: true });
      const type = reference.mime === "video/mp4" ? "video" : "image";
      if (kind === "video" && type !== "video") throw new Error(t("Chỉ nhận video MP4"));
      if (kind === "image" && type !== "image") throw new Error(t("Hãy chọn một tệp cùng loại với nút"));
      uploadFiles.current.delete(nodeId);
      updateMedia(nodeId, (node) => ({ ...node, title: file.name, upload: undefined, media: { key: reference.id, reference, title: file.name, type, url: reference.url } }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      updateMedia(nodeId, (node) => ({ ...node, upload: { name: file.name, kind: node.upload?.kind ?? kind, status: "failed", error: message } }));
    } finally {
      uploadingIds.current.delete(nodeId);
    }
  }

  function retryUpload(id: string) {
    const file = uploadFiles.current.get(id);
    if (file) {
      void uploadMediaFile(id, file);
      return;
    }
    const node = board.nodes.find((item) => item.id === id);
    uploadNodeId.current = id;
    const input = fileInput.current!;
    input.multiple = false;
    input.accept = node?.type === "media" && node.upload?.kind === "video" ? "video/mp4,.mp4" : "image/png,image/jpeg,image/webp";
    input.click();
  }

  async function importFiles(files: File[], target?: GenerationNode) {
    if (!files.length) return;
    const retryId = uploadNodeId.current;
    uploadNodeId.current = null;
    if (retryId) {
      await uploadMediaFile(retryId, files[0]);
      return;
    }
    const videos = files.filter((file) => fileKind(file) === "video");
    if (target && (files.length !== 1 || !!videos.length !== (target.type === "video"))) {
      failure(new Error(t("Hãy chọn một tệp cùng loại với nút")));
      return;
    }
    if (videos.length > 1 || files.length - videos.length > 10) {
      failure(new Error(t("Mỗi lần thêm tối đa 10 ảnh và 1 video")));
      return;
    }
    if (target) {
      if (importLock.current) return;
      importLock.current = true;
      setImporting(true);
      try {
        const file = files[0];
        if (file.size > REF_MAX_BYTES) throw new Error(t("Tệp tham chiếu lớn hơn 20 MB"));
        const filePath = window.muse?.pathForFile(file) ?? "";
        const reference = filePath
          ? await call<RefView>("reference.addPath", { filePath }, { quiet: true })
          : await call<RefView>("reference.addBytes", { data: await readFile(file), name: file.name }, { quiet: true });
        const type = reference.mime === "video/mp4" ? "video" : "image";
        if (type !== target.type) throw new Error(t("Hãy chọn một tệp cùng loại với nút"));
        patchGeneration(target.id, (node) => ({ ...node, uploaded: { key: reference.id, reference, title: file.name, type, url: reference.url } }));
      } catch (error) {
        failure(error);
      } finally {
        importLock.current = false;
        setImporting(false);
      }
      return;
    }
    const picked = files.flatMap((file) => {
      const kind = fileKind(file);
      return kind ? [{ file, kind }] : [];
    });
    if (!picked.length) {
      failure(new Error(t("Hãy chọn một tệp cùng loại với nút")));
      return;
    }
    const created: { id: string; file: File }[] = [];
    let focus: Point | undefined;
    edit((nodes) => {
      const next = [...nodes];
      for (const item of picked) {
        const id = crypto.randomUUID();
        const position = placement(next);
        if (!focus) focus = position;
        created.push({ id, file: item.file });
        next.push({ ...position, id, type: "media", title: item.file.name, upload: { name: item.file.name, kind: item.kind, status: "uploading" } });
      }
      return next;
    });
    if (focus) showInView(focus);
    setSelected(created.map((item) => item.id));
    await Promise.all(created.map((item) => uploadMediaFile(item.id, item.file)));
  }

  function wireBlock(targetId: string, upstreamId: string): "ok" | "skip" | "image" | "cycle" {
    const target = board.nodes.find((node) => node.id === targetId);
    const upstream = board.nodes.find((node) => node.id === upstreamId);
    if (!upstream || !target || target.type === "media" || targetId === upstreamId ||
      target.linkedNodes?.includes(upstreamId) || target.inputs.some((input) => input.nodeId === upstreamId)) return "skip";
    const upstreamType = upstream.type === "media" ? (upstream.media?.type ?? upstream.upload?.kind ?? "image") : upstream.type;
    if (upstreamType === "video" && target.type === "image") return "image";
    const visited = new Set<string>();
    const queue = [upstreamId];
    for (const id of queue) {
      if (id === targetId) return "cycle";
      if (visited.has(id)) continue;
      visited.add(id);
      const node = board.nodes.find((item) => item.id === id);
      if (node && node.type !== "media") queue.push(...node.linkedNodes ?? []);
    }
    return "ok";
  }

  function connect(targetId: string, upstreamId: string) {
    const block = wireBlock(targetId, upstreamId);
    if (block === "image") failure(new Error(t("Nút ảnh chỉ nhận ảnh tham chiếu")));
    else if (block === "cycle") failure(new Error(t("Không thể nối thành vòng lặp")));
    else if (block === "ok") patchGeneration(targetId, (node) => ({ ...node, linkedNodes: [...node.linkedNodes ?? [], upstreamId] }));
  }

  function inputOrder(node: GenerationNode, index: number, delta: number) {
    const inputs = [...node.inputs];
    [inputs[index], inputs[index + delta]] = [inputs[index + delta], inputs[index]];
    patchGeneration(node.id, (item) => ({ ...item, inputs }));
  }

  async function send(run: Run) {
    const [jobId] = await call<string[]>("canvas.createJob", { ...run.input, clientRequestId: run.requestId }, { quiet: true });
    updateBoard(board.id, (item) => ({ ...item, runs: item.runs.map((entry) => entry.requestId === run.requestId ? { ...entry, jobId } : entry) }));
  }

  async function generate(node: GenerationNode, inputs: Source[], pending?: Run) {
    if (locked.current.has(node.id)) return;
    locked.current.add(node.id);
    setPreparing((current) => [...current, node.id]);
    try {
      if (pending) {
        await send(pending);
        return;
      }
      if (node.linkedNodes?.some((id) => !outputs.has(id))) throw new Error(t("Nút đã nối chưa có kết quả"));
      const prompt = compilePrompt(node.prompt, inputs, labels);
      if (prompt === null) throw new Error(t("Hãy sửa hoặc bỏ tham chiếu không còn"));
      if (!prompt) throw new Error(t("Nhập mô tả trước khi tạo"));
      const videoCount = inputs.filter(({ media }) => media.type === "video").length;
      if (videoCount > 1 || inputs.length - videoCount > 10) throw new Error(t("Nút này đã đủ tệp tham chiếu"));
      if (videoCount && inputs.length > 4) throw new Error(t("Sửa video nhận tối đa 1 MP4 và 3 ảnh"));
      const referenceIds = [...new Set(await Promise.all(inputs.map(async ({ media }) => media.reference?.id ??
        (await call<RefView>("reference.fromAsset", { assetId: media.assetId }, { quiet: true })).id)))];
      const available = await call<string[]>("canvas.availableReferences", { referenceIds }, { quiet: true });
      if (available.length !== referenceIds.length) throw new Error(t("Một hoặc nhiều tệp tham chiếu không còn trên máy"));
      const run: Run = {
        requestId: crypto.randomUUID(),
        nodeId: node.id,
        input: { kind: node.type, mode: referenceIds.length ? "reference" : "text", prompt, referenceIds, accountPref: node.accountPref || "auto" },
      };
      updateBoard(board.id, (item) => ({ ...item, runs: [...item.runs, run] }));
      try {
        await send(run);
      } catch (error) {
        // A rejected IPC reply is definitive. A lost reply leaves the same request ID available for reconciliation.
        if (error instanceof ApiError && error.code !== "no_bridge") {
          updateBoard(board.id, (item) => ({ ...item, runs: item.runs.filter((entry) => entry.requestId !== run.requestId) }));
        }
        throw error;
      }
    } catch (error) {
      failure(error);
    } finally {
      locked.current.delete(node.id);
      setPreparing((current) => current.filter((id) => id !== node.id));
    }
  }

  function videoMediaSource(node: Extract<CanvasNode, { type: "media" }>): Source | null {
    if (node.media?.type !== "video") return null;
    return { nodeId: node.id, media: { ...node.media, key: `node:${node.id}`, title: node.title } };
  }

  function generationInputs(node: GenerationNode): Source[] {
    const linked = (node.linkedNodes ?? []).flatMap((id) => {
      const media = outputs.get(id);
      return media ? [{ nodeId: id, media: { ...media, key: `node:${id}`, title: nodesById.get(id)?.title ?? media.title } }] : [];
    });
    return [...node.inputs, ...(node.uploaded ? [{ nodeId: node.id, media: node.uploaded }] : []), ...linked];
  }

  async function generateFromVideoMedia(mediaNode: Extract<CanvasNode, { type: "media" }>, prompt: GenerationNode["prompt"]) {
    const source = videoMediaSource(mediaNode);
    if (!source) return;
    const accountPref = mediaNode.accountPref || "auto";
    let target = board.nodes.find((item): item is GenerationNode => item.type === "video" && (item.linkedNodes ?? []).includes(mediaNode.id));
    if (!target) {
      const id = crypto.randomUUID();
      const spacing = WIDTH + 96;
      const position = { x: mediaNode.x + spacing, y: mediaNode.y };
      while (board.nodes.some((node) => Math.abs(node.x - position.x) < WIDTH + 20 && Math.abs(node.y - position.y) < 240)) position.y += 250;
      target = { id, type: "video", title: nodeTitle("video"), prompt, inputs: [], accountPref, linkedNodes: [mediaNode.id], ...position };
      const created = target;
      edit((nodes) => [...nodes.map((item) => item.id === mediaNode.id && item.type === "media" ? { ...item, prompt, accountPref } : item), created]);
      showInView(position);
    } else {
      const linkedNodes = [mediaNode.id, ...(target.linkedNodes ?? []).filter((id) => id !== mediaNode.id)];
      const next = { ...target, prompt, accountPref, linkedNodes };
      target = next;
      edit((nodes) => nodes.map((item) => {
        if (item.id === mediaNode.id && item.type === "media") return { ...item, prompt, accountPref };
        if (item.id === next.id && item.type === "video") return next;
        return item;
      }));
    }
    const inputs = [source, ...generationInputs(target).filter((item) => item.nodeId !== mediaNode.id)];
    await generate({ ...target, prompt, accountPref }, inputs);
  }

  function startBlank(event: ReactPointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest(".canvas-node,.canvas-dock,.canvas-history")) return;
    if (event.button !== 0 && event.button !== 1) return;
    setMenuNodeId(null);
    const start = { x: event.clientX, y: event.clientY };
    gesture.current = event.shiftKey && event.button === 0 ? { type: "box", start } : { type: "pan", start, origin: viewRef.current };
    setPoint(start);
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function startNode(event: ReactPointerEvent, node: CanvasNode) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    suppressClick.current = false;
    const ids = event.shiftKey ? [...new Set([...selected, node.id])] : selected.includes(node.id) ? selected : [node.id];
    setSelected(ids);
    const start = { x: event.clientX, y: event.clientY };
    gesture.current = { type: "move", start, ids, node, button: event.button, dragging: false, rename: event.target instanceof HTMLInputElement };
    setPoint(start);
    viewport.current?.focus({ preventScroll: true });
    viewport.current?.setPointerCapture(event.pointerId);
  }

  function startWire(event: ReactPointerEvent, nodeId: string) {
    if (event.button !== 0) return;
    event.stopPropagation();
    const start = { x: event.clientX, y: event.clientY };
    gesture.current = { type: "wire", nodeId, start, dragging: false };
    viewport.current?.setPointerCapture(event.pointerId);
  }

  function track(event: ReactPointerEvent) {
    const current = gesture.current;
    if (!current) return;
    const next = { x: event.clientX, y: event.clientY };
    if ((current.type === "wire" || current.type === "move") && !current.dragging) {
      if (Math.hypot(next.x - current.start.x, next.y - current.start.y) < 5) return;
      current.dragging = true;
      if (current.type === "wire") setMenuNodeId(null);
    }
    setPoint(next);
    if (current.type === "wire" && current.dragging) {
      const hovered = document.elementFromPoint(next.x, next.y)?.closest<HTMLElement>("[data-node]");
      const id = hovered?.dataset.node;
      setWireHover((prev) => {
        const nextHover = id ? { id, ok: wireBlock(id, current.nodeId) === "ok" } : null;
        return prev?.id === nextHover?.id && prev?.ok === nextHover?.ok ? prev : nextHover;
      });
    }
    if (current.type === "pan") {
      rememberView({ zoom: view.zoom, x: current.origin.x + next.x - current.start.x, y: current.origin.y + next.y - current.start.y });
    }
  }

  function finish(event: ReactPointerEvent) {
    const current = gesture.current;
    if (!current) return;
    gesture.current = undefined;
    setPoint(null);
    setWireHover(null);
    const delta = { x: (event.clientX - current.start.x) / view.zoom, y: (event.clientY - current.start.y) / view.zoom };
    const moved = Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y) >= 5;
    if (current.type === "move") {
      if (moved) {
        suppressClick.current = true;
        edit((nodes) => nodes.map((node) => current.ids.includes(node.id) ? { ...node, x: node.x + delta.x, y: node.y + delta.y } : node));
      } else if (current.rename) {
        document.querySelector<HTMLInputElement>(`[data-node="${current.node.id}"] .canvas-node-head input`)?.focus();
      } else if (current.button === 0 && (current.node.type !== "media" || current.node.media?.type === "video")) {
        setPromptNodeId(current.node.id);
      }
    } else if (current.type === "box") {
      const start = toCanvas(current.start);
      const end = toCanvas({ x: event.clientX, y: event.clientY });
      setSelected(board.nodes.filter((node) => node.x + WIDTH >= Math.min(start.x, end.x) && node.x <= Math.max(start.x, end.x) &&
        node.y + 204 >= Math.min(start.y, end.y) && node.y <= Math.max(start.y, end.y)).map((node) => node.id));
    } else if (current.type === "wire") {
      const hovered = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-node]");
      if (current.dragging && hovered?.dataset.node) connect(hovered.dataset.node, current.nodeId);
      else if (!current.dragging) setMenuNodeId(current.nodeId);
    } else if (current.type === "pan" && !delta.x && !delta.y) setSelected([]);
  }

  function zoomBy(factor: number, client?: Point) {
    const rect = viewport.current!.getBoundingClientRect();
    const origin = client ?? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const anchor = toCanvas(origin);
    const zoom = Math.max(0.12, Math.min(2.5, viewRef.current.zoom * factor));
    rememberView({ zoom, x: origin.x - rect.left - anchor.x * zoom, y: origin.y - rect.top - anchor.y * zoom });
  }

  useEffect(() => {
    const target = viewport.current!;
    const wheel = (event: WheelEvent) => {
      if ((event.target as HTMLElement).closest(".canvas-prompt,.canvas-mentions,.canvas-node-body,.canvas-history")) return;
      event.preventDefault();
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 800 : 1;
      if (event.ctrlKey) {
        zoomBy(Math.exp(-event.deltaY * scale * 0.01), { x: event.clientX, y: event.clientY });
        return;
      }
      const current = viewRef.current;
      rememberView({ zoom: current.zoom, x: current.x - event.deltaX * scale, y: current.y - event.deltaY * scale });
    };
    target.addEventListener("wheel", wheel, { passive: false });
    return () => target.removeEventListener("wheel", wheel);
  }, [board.id]);

  function fit() {
    const rect = viewport.current!.getBoundingClientRect();
    if (!board.nodes.length) return rememberView({ x: 0, y: 0, zoom: 1 });
    const left = Math.min(...board.nodes.map((node) => node.x));
    const top = Math.min(...board.nodes.map((node) => node.y));
    const right = Math.max(...board.nodes.map((node) => node.x + WIDTH));
    const bottom = Math.max(...board.nodes.map((node) => {
      const viewNode = viewport.current?.querySelector<HTMLElement>(`[data-node="${node.id}"]`);
      return node.y + (viewNode?.offsetHeight ?? 200);
    }));
    const zoom = Math.max(0.12, Math.min(1, (rect.width - 48) / (right - left), (rect.height - 112) / (bottom - top)));
    rememberView({ zoom, x: (rect.width - (right - left) * zoom) / 2 - left * zoom, y: (rect.height - 64 - (bottom - top) * zoom) / 2 - top * zoom });
  }

  const current = gesture.current;
  const positions = new Map(board.nodes.map((node) => [node.id, current?.type === "move" && current.dragging && point && current.ids.includes(node.id)
    ? { x: node.x + (point.x - current.start.x) / view.zoom, y: node.y + (point.y - current.start.y) / view.zoom }
    : node]));
  const wire = (from: Point, to: Point) => {
    const bend = Math.max(48, Math.abs(to.x - from.x) / 2);
    return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
  };
  const origin = (node: Point) => ({ x: node.x + WIDTH + 16, y: node.y + PREVIEW_CENTER });
  const destination = (node: Point) => ({ x: node.x, y: node.y + PREVIEW_CENTER });
  const results = new Map<string, { asset: Asset; run: Run }>();
  const outputAssets = new Map<string, Asset>();
  const outputs = new Map<string, Media>();
  const nodesById = new Map(board.nodes.map((node) => [node.id, node]));
  for (const node of board.nodes) {
    const fallback = node.type === "media" ? node.media : node.uploaded;
    if (fallback) outputs.set(node.id, fallback);
  }
  for (const run of board.runs) {
    const detail = details[run.requestId];
    const node = nodesById.get(run.nodeId);
    if (!detail || !node || node.type === "media") continue;
    for (const { job, assets } of [detail, ...detail.turns]) {
      if (job.state !== "completed") continue;
      for (const asset of assets) {
        if (asset.kind === "file" || asset.missing || asset.trashedAt) continue;
        if ((results.get(node.id)?.asset.createdAt ?? -Infinity) <= asset.createdAt) results.set(node.id, { asset, run });
        if (asset.kind === node.type && (outputAssets.get(node.id)?.createdAt ?? -Infinity) <= asset.createdAt) outputAssets.set(node.id, asset);
      }
    }
  }
  for (const [id, asset] of outputAssets) outputs.set(id, resultMedia(asset, 0));
  const rect = viewport.current?.getBoundingClientRect();

  const chatRun = board.runs.find((run) => run.requestId === chat);
  const chatDetail = chatRun && board.nodes.some((node) => node.id === chatRun.nodeId) ? details[chatRun.requestId] : undefined;

  function messageSent(run: Run, turn: CanvasTurn) {
    setDetails((current) => {
      const detail = current[run.requestId];
      if (!detail || detail.turns.some(({ job }) => job.id === turn.job.id)) return current;
      return { ...current, [run.requestId]: { ...detail, turns: [...detail.turns, turn] } };
    });
    refreshRun.current?.(run);
  }

  const gridStep = Math.max(8, 24 * view.zoom);
  const wires = board.nodes.flatMap((node) => node.type === "media" ? [] : [...new Set([...node.inputs.map((input) => input.nodeId), ...node.linkedNodes ?? []])].flatMap((id) => {
    const start = positions.get(id);
    const end = positions.get(node.id);
    if (!start || !end) return [];
    const from = origin(start);
    const to = destination(end);
    return [{ key: `${node.id}/${id}`, targetId: node.id, upstreamId: id, d: wire(from, to) }];
  }));
  const hovered = wires.find((item) => item.key === hotWire?.key);
  const placeCut = (key: string, event: ReactPointerEvent) => {
    const at = toCanvas({ x: event.clientX, y: event.clientY });
    setHotWire({ key, x: at.x, y: at.y });
  };
  const wireUnderPointer = (key: string, event: ReactPointerEvent) => document.elementsFromPoint(event.clientX, event.clientY)
    .some((node) => node instanceof Element && node.closest(".canvas-wire")?.getAttribute("data-wire") === key);
  const keepWire = (event: ReactPointerEvent) => {
    const next = event.relatedTarget;
    if (next instanceof Element && next.closest(".canvas-wire, .canvas-wire-cut")) return;
    setHotWire(null);
  };
  const followCut = (key: string, event: ReactPointerEvent) => {
    if (!wireUnderPointer(key, event)) {
      setHotWire(null);
      return;
    }
    placeCut(key, event);
  };
  const disconnect = (targetId: string, upstreamId: string) => {
    setHotWire(null);
    edit((nodes) => nodes.map((node) => node.id === targetId && node.type !== "media" ? {
      ...node,
      linkedNodes: node.linkedNodes?.filter((id) => id !== upstreamId),
      inputs: node.inputs.filter((input) => input.nodeId !== upstreamId),
    } : node));
  };
  return <div className="canvas-workspace-wrap"><div className={`canvas-workspace ${current?.type === "wire" && current.dragging ? "is-wiring" : ""}`} ref={viewport} tabIndex={0} aria-label={t("Bảng sáng tạo")}
    style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${gridStep}px ${gridStep}px` }}
    onPointerDown={startBlank} onPointerMove={track} onPointerUp={finish}
    onPointerCancel={() => { gesture.current = undefined; setPoint(null); setMenuNodeId(null); setWireHover(null); }}
    onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
    onDrop={(event) => { if (event.dataTransfer.files.length) { event.preventDefault(); void importFiles([...event.dataTransfer.files]); } }}
    onKeyDown={(event) => {
      if (event.key === "Escape" && !event.nativeEvent.isComposing && promptCard.current?.contains(event.target as Node)) {
        closePrompt();
        event.currentTarget.focus({ preventScroll: true });
        return;
      }
      if ((event.target as HTMLElement).closest("input,textarea,[contenteditable=true]")) return;
      if ((event.metaKey || event.ctrlKey) && ["z", "y"].includes(event.key.toLowerCase())) {
        event.preventDefault();
        change(() => stepHistory(board.id, event.shiftKey || event.key.toLowerCase() === "y"));
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        remove(selected);
      } else if (event.key === "Escape") { closePrompt(); setMenuNodeId(null); setSelected([]); }
    }}>
    <input hidden ref={fileInput} type="file" multiple accept="image/png,image/jpeg,image/webp,video/mp4,.mp4"
      onChange={(event) => {
        const files = [...(event.currentTarget.files ?? [])];
        const target = uploadTarget.current;
        uploadTarget.current = undefined;
        event.currentTarget.value = "";
        if (!files.length) uploadNodeId.current = null;
        void importFiles(files, target);
      }} />
    <div className="canvas-world" style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.zoom})` }}>
      <svg className="canvas-wires" aria-hidden="true">
        {wires.map((item) => <g key={item.key} className="canvas-wire" data-wire={item.key} onPointerEnter={(event) => placeCut(item.key, event)} onPointerMove={(event) => placeCut(item.key, event)} onPointerLeave={keepWire} onPointerDown={(event) => event.stopPropagation()}>
          <path className="canvas-wire-hit" d={item.d} />
          <path className={`canvas-wire-line ${hotWire?.key === item.key ? "is-hot" : ""}`} d={item.d} />
        </g>)}
        {current?.type === "wire" && current.dragging && point && positions.has(current.nodeId) && <path className="is-draft" d={wire(origin(positions.get(current.nodeId)!), toCanvas(point))} />}
      </svg>
      {hovered && hotWire && <button type="button" className="canvas-wire-cut" data-label={t("Cắt đường nối")} aria-label={t("Cắt đường nối")}
        style={{ left: hotWire.x, top: hotWire.y }}
        onPointerDown={(event) => event.stopPropagation()}
        onPointerMove={(event) => followCut(hovered.key, event)}
        onPointerLeave={keepWire}
        onClick={() => disconnect(hovered.targetId, hovered.upstreamId)}>
        <Scissors size={14} aria-hidden />
      </button>}
      {board.nodes.map((node) => {
        const pos = positions.get(node.id)!;
        const runs = board.runs.filter((run) => run.nodeId === node.id);
        const pending = runs.find((run) => !run.jobId && !details[run.requestId]);
        const running = runs.some((run) => {
          const detail = details[run.requestId];
          return detail ? !TERMINAL.has(detail.job.state) : !!run.jobId;
        });
        const busy = preparing.includes(node.id);
        const generating = node.type !== "media" && (busy || running || !!pending);
        const mostRecent = runs.at(-1);
        const status = mostRecent ? details[mostRecent.requestId] : undefined;
        const latest = results.get(node.id);
        const conversation = latest?.run ?? runs.findLast((run) => details[run.requestId]?.job.state === "completed");
        const preview = node.type === "media" ? node.media : latest ? resultMedia(latest.asset, 0) : node.uploaded;
        const linked = node.type === "media" ? [] : (node.linkedNodes ?? []).flatMap((id) => {
          const media = outputs.get(id);
          return media ? [{ nodeId: id, media: { ...media, key: `node:${id}`, title: nodesById.get(id)?.title ?? media.title } }] : [];
        });
        const inputs = node.type === "media" ? [] : [
          ...node.inputs,
          ...(node.uploaded ? [{ nodeId: node.id, media: node.uploaded }] : []),
          ...linked,
        ];
        const upload = node.type === "media" && node.upload
          ? node.upload.status === "uploading" && !uploadingIds.current.has(node.id)
            ? { ...node.upload, status: "failed" as const, error: node.upload.error || t("Tải tệp lên thất bại") }
            : node.upload
          : undefined;
        const Icon = (node.type === "media" ? (node.media?.type ?? upload?.kind ?? "image") : node.type) === "video" ? Video : Image;
        const menuOpen = menuNodeId === node.id;
        const menuOnLeft = rect && (pos.x + WIDTH + 220) * view.zoom + view.x > rect.width;
        const wireFromHere = current?.type === "wire" && current.nodeId === node.id;
        const videoMedia = node.type === "media" && node.media?.type === "video";
        const mediaSource = node.type === "media" ? videoMediaSource(node) : null;
        const promptTarget = videoMedia
          ? board.nodes.find((item): item is GenerationNode => item.type === "video" && (item.linkedNodes ?? []).includes(node.id))
          : undefined;
        const promptRuns = promptTarget ? board.runs.filter((run) => run.nodeId === promptTarget.id) : runs;
        const promptPending = promptRuns.find((run) => !run.jobId && !details[run.requestId]);
        const promptRunning = promptRuns.some((run) => {
          const detail = details[run.requestId];
          return detail ? !TERMINAL.has(detail.job.state) : !!run.jobId;
        });
        const promptBusy = promptTarget ? preparing.includes(promptTarget.id) : busy;
        const promptOpen = promptNodeId === node.id && (node.type !== "media" || videoMedia);
        const panelWidth = Math.min(640, Math.max(WIDTH, (rect?.width ?? 640) / view.zoom - 24));
        const centeredLeft = pos.x + (WIDTH - panelWidth) / 2;
        const minLeft = rect ? (12 - view.x) / view.zoom : centeredLeft;
        const maxLeft = rect ? (rect.width - 12 - view.x) / view.zoom - panelWidth : centeredLeft;
        const panelLeft = Math.min(Math.max(centeredLeft, minLeft), Math.max(minLeft, maxLeft));
        const panelShift = panelLeft - pos.x;
        const references: PromptReference[] = videoMedia && mediaSource ? [{
          key: mediaSource.media.key, title: mediaSource.media.title, type: "video", media: mediaSource.media,
        }] : node.type === "media" ? [] : [
          ...node.inputs.map(({ media }, index) => ({
            key: media.key, title: media.title, type: media.type, media,
            onMoveUp: index > 0 ? () => inputOrder(node, index, -1) : undefined,
            onMoveDown: index + 1 < node.inputs.length ? () => inputOrder(node, index, 1) : undefined,
            onRemove: () => patchGeneration(node.id, (item) => ({ ...item, inputs: item.inputs.filter((input) => input.media.key !== media.key) })),
          })),
          ...(node.uploaded ? [{
            key: node.uploaded.key, title: node.uploaded.title, type: node.uploaded.type, media: node.uploaded,
            onRemove: () => patchGeneration(node.id, (item) => ({ ...item, uploaded: undefined })),
          }] : []),
          ...[...(node.linkedNodes ?? [])].sort((a, b) => Number(outputs.has(b)) - Number(outputs.has(a))).map((id) => {
            const media = outputs.get(id);
            const upstream = nodesById.get(id);
            const type = upstream?.type === "media" ? (upstream.media?.type ?? upstream.upload?.kind) : upstream?.type;
            return {
              key: `node:${id}`, title: media ? (upstream?.title ?? media.title) : `${upstream?.title ?? ""} · ${t("Nút đã nối chưa có kết quả")}`,
              type: media?.type ?? type ?? "image", media,
              onRemove: () => patchGeneration(node.id, (item) => ({ ...item, linkedNodes: item.linkedNodes?.filter((key) => key !== id) })),
            };
          }),
        ];
        const openPrompt = () => {
          setSelected([node.id]);
          setPromptNodeId(node.id);
        };
        const clickOpen = () => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          openPrompt();
        };
        return <article key={node.id} data-node={node.id} ref={promptOpen ? promptCard : undefined}
          className={`canvas-node ${selected.includes(node.id) ? "is-selected" : ""} ${menuOpen || wireFromHere ? "is-connecting" : ""} ${promptOpen ? "is-editing" : ""} ${wireHover?.id === node.id ? (wireHover.ok ? "is-wire-target" : "is-wire-blocked") : ""}`} style={{ left: pos.x, top: pos.y }}
          tabIndex={node.type === "media" && !videoMedia ? undefined : 0}
          aria-label={node.title}
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            const target = event.target;
            if (target instanceof Element && target.closest(".canvas-node-body,input,.canvas-media-actions,.canvas-node-connect,.canvas-upload")) return;
            startNode(event, node);
          }}
          onClick={(event) => {
            const target = event.target;
            if ((node.type !== "media" || videoMedia) && !promptOpen && target instanceof Element && event.currentTarget.contains(target) &&
              !target.closest("button,video,input")) clickOpen();
          }}
          onKeyDown={(event) => {
            if ((node.type === "media" && !videoMedia) || event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
            event.preventDefault();
            openPrompt();
          }}>
          <div className="canvas-node-head" onPointerDown={(event) => startNode(event, node)}>
            <Icon size={17} aria-hidden />
            <input aria-label={t("Tên nút")} defaultValue={node.title} key={node.title} onPointerDown={(event) => {
              if (document.activeElement === event.currentTarget) {
                event.stopPropagation();
                return;
              }
              startNode(event, node);
            }} onFocus={() => setSelected([node.id])} onBlur={(event) => {
              const title = event.target.value.trim() || node.title;
              event.target.value = title;
              if (title !== node.title) edit((nodes) => nodes.map((item) => {
                const renamed = item.id === node.id ? { ...item, title, ...(item.type === "media" && item.media ? { media: { ...item.media, title } } : {}) } : item;
                return renamed.type === "media" ? renamed : { ...renamed, inputs: renamed.inputs.map((input) => input.nodeId === node.id && node.type === "media" && node.media
                  ? { ...input, media: { ...node.media, title } } : input) };
              }));
            }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
            {conversation && <button type="button" className="canvas-open-chat" title={t("Xem hội thoại")} aria-label={t("Xem hội thoại")} onPointerDown={(event) => event.stopPropagation()} onClick={() => setChat(conversation.requestId)}>
              <MessageCircle size={15} aria-hidden />
            </button>}
            <button type="button" title={t("Xoá nút")} onPointerDown={(event) => event.stopPropagation()} onClick={() => remove([node.id])}><X size={15} /></button>
          </div>
          <div className="canvas-preview">
            {preview ? <MediaPreview key={preview.key} media={preview} openToken={previewOpen?.id === node.id ? previewOpen.n : 0} onActivate={(node.type !== "media" || videoMedia) && !promptOpen ? clickOpen : undefined}
              onVideo={preview.type === "video" ? (element) => { if (element) videos.current.set(node.id, element); else videos.current.delete(node.id); } : undefined}
              onPlayback={preview.type === "video" ? (value) => setPlaying((current) => current[node.id] === value ? current : { ...current, [node.id]: value }) : undefined} /> : upload ? <div className="canvas-placeholder canvas-upload-state">
              {upload.status === "uploading" ? <span className="canvas-drop" aria-hidden /> : <div><Icon size={36} aria-hidden /><Sparkles size={17} aria-hidden /></div>}
              <span>{upload.status === "uploading" ? t("Đang tải tệp lên") : t("Tải tệp lên thất bại")}</span>
              {upload.status === "failed" && <>
                {upload.error && <small>{upload.error}</small>}
                <button type="button" onClick={() => retryUpload(node.id)}>{t("Tải tệp lên lại")}</button>
              </>}
            </div> : <div className="canvas-placeholder">
              <div><Icon size={36} aria-hidden /><Sparkles size={17} aria-hidden /></div>
              <span>{t("Chờ tạo")}</span>
            </div>}
            {preview && !generating && <div className="canvas-media-actions" onPointerDown={(event) => event.stopPropagation()}>
              <button type="button" title={preview.type === "video" ? t(playing[node.id] ? "Tạm dừng phát" : "Phát video") : t("Xem ảnh")} aria-label={preview.type === "video" ? t(playing[node.id] ? "Tạm dừng phát" : "Phát video") : t("Xem ảnh")} onClick={() => {
                if (preview.type !== "video") {
                  setPreviewOpen({ id: node.id, n: Date.now() });
                  return;
                }
                const video = videos.current.get(node.id);
                if (!video) {
                  setPreviewOpen({ id: node.id, n: Date.now() });
                  return;
                }
                if (video.paused) void video.play();
                else video.pause();
              }}>
                {preview.type === "video" ? playing[node.id] ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
              </button>
              <button type="button" title={t("Tải về")} aria-label={t("Tải về")} onClick={() => void downloadMedia(preview)}>
                <Download size={14} aria-hidden />
              </button>
              <button type="button" title={t("Xoá")} aria-label={t("Xoá")} onClick={() => node.type === "media" ? remove([node.id]) : clearMaterial(node.id)}>
                <Trash2 size={14} aria-hidden />
              </button>
            </div>}
            {node.type !== "media" && !generating && !preview && <button type="button" className="canvas-upload" disabled={importing} onClick={() => pickFiles(node)}>
              <Upload size={14} aria-hidden />{t("Tải lên")}
            </button>}
            {generating && <div className="canvas-generating" role="status">
              <Sparkles size={22} aria-hidden />
              <p>{status ? `${jobLabel(status.job.state)} · ${formatElapsed(now - (status.job.startedAt ?? status.job.createdAt))}` : t("Đang kiểm tra yêu cầu")}</p>
              {status && jobPhase(status.job.state) >= 0 && <ol aria-label={t("Giai đoạn: {phase}", { phase: t(PHASES[jobPhase(status.job.state)]) })}>
                {PHASES.map((label, index) => {
                  const phase = jobPhase(status.job.state);
                  return <li key={label} className={index === phase ? "is-current" : index < phase ? "is-done" : undefined}><span />{t(label)}</li>;
                })}
              </ol>}
            </div>}
          </div>
          {!(node.type === "media" && !preview) && <div className="canvas-node-connect"
            onPointerLeave={() => setMenuNodeId((id) => id === node.id ? null : id)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setMenuNodeId((id) => id === node.id ? null : id);
            }}>
            <button type="button" className="canvas-connect" aria-label={t("Thêm nút nối tiếp")} aria-expanded={menuOpen}
              onPointerEnter={() => { if (!gesture.current) setMenuNodeId(node.id); }}
              onPointerDown={(event) => startWire(event, node.id)}
              onClick={(event) => { if (!event.detail) setMenuNodeId(menuOpen ? null : node.id); }}>
              <Plus size={16} aria-hidden />
            </button>
            {menuOpen && <div className={`canvas-connect-menu ${menuOnLeft ? "opens-left" : ""}`}>
              {(node.type === "media" ? (node.media?.type ?? node.upload?.kind) : node.type) === "image" &&
                <button type="button" onClick={() => add("image", node)}><ImagePlus size={17} aria-hidden />{t("Nút ảnh")}</button>}
              <button type="button" onClick={() => add("video", node)}><Video size={17} aria-hidden />{t("Nút video")}</button>
            </div>}
          </div>}
          {(node.type !== "media" || videoMedia) && <>
            <div className="canvas-node-body" hidden={!promptOpen} style={{ width: panelWidth, marginLeft: panelShift }}>
              <CanvasPrompt open={promptOpen} node={node.type === "media"
                ? { prompt: node.prompt ?? [], inputs: mediaSource ? [mediaSource] : [] }
                : { ...node, inputs }} references={references}
                sending={node.type === "media" ? promptBusy || promptRunning : busy || running}
                sendDisabled={node.type === "media" ? !!promptPending : !!pending}
                accounts={node.type === "video" || videoMedia ? accounts : undefined} accountPref={node.accountPref || "auto"}
                onAccountPref={node.type === "video" || videoMedia ? (accountPref) => change(() => editNodes(board.id, (nodes) => nodes.map((item) =>
                  item.id === node.id ? { ...item, accountPref } : item), node.id)) : undefined}
                onChange={(prompt) => change(() => editNodes(board.id, (nodes) => nodes.map((item) =>
                  item.id === node.id && (item.type !== "media" || item.media?.type === "video") ? { ...item, prompt } : item), node.id))}
                onEnd={() => endEditGroup(board.id, node.id)}
                onSend={(prompt) => node.type === "media" ? void generateFromVideoMedia(node, prompt) : void generate({ ...node, prompt }, inputs)} />
            </div>
            {node.type !== "media" && mostRecent && !generating && (status?.job.state !== "completed" || status.job.errorMessage) && <div className="canvas-result">
              <div className="canvas-result-state">
                {status?.job.state !== "completed" && <span>{status ? jobLabel(status.job.state) : t("Đang kiểm tra yêu cầu")}</span>}
                {pending && <button type="button" disabled={busy || running} onClick={() => void generate(node, inputs, pending)}>
                  {t("Kiểm tra và thử lại yêu cầu")}
                </button>}
                {!conversation && mostRecent?.jobId && <button type="button" onClick={() => navigate(`/queue/${mostRecent.jobId}`)}>{t("Chi tiết")}</button>}
              </div>
              {status?.job.errorMessage && <p>{t(status.job.errorMessage)}</p>}
            </div>}
          </>}
        </article>;
      })}
    </div>
    {current?.type === "box" && point && rect && <div className="canvas-selection" aria-hidden="true" style={{
      left: Math.min(current.start.x, point.x) - rect.left, top: Math.min(current.start.y, point.y) - rect.top,
      width: Math.abs(current.start.x - point.x), height: Math.abs(current.start.y - point.y),
    }} />}
    <div className="canvas-dock">
      <button type="button" onClick={() => pickFiles()} disabled={importing}><Upload size={18} />{t("Thêm tệp")}</button>
      <button type="button" onClick={() => add("image")}><ImagePlus size={18} />{t("Nút ảnh")}</button>
      <button type="button" onClick={() => add("video")}><Video size={18} />{t("Nút video")}</button>
    </div>
    <div className="canvas-history">
      <button type="button" title={t("Hoàn tác")} aria-label={t("Hoàn tác")} disabled={!stack.past.length} onClick={() => change(() => stepHistory(board.id, false))}><Undo2 size={18} /></button>
      <button type="button" title={t("Làm lại")} aria-label={t("Làm lại")} disabled={!stack.future.length} onClick={() => change(() => stepHistory(board.id, true))}><Redo2 size={18} /></button>
      <button type="button" title={t("Thu nhỏ")} aria-label={t("Thu nhỏ")} onClick={() => zoomBy(0.8)}><Minus size={16} /></button>
      <button type="button" title={t("Vừa khung nhìn")} onClick={fit}>{Math.round(view.zoom * 100)}%</button>
      <button type="button" title={t("Phóng to")} aria-label={t("Phóng to")} onClick={() => zoomBy(1.25)}><Plus size={16} /></button>
      <button type="button" title={t("Vừa khung nhìn")} aria-label={t("Vừa khung nhìn")} onClick={fit}><Focus size={16} /></button>
    </div>
  </div>
  {chatRun && chatDetail && <CanvasConversation key={chatRun.requestId} detail={chatDetail}
    onClose={() => setChat(null)} onSent={(turn) => messageSent(chatRun, turn)} />}
  </div>;
}
