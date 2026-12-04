export interface DiagnosticEntry {
  ts: string;
  level: "info" | "warn" | "error";
  scope: string;
  message: string;
  details: string[];
}
