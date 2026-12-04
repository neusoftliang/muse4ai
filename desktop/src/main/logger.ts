import fs from "node:fs";
import path from "node:path";
import { LOG_MAX_BYTES, LOG_RETENTION_DAYS } from "../shared/constants";
import { redact } from "../shared/redact";
import type { DiagnosticEntry } from "../shared/diagnostics";

const MAX_CONSOLE_ENTRIES = 100;
const MAX_CONSOLE_FILES = 6;
const MAX_TAIL_BYTES = 128 * 1024;

function readTail(file: string): string[] {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const offset = Math.max(0, size - MAX_TAIL_BYTES);
    const buffer = Buffer.alloc(size - offset);
    const count = fs.readSync(fd, buffer, 0, buffer.length, offset);
    const lines = buffer.toString("utf8", 0, count).split("\n");
    return offset ? lines.slice(1) : lines;
  } finally {
    fs.closeSync(fd);
  }
}

const CONSOLE_DETAILS = ["alias", "accountId", "jobId", "cls", "code", "step", "status", "error", "message", "response"] as const;

/** Read only bounded tails and expose diagnostic text without arbitrary structured payloads. */
export function readDiagnosticEntries(files: string[]): DiagnosticEntry[] {
  const latest = files.flatMap((file) => {
    try {
      return [{ file, time: fs.statSync(file).mtimeMs }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.time - a.time || b.file.localeCompare(a.file, undefined, { numeric: true }));
  const result: DiagnosticEntry[] = [];
  for (const { file } of latest.slice(0, MAX_CONSOLE_FILES)) {
    let lines: string[];
    try {
      lines = readTail(file).reverse();
    } catch {
      continue;
    }
    for (const line of lines) {
      if (!line) continue;
      try {
        const row = JSON.parse(line);
        const isDiagnostic = row?.level === "warn" || row?.level === "error" || (row?.level === "info" && row.scope === "http");
        if (!isDiagnostic || typeof row.ts !== "string" || !Number.isFinite(Date.parse(row.ts)) || typeof row.scope !== "string" || typeof row.msg !== "string") continue;
        const details = CONSOLE_DETAILS.flatMap((key) => {
          const value = row.data?.[key];
          if (key === "status" && typeof value === "number") return [`HTTP ${value}`];
          return typeof value === "string" && value.trim() ? [redact(value).slice(0, key === "response" ? 2400 : 1200)] : [];
        });
        result.push({ ts: row.ts, level: row.level, scope: redact(row.scope).slice(0, 80), message: redact(row.msg).slice(0, 1200), details });
        if (result.length >= MAX_CONSOLE_ENTRIES) return result;
      } catch {
        // Log files can contain an incomplete line while the app is writing to them.
      }
    }
  }
  return result;
}

// R20 — JSON lines, redacted, rotated at 10 MB, kept 14 days. Correlation id = jobId (G5).

export class Logger {
  private file = "";
  constructor(private dir: string, private now: () => number = Date.now) {
    fs.mkdirSync(dir, { recursive: true });
    this.prune();
  }

  private currentFile(): string {
    const d = new Date(this.now());
    const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    let f = path.join(this.dir, `app-${day}.log`);
    let n = 1;
    while (fs.existsSync(f) && fs.statSync(f).size >= LOG_MAX_BYTES) f = path.join(this.dir, `app-${day}-${n++}.log`);
    return f;
  }

  log(level: "info" | "warn" | "error", scope: string, msg: string, data?: Record<string, unknown>): void {
    const line = redact(JSON.stringify({ ts: new Date(this.now()).toISOString(), level, scope, msg, ...(data ? { data } : {}) }));
    try {
      if (!this.file || !fs.existsSync(this.file) || fs.statSync(this.file).size >= LOG_MAX_BYTES || !this.file.includes(this.dayStamp())) this.file = this.currentFile();
      fs.appendFileSync(this.file, line + "\n");
    } catch {
      /* logging must never crash the app */
    }
    if (process.env.MUSE4AI_DEBUG || (level === "info" && scope === "http")) console.log(line);
    else if (level !== "info") console.error(line);
  }

  private dayStamp(): string {
    const d = new Date(this.now());
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  }

  prune(): void {
    const cutoff = this.now() - LOG_RETENTION_DAYS * 86_400_000;
    for (const f of fs.readdirSync(this.dir)) {
      const p = path.join(this.dir, f);
      try {
        if (fs.statSync(p).mtimeMs < cutoff) fs.rmSync(p, { force: true });
      } catch {
        /* ignore */
      }
    }
  }

  files(): string[] {
    return fs
      .readdirSync(this.dir)
      .filter((f) => f.endsWith(".log"))
      .map((f) => path.join(this.dir, f));
  }
}
