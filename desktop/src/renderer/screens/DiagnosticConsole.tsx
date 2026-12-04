import { Copy, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DiagnosticEntry } from "@shared/diagnostics";
import { getLocale, t, tc } from "@shared/i18n";
import { Button } from "../components/ui";
import { call } from "../lib/api";
import { pushToast } from "../lib/store";

export function DiagnosticConsole() {
  const [entries, setEntries] = useState<DiagnosticEntry[] | null>(null);
  const [readError, setReadError] = useState(false);
  const [poll, setPoll] = useState(0);
  const previous = useRef("");

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const rows = await call<DiagnosticEntry[]>("diagnostics.logs", {}, { quiet: true });
        if (!active) return;
        const fingerprint = JSON.stringify(rows);
        if (fingerprint !== previous.current) {
          previous.current = fingerprint;
          setEntries(rows);
        }
        setReadError(false);
      } catch {
        if (active) setReadError(true);
      } finally {
        if (active) timer = setTimeout(() => void refresh(), 3000);
      }
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [poll]);

  const format = new Intl.DateTimeFormat(getLocale(), { dateStyle: "short", timeStyle: "medium", hourCycle: "h23" });
  const lines = entries?.map((entry) => ({
    entry,
    header: `${format.format(new Date(entry.ts))}  ${entry.level === "error" ? tc("severity", "Lỗi") : entry.level === "warn" ? t("Cảnh báo") : t("Thông tin")}  [${entry.scope}]  ${t(entry.message)}`,
    details: entry.details.map((value) => t(value)).join(" · "),
  }));

  async function copy() {
    try {
      await navigator.clipboard.writeText((lines ?? []).map(({ header, details }) => details ? `${header}\n  ${details}` : header).join("\n"));
      pushToast({ tone: "ok", title: t("Đã chép nhật ký lỗi") }, 3500);
    } catch {
      pushToast({ tone: "danger", title: t("Không chép được nhật ký lỗi") }, 3500);
    }
  }

  return (
    <section className="glass-card mb-4 rounded-lg p-5" aria-labelledby="diagnostic-console-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="diagnostic-console-title" className="text-md font-semibold text-ink">{t("Nhật ký lỗi")}</h2>
          <p className="mt-1 text-sm text-ink-2">{t("Cảnh báo, lỗi và kết quả kiểm tra HTTP gần đây, tự cập nhật khi mở trang này.")}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" icon={<RefreshCw className="size-4" />} onClick={() => setPoll((n) => n + 1)}>{t("Làm mới")}</Button>
          <Button size="sm" icon={<Copy className="size-4" />} disabled={!lines?.length} onClick={() => void copy()}>{t("Chép nhật ký")}</Button>
        </div>
      </div>
      {readError && <p role="status" className="mt-3 text-sm text-danger-ink">{t("Không đọc được nhật ký lỗi")}</p>}
      {lines?.length ? (
        <ol data-selectable className="scroll-area mt-3 max-h-[400px] divide-y divide-line overflow-auto rounded-lg border border-line bg-surface font-mono text-xs">
          {lines.map(({ entry, header, details }, index) => (
            <li key={`${entry.ts}-${entry.scope}-${index}`} className="px-3 py-2">
              <p className={`whitespace-pre-wrap break-words ${entry.level === "error" ? "text-danger-ink" : entry.level === "warn" ? "text-attention-ink" : "text-ink"}`}>{header}</p>
              {details && <p className="mt-1 whitespace-pre-wrap break-words text-ink-2">{details}</p>}
            </li>
          ))}
        </ol>
      ) : !readError && <p role="status" className="mt-3 text-sm text-ink-2">{t(entries ? "Chưa có cảnh báo hoặc lỗi gần đây." : "Đang đọc nhật ký lỗi…")}</p>}
    </section>
  );
}
