import { MessageCircle, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "@shared/i18n";
import { TERMINAL } from "@shared/jobMachine";
import type { Asset, Job } from "@shared/types";
import { Button } from "../components/ui";
import { ApiError, call } from "../lib/api";
import { navigate } from "../lib/router";
import { jobLabel, thumbUrl } from "../lib/ui";

export type CanvasTurn = { job: Job; assets: Asset[] };
export type CanvasRunDetail = CanvasTurn & {
  conversationId: string | null;
  turns: CanvasTurn[];
  canMessage: boolean;
  hasConversation: boolean;
  accountAlias: string | null;
};
type Output = "chat" | "image" | "video";

export function CanvasConversation({ detail, onClose, onSent }: {
  detail: CanvasRunDetail;
  onClose: () => void;
  onSent: (turn: CanvasTurn) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState<Output>("chat");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<CanvasTurn | null>(null);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const request = useRef<{ id: string; prompt: string; output: Output } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const messages = [detail, ...detail.turns, ...(sent && !detail.turns.some((turn) => turn.job.id === sent.job.id) ? [sent] : [])];
  const busy = detail.turns.some((turn) => !TERMINAL.has(turn.job.state)) ||
    (!!sent && !detail.turns.some((turn) => turn.job.id === sent.job.id));
  const headId = messages.at(-1)?.job.id;

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [headId]);

  async function send() {
    const text = prompt.trim();
    if (!text || !detail.canMessage || inFlight.current || busy) return;
    const same = request.current?.prompt === text && request.current.output === output;
    const id = same ? request.current!.id : crypto.randomUUID();
    request.current = { id, prompt: text, output };
    inFlight.current = true;
    setSending(true);
    setError("");
    try {
      const result = await call<CanvasTurn>("canvas.sendMessage", { jobId: detail.job.id, clientRequestId: id, prompt: text, output }, { quiet: true });
      setSent(result);
      onSent(result);
      setPrompt((current) => current.trim() === text ? "" : current);
      request.current = null;
    } catch (e) {
      if (e instanceof ApiError && e.code && e.code !== "no_bridge") request.current = null;
      setError(e instanceof Error ? e.message : t("Không gửi được lời nhắn"));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return <aside className="canvas-chat" aria-label={t("Hội thoại Muse")}>
    <header className="canvas-chat-header">
      <MessageCircle size={18} aria-hidden />
      <div><strong>{t("Hội thoại Muse")}</strong>{detail.accountAlias && <small>{detail.accountAlias}</small>}</div>
      <button type="button" aria-label={t("Đóng")} onClick={onClose}><X size={18} /></button>
    </header>
    <div className="canvas-chat-history" ref={list}>
      {messages.map(({ job, assets }) => <article className="canvas-chat-turn" key={job.id}>
        <p className="canvas-chat-question">{job.prompt}</p>
        <div className="canvas-chat-response">
          <div className="canvas-chat-status">
            <span>{jobLabel(job.state)}</span>
            <button type="button" onClick={() => navigate(`/queue/${job.id}`)}>{t("Chi tiết")}</button>
          </div>
          {job.resultText && <p>{job.resultText}</p>}
          {job.errorMessage && <p className="canvas-chat-error">{t(job.errorMessage)}</p>}
          <div className="canvas-chat-media">
            {assets.filter((asset) => asset.kind !== "file" && !asset.missing && !asset.trashedAt).map((asset) =>
              <button type="button" key={asset.id} onClick={() => navigate(`/library/${asset.id}`)}>
                <img src={thumbUrl(asset.id)} loading="lazy" alt={asset.filename ?? (asset.kind === "video" ? t("Video") : t("Ảnh"))} />
              </button>
            )}
          </div>
        </div>
      </article>)}
    </div>
    <form className="canvas-chat-form" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      {!detail.canMessage && <p className="canvas-chat-error">{detail.hasConversation
        ? t("Bật HTTP hoặc chọn Tự động cho tài khoản đã tạo để nhắn tiếp.")
        : t("Nút này chưa có hội thoại có thể mở.")}</p>}
      <textarea maxLength={32000} value={prompt} onChange={(event) => setPrompt(event.target.value)}
        aria-label={t("Lời nhắn cho Muse")} placeholder={t("Lời nhắn cho Muse")} disabled={!detail.canMessage} />
      <div className="canvas-chat-controls">
        <select aria-label={t("Loại yêu cầu")} value={output} onChange={(event) => setOutput(event.target.value as Output)} disabled={!detail.canMessage}>
          <option value="chat">{t("Hỏi đáp")}</option>
          <option value="image">{t("Tạo ảnh")}</option>
          <option value="video">{t("Tạo video")}</option>
        </select>
        <Button type="submit" variant="primary" size="sm" icon={<Send size={14} />} loading={sending} disabled={!prompt.trim() || busy || !detail.canMessage}>
          {t("Gửi cho Muse")}
        </Button>
      </div>
      {busy && <p role="status">{t("Hội thoại đang có một lượt chưa xong")}</p>}
      {error && <p className="canvas-chat-error" role="status">{error}</p>}
    </form>
  </aside>;
}
