// Manual video-quota mark on an account card. The stored day is the local calendar date the quota ran out
// (YYYY-MM-DD). Availability returns on the 8th calendar day: 7 days of waiting after that date.

export const VIDEO_QUOTA_WAIT_DAYS = 7;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Accepts a real calendar day in `YYYY-MM-DD` form; anything else is rejected. */
export function parseVideoQuotaDate(value: string): string | null {
  const s = value.trim();
  const m = DAY.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return s;
}

const utcDay = (y: number, monthIndex: number, d: number) => Date.UTC(y, monthIndex, d);

/**
 * Days remaining until video quota is available again. `0` means the tag should read as available:
 * no date stored, an unreadable date, or today is the 8th calendar day after the exhaustion date.
 */
export function videoQuotaDaysLeft(exhaustedOn: string | null | undefined, now: number): number {
  if (!exhaustedOn) return 0;
  const parsed = parseVideoQuotaDate(exhaustedOn);
  if (!parsed) return 0;
  const [y, mo, d] = parsed.split("-").map(Number);
  const today = new Date(now);
  const elapsed = Math.round((utcDay(today.getFullYear(), today.getMonth(), today.getDate()) - utcDay(y, mo - 1, d)) / 86_400_000);
  return Math.max(0, VIDEO_QUOTA_WAIT_DAYS - elapsed);
}
