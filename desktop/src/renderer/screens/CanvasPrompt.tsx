import { ArrowDown, ArrowUp, Image, Maximize2, Minimize2, Video, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "@shared/i18n";
import type { Media, Prompt, Source } from "../lib/canvas";
import { thumbUrl } from "../lib/ui";

export type PromptReference = {
  key: string;
  title: string;
  type: Media["type"];
  media?: Media;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemove?: () => void;
};

function ReferenceThumbnail({ reference }: { reference: PromptReference }) {
  const { media, type } = reference;
  const thumbId = media?.assetId ?? media?.reference?.id;
  const [thumbFailed, setThumbFailed] = useState(false);
  if (thumbId && !thumbFailed) return <img src={thumbUrl(thumbId)} onError={() => setThumbFailed(true)} alt="" loading="lazy" />;
  if (media && type === "image") return <img src={media.url} alt="" loading="lazy" />;
  if (media && type === "video") return <video src={media.url} preload="metadata" muted playsInline aria-hidden />;
  const Icon = type === "video" ? Video : Image;
  return <Icon size={21} aria-hidden />;
}

function hasPrompt(parts: Prompt) {
  return parts.some((part) => typeof part !== "string" || part.trim().length > 0);
}

function readEditor(editor: HTMLElement): Prompt {
  const parts: Prompt = [];
  const append = (text: string) => {
    if (!text) return;
    const last = parts.at(-1);
    if (typeof last === "string") parts[parts.length - 1] = last + text;
    else parts.push(text);
  };
  const read = (node: Node) => {
    if (node instanceof HTMLElement && node.dataset.media) parts.push({ key: node.dataset.media });
    else if (node instanceof HTMLBRElement) append("\n");
    else if (node.nodeType === Node.TEXT_NODE) append(node.textContent ?? "");
    else {
      if (node instanceof HTMLDivElement || node instanceof HTMLParagraphElement) {
        const last = parts.at(-1);
        if (parts.length && (typeof last !== "string" || !last.endsWith("\n"))) append("\n");
      }
      node.childNodes.forEach(read);
    }
  };
  editor.childNodes.forEach(read);
  return parts;
}

function chip(source: Source | undefined, key: string) {
  const element = document.createElement("span");
  element.dataset.media = key;
  element.contentEditable = "false";
  element.className = source ? "canvas-mention" : "canvas-mention canvas-mention-missing";
  element.textContent = "@" + (source?.media.title ?? t("Tham chiếu không còn"));
  return element;
}

export function CanvasPrompt({ open, node, references, sending, sendDisabled, accounts, accountPref, onAccountPref, onChange, onEnd, onSend }: {
  open: boolean;
  node: { prompt: Prompt; inputs: Source[] };
  references: PromptReference[];
  sending: boolean;
  sendDisabled: boolean;
  accounts?: { id: string; alias: string }[];
  accountPref?: string;
  onAccountPref?: (accountPref: string) => void;
  onChange: (parts: Prompt) => void;
  onEnd: () => void;
  onSend: (parts: Prompt) => void;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const match = useRef<Range | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const written = useRef(node.prompt);
  const [hasDraft, setHasDraft] = useState(() => hasPrompt(node.prompt));
  const [composing, setComposing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!open) setExpanded(false);
    else editor.current?.focus();
  }, [open]);
  const [referenceKey, setReferenceKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ key: string; left: number; top: number } | null>(null);
  const selectedReference = references.find((reference) => reference.key === referenceKey);
  const previewReference = preview ? references.find((reference) => reference.key === preview.key) : undefined;
  useEffect(() => { if (!open) setPreview(null); }, [open]);
  function showPreview(reference: PromptReference, thumb: HTMLElement) {
    const root = wrap.current;
    if (!root || !reference.media) return;
    const scale = root.offsetWidth ? root.getBoundingClientRect().width / root.offsetWidth : 1;
    const rootRect = root.getBoundingClientRect();
    const thumbRect = thumb.getBoundingClientRect();
    const width = 280;
    const left = Math.max(0, Math.min((thumbRect.left - rootRect.left) / scale, root.offsetWidth - width));
    const top = (thumbRect.bottom - rootRect.top) / scale + 8;
    setPreview({ key: reference.key, left, top });
  }
  const callbacks = useRef({ onChange, onEnd });
  callbacks.current = { onChange, onEnd };
  function flush() {
    clearTimeout(saveTimer.current);
    if (!editor.current) return;
    const prompt = readEditor(editor.current);
    if (JSON.stringify(prompt) !== JSON.stringify(written.current)) {
      callbacks.current.onChange(prompt);
      written.current = prompt;
    }
    return prompt;
  }
  function queueSave() {
    if (editor.current) setHasDraft(hasPrompt(readEditor(editor.current)));
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 350);
  }
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => { clearTimeout(saveTimer.current); window.removeEventListener("pagehide", flush); };
  }, []);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const choices = query === null ? [] : node.inputs.filter(({ media }) => media.title.toLowerCase().includes(query.toLowerCase()));
  useLayoutEffect(() => {
    const root = editor.current!;
    if (document.activeElement === root) return;
    written.current = node.prompt;
    setHasDraft(hasPrompt(node.prompt));
    root.replaceChildren(...node.prompt.map((part) => typeof part === "string"
      ? document.createTextNode(part)
      : chip(node.inputs.find(({ media }) => media.key === part.key), part.key)));
  }, [node.prompt, node.inputs]);

  function inspectCaret() {
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    if (!selection?.isCollapsed || anchor?.nodeType !== Node.TEXT_NODE || !editor.current?.contains(anchor)) {
      setQuery(null);
      return;
    }
    const before = (anchor.textContent ?? "").slice(0, selection.anchorOffset);
    const hit = /@([^\s@，。；：]*)$/.exec(before);
    if (!hit) {
      setQuery(null);
      return;
    }
    const range = document.createRange();
    range.setStart(anchor, before.length - hit[1].length - 1);
    range.setEnd(anchor, before.length);
    match.current = range;
    setQuery(hit[1]);
    setActive(0);
  }

  function insert(source: Source) {
    const range = match.current;
    if (!range || !editor.current?.contains(range.commonAncestorContainer)) return;
    range.deleteContents();
    const space = document.createTextNode(" ");
    const fragment = document.createDocumentFragment();
    fragment.append(chip(source, source.media.key), space);
    range.insertNode(fragment);
    const caret = document.createRange();
    caret.setStart(space, 1);
    caret.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(caret);
    setQuery(null);
    queueSave();
  }

  const resizeLabel = expanded ? t("Thu gọn trình soạn thảo") : t("Mở rộng trình soạn thảo");
  const ResizeIcon = expanded ? Minimize2 : Maximize2;
  return <div ref={wrap} className={`canvas-prompt-wrap ${expanded ? "is-expanded" : ""}`} onPointerDown={(event) => event.stopPropagation()}>
    <div className="canvas-prompt-top">
      <div className="canvas-prompt-references">
        {references.map((reference, index) => <button type="button" className="canvas-reference-thumb"
          key={reference.key} aria-label={`${index + 1} · ${reference.title}`}
          aria-pressed={reference.key === referenceKey}
          onMouseEnter={(event) => showPreview(reference, event.currentTarget)}
          onMouseLeave={() => setPreview(null)}
          onClick={() => setReferenceKey((key) => key === reference.key ? null : reference.key)}>
          <ReferenceThumbnail key={reference.media?.url ?? reference.key} reference={reference} />
          <span className="canvas-reference-number">{index + 1}</span>
          {reference.type === "video" && reference.media && <Video size={13} className="canvas-reference-video" aria-hidden />}
        </button>)}
      </div>
      <button type="button" className="canvas-prompt-tool" title={resizeLabel} aria-label={resizeLabel}
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <ResizeIcon size={17} aria-hidden />
      </button>
    </div>
    {preview && previewReference?.media && <div className="canvas-reference-preview" style={{ left: preview.left, top: preview.top }} aria-hidden>
      {previewReference.type === "video"
        ? <video src={previewReference.media.url} muted playsInline preload="metadata" />
        : <img src={previewReference.media.url} alt="" />}
    </div>}
    {selectedReference && <div className="canvas-reference-tools">
      <span title={selectedReference.title}>{selectedReference.title}</span>
      {selectedReference.onMoveUp && <button type="button" className="canvas-prompt-tool" title={t("Lên trên")} aria-label={t("Lên trên")} onClick={selectedReference.onMoveUp}><ArrowUp size={14} aria-hidden /></button>}
      {selectedReference.onMoveDown && <button type="button" className="canvas-prompt-tool" title={t("Xuống dưới")} aria-label={t("Xuống dưới")} onClick={selectedReference.onMoveDown}><ArrowDown size={14} aria-hidden /></button>}
      {selectedReference.onRemove && <button type="button" className="canvas-prompt-tool" title={t("Ngắt kết nối")} aria-label={t("Ngắt kết nối")} onClick={() => {
        selectedReference.onRemove?.();
        setReferenceKey(null);
      }}><X size={15} aria-hidden /></button>}
    </div>}
    <div
      ref={editor}
      className="canvas-prompt"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={t("Mô tả nội dung cần tạo")}
      data-placeholder={t("Mô tả nội dung cần tạo · @ để nhắc đến tệp đã nối")}
      onInput={() => { inspectCaret(); queueSave(); }}
      onCompositionStart={() => setComposing(true)}
      onCompositionEnd={() => { setComposing(false); queueSave(); }}
      onClick={inspectCaret}
      onBlur={() => {
        setQuery(null);
        flush();
        callbacks.current.onEnd();
      }}
      onPaste={(event) => {
        event.preventDefault();
        document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape" && query !== null) {
          event.stopPropagation();
          setQuery(null);
        } else if (choices.length && ["ArrowUp", "ArrowDown", "Enter"].includes(event.key)) {
          event.preventDefault();
          if (event.key === "Enter") insert(choices[active % choices.length]);
          else setActive((active + (event.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length);
        } else if (event.key === "Enter") {
          event.preventDefault();
          document.execCommand("insertText", false, "\n");
        }
      }}
    />
    {query !== null && <div className="canvas-mentions">
      {choices.length ? choices.map((source, index) => <button
        type="button"
        className={index === active ? "is-active" : undefined}
        key={source.media.key}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => insert(source)}
      >
        {source.media.type === "image" && <img src={source.media.url} alt="" />}
        {source.media.title}
      </button>) : <p>{t("Không có tệp đã nối phù hợp")}</p>}
    </div>}
    <div className="canvas-prompt-footer">
      {onAccountPref && <select className="canvas-account" aria-label={t("Tài khoản")}
        value={accountPref && (accountPref === "auto" || accounts?.some((account) => account.id === accountPref)) ? accountPref : "auto"}
        onChange={(event) => onAccountPref(event.target.value)}>
        <option value="auto">{t("Tự động")}</option>
        {(accounts ?? []).map((account) => <option key={account.id} value={account.id}>{account.alias}</option>)}
      </select>}
      <button type="button" className="canvas-generate" aria-label={t("Gửi")} title={t("Gửi")}
        disabled={!hasDraft || composing || sending || sendDisabled} aria-busy={sending}
        onClick={() => {
          const prompt = flush();
          if (prompt && hasPrompt(prompt)) {
            callbacks.current.onEnd();
            onSend(prompt);
          }
        }}>
        <ArrowUp size={20} aria-hidden />
      </button>
    </div>
  </div>;
}
