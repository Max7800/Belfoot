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

const now = new Date("2026-12-10T22:50:00Z");
const sourceDate = "2026-12-10T22:06:16+0000";
const evening = {
  competitions: [
    { id: "c1", provider: "apifootball", external_id: "2" },
    { id: "c4", provider: "apifootball", external_id: "848" },
    { id: "jpl", provider: "apifootball", external_id: "144" },
  ],
  finishedMatches: [{ competition_id: "c4", kickoff: "2026-12-10T20:00:00Z" }],
};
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
      syncUefaCoefficients(null, initial, { ...evening, now, fetcher }),
      syncUefaCoefficients(null, initial, { ...evening, now, fetcher }),
    ]);
    expect(calls).toEqual(expect.arrayContaining([expect.objectContaining({ ok: true, associations: 55 }), expect.objectContaining({ skipped: true })]));
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = new URL(fetcher.mock.calls[0][0]);
    expect(url.searchParams.get("coefficientType")).toBe("MEN_ASSOCIATION");
    expect(url.searchParams.get("pagesize")).toBe("55");
    expect(url.searchParams.get("seasonYear")).toBe("2027");
    expect(storedUefaCoefficients(state.current)?.checkedAt).toBe(now.toISOString());
    expect(state.current.rankings).toEqual(initial.rankings);
    const sameThursday = new Date("2026-12-10T22:59:00Z");
    expect(await syncUefaCoefficients(null, state.current, { ...evening, now: sameThursday, fetcher })).toMatchObject({ skipped: true, reason: "créneau déjà traité" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(["2026-12-09T22:50:00Z", "2026-12-10T22:49:59Z", "2026-12-10T23:00:00Z", "2027-04-01T22:50:00Z"])("ignore %s hors du jeudi à 23 h 50 en Belgique", async (instant) => {
    const fetcher = vi.fn();
    expect(await syncUefaCoefficients(null, state.current, { ...evening, now: new Date(instant), fetcher }))
      .toMatchObject({ skipped: true, reason: "hors du créneau du jeudi" });
    expect(fetcher).not.toHaveBeenCalled();
    expect(state.current[UEFA_COEFFICIENTS_KEY]).toBeUndefined();
  });

  it("accepte 23 h 50 en heure d’été, y compris si les derniers matchs ont eu lieu mercredi", async () => {
    const fetcher = vi.fn(async () => Response.json(fixture()));
    const thursday = new Date("2027-04-01T21:50:00Z");
    const finishedMatches = [{ competition_id: "c1", kickoff: "2027-03-31T19:00:00Z" }];
    expect(await syncUefaCoefficients(null, state.current, { ...evening, finishedMatches, now: thursday, fetcher })).toMatchObject({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("ignore une semaine vide et attend la fin des matchs européens", async () => {
    const fetcher = vi.fn();
    const finishedMatches = [
      { competition_id: "c1", kickoff: "2026-12-03T20:00:00Z" },
      { competition_id: "jpl", kickoff: "2026-12-10T20:00:00Z" },
    ];
    expect(await syncUefaCoefficients(null, state.current, { ...evening, finishedMatches, now, fetcher }))
      .toMatchObject({ skipped: true, reason: "aucun match européen récent terminé" });
    expect(await syncUefaCoefficients(null, state.current, { ...evening, liveMatches: [{ competition_id: "c4" }], now, fetcher }))
      .toMatchObject({ skipped: true, reason: "match européen en cours" });
    expect(fetcher).not.toHaveBeenCalled();
    expect(state.current[UEFA_COEFFICIENTS_KEY]).toBeUndefined();
  });

  it("conserve le dernier relevé valide après un échec et respecte la désactivation", async () => {
    const snapshot = parseUefaCoefficients(fixture(), 2027, now);
    const first = { ...snapshot, attemptedAt: "2026-12-03T22:50:00Z" };
    state.current[UEFA_COEFFICIENTS_KEY] = first;
    const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
    expect(await syncUefaCoefficients(null, state.current, { ...evening, now, fetcher })).toMatchObject({ ok: false });
    expect(state.current[UEFA_COEFFICIENTS_KEY]).toMatchObject({ entries: first.entries, publishedAt: first.publishedAt, error: "Source UEFA indisponible (503)" });
    const later = new Date("2026-12-17T22:50:00Z");
    state.current[UEFA_COEFFICIENTS_ENABLED] = false;
    expect(await syncUefaCoefficients(null, state.current, { ...evening, now: later, fetcher })).toMatchObject({ skipped: true, reason: "désactivé" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
