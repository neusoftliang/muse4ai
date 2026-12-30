import { afterEach, describe, expect, it } from "vitest";
import { parseVideoQuotaDate, videoQuotaDaysLeft } from "../src/shared/videoQuota";
import { makeHarness, seedAccounts, type Harness } from "./helpers";

const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();

describe("video quota date and 7-day wait", () => {
  it("accepts a real YYYY-MM-DD day and rejects impossible dates", () => {
    expect(parseVideoQuotaDate("2027-09-08")).toBe("2027-09-08");
    expect(parseVideoQuotaDate(" 2026-12-30 ")).toBe("2026-12-30");
    expect(parseVideoQuotaDate("2026-02-29")).toBeNull();
    expect(parseVideoQuotaDate("2027-13-01")).toBeNull();
    expect(parseVideoQuotaDate("2027/09/08")).toBeNull();
  });

  it("counts 7 days from the exhaustion day and is available on the 8th calendar day", () => {
    expect(videoQuotaDaysLeft(null, local(2026, 12, 30))).toBe(0);
    expect(videoQuotaDaysLeft("2026-12-30", local(2026, 12, 30))).toBe(7);
    expect(videoQuotaDaysLeft("2026-12-30", local(2026, 12, 31))).toBe(6);
    expect(videoQuotaDaysLeft("2026-12-30", local(2027, 1, 5))).toBe(1);
    expect(videoQuotaDaysLeft("2026-12-30", local(2027, 1, 6))).toBe(0);
  });
});

describe("each account keeps its own video-quota wait", () => {
  let h: Harness | undefined;
  afterEach(() => {
    h?.close();
    h = undefined;
  });

  it("setting one account's exhaustion day leaves the other accounts unchanged", async () => {
    h = makeHarness();
    const [a, b] = await seedAccounts(h, ["Mây", "Gió"]);
    expect(h.coord.setVideoQuotaExhausted(a, "2026-12-30").videoQuotaExhaustedOn).toBe("2026-12-30");
    expect(h.repo.getAccount(b)!.videoQuotaExhaustedOn).toBeNull();
    expect(h.coord.setVideoQuotaExhausted(b, "2026-12-28").videoQuotaExhaustedOn).toBe("2026-12-28");
    expect(h.repo.getAccount(a)!.videoQuotaExhaustedOn).toBe("2026-12-30");
    expect(h.repo.getAccount(b)!.videoQuotaExhaustedOn).toBe("2026-12-28");
    const now = local(2026, 12, 30);
    expect(videoQuotaDaysLeft(h.repo.getAccount(a)!.videoQuotaExhaustedOn, now)).toBe(7);
    expect(videoQuotaDaysLeft(h.repo.getAccount(b)!.videoQuotaExhaustedOn, now)).toBe(5);
  });
});
