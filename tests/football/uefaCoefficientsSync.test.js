import { beforeEach, describe, expect, it, vi } from "vitest";
import { UEFA_COEFFICIENTS_ENABLED, UEFA_COEFFICIENTS_KEY, storedUefaCoefficients } from "@/lib/uefaCoefficients";
import { parseUefaCoefficients, syncUefaCoefficients } from "@/modules/football/uefaCoefficientsSync";

const state = vi.hoisted(() => ({ current: {} }));
vi.mock("@/lib/siteSettings", () => ({
  updateSiteSettings: async (_db, patch) => {
    const changes = patch(state.current);
    if (!changes) return null;
    state.current = { ...state.current, ...changes };
    return state.current;
  },
}));

const now = new Date("2026-12-13T07:00:00Z");
const sourceDate = "2026-12-10T22:06:16+0000";
const fixture = () => ({
  meta: { collection: { totalElements: "55" } },
  data: {
    lastUpdateDate: sourceDate,
    members: Array.from({ length: 55 }, (_, i) => ({
      member: { countryCode: i === 6 ? "BEL" : `X${String.fromCharCode(65 + Math.floor(i / 26), 65 + i % 26)}`, countryName: i === 6 ? "Belgique" : `Association ${i + 1}` },
      overallRanking: { targetSeasonYear: 2027, baseSeasonYear: 2023, position: i + 1, totalValue: 90 - i, numberOfTeams: 5, numberOfTeamsStillInPlaying: 4, trend: "UP" },
      seasonRankings: [{ seasonYear: 2027, totalValue: 10.6 }, { seasonYear: 2026, totalValue: 11.4 }],
    })),
  },
});

describe("coefficient UEFA automatique", () => {
  beforeEach(() => { state.current = { rankings: { uefa: { points: "59,450" } } }; });

  it("utilise le classement et la date UEFA et laisse vides les saisons non renseignées", () => {
    const snapshot = parseUefaCoefficients(fixture(), 2027, now);
    expect(snapshot.publishedAt).toBe("2026-12-10T22:06:16.000Z");
    expect(snapshot.seasons).toEqual([2023, 2024, 2025, 2026, 2027]);
    expect(snapshot.entries[6]).toMatchObject({
      code: "BEL", rank: 7, points: 84, trend: "up", seasons: [null, null, null, 11.4, 10.6],
    });
  });

  it("écarte un relevé partiel, une autre édition et les rangs en double", () => {
    const partial = fixture(); partial.data.members.pop();
    expect(() => parseUefaCoefficients(partial, 2027, now)).toThrow();
    expect(() => parseUefaCoefficients(fixture(), 2028, now)).toThrow();
    const duplicate = fixture(); duplicate.data.members[2].overallRanking.position = 2;
    expect(() => parseUefaCoefficients(duplicate, 2027, now)).toThrow();
  });

  it("ne lit la source qu’une fois même si deux passages se chevauchent", async () => {
    const fetcher = vi.fn(async () => Response.json(fixture()));
    const initial = state.current;
    const calls = await Promise.all([
      syncUefaCoefficients(null, initial, { now, fetcher }),
      syncUefaCoefficients(null, initial, { now, fetcher }),
    ]);
    expect(calls).toEqual(expect.arrayContaining([expect.objectContaining({ ok: true, associations: 55 }), expect.objectContaining({ skipped: true })]));
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = new URL(fetcher.mock.calls[0][0]);
    expect(url.searchParams.get("coefficientType")).toBe("MEN_ASSOCIATION");
    expect(url.searchParams.get("pagesize")).toBe("55");
    expect(url.searchParams.get("seasonYear")).toBe("2027");
    expect(storedUefaCoefficients(state.current)?.checkedAt).toBe(now.toISOString());
    expect(state.current.rankings).toEqual(initial.rankings);
    const earlier = new Date(now.getTime() + 86_399_999);
    expect(await syncUefaCoefficients(null, state.current, { now: earlier, fetcher })).toMatchObject({ skipped: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("conserve le dernier relevé valide après un échec et respecte la désactivation", async () => {
    const snapshot = parseUefaCoefficients(fixture(), 2027, now);
    const first = { ...snapshot, attemptedAt: "2026-12-11T07:00:00Z" };
    state.current[UEFA_COEFFICIENTS_KEY] = first;
    const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
    expect(await syncUefaCoefficients(null, state.current, { now, fetcher })).toMatchObject({ ok: false });
    expect(state.current[UEFA_COEFFICIENTS_KEY]).toMatchObject({ entries: first.entries, publishedAt: first.publishedAt, error: "Source UEFA indisponible (503)" });
    const later = new Date(now.getTime() + 86_400_000);
    state.current[UEFA_COEFFICIENTS_ENABLED] = false;
    expect(await syncUefaCoefficients(null, state.current, { now: later, fetcher })).toMatchObject({ skipped: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
