import { describe, expect, it } from "vitest";
import { dailyQuotaFromHeaders } from "@/lib/apiQuota";

describe("quota journalier API-Football", () => {
  it("lit le quota journalier, y compris lorsqu'il est épuisé", () => {
    expect(dailyQuotaFromHeaders(new Headers({ "x-ratelimit-requests-remaining": "7250", "x-ratelimit-remaining": "99" }))).toBe(7250);
    expect(dailyQuotaFromHeaders(new Headers({ "x-ratelimit-requests-remaining": "0" }))).toBe(0);
  });
  it("ne prend jamais la limite par minute pour le quota journalier", () => {
    expect(dailyQuotaFromHeaders(new Headers({ "x-ratelimit-remaining": "99" }))).toBeNull();
    for (const value of ["", "-1", "1.5", "NaN", "9007199254740992"]) expect(dailyQuotaFromHeaders(new Headers({ "x-ratelimit-requests-remaining": value }))).toBeNull();
    expect(dailyQuotaFromHeaders(null)).toBeNull();
  });
});
