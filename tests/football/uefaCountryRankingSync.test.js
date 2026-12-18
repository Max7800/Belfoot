import { beforeEach, describe, expect, it, vi } from "vitest";
import { UEFA_RANKING_STATE, formatUefaPoints } from "@/lib/uefaCountryRanking";
import { parseUefaCountryRanking, syncUefaCountryRanking } from "@/modules/football/uefaCountryRankingSync";

const state = vi.hoisted(() => ({ current: {} }));
vi.mock("@/lib/siteSettings", async (importOriginal) => ({
  ...await importOriginal(),
  updateSiteSettings: async (_db, patch) => {
    const change = patch(state.current);
    if (!change) return null;
    return state.current = { ...state.current, ...change };
  },
}));

const nations = "England|Italy|Spain|Germany|France|Portugal|Belgium|Netherlands|Türkiye|Greece|Czechia|Denmark|Poland|Norway|Cyprus|Switzerland|Austria|Hungary|Scotland|Croatia|Sweden|Romania|Ukraine|Azerbaijan|Israel|Slovenia|Bulgaria|Slovakia|Serbia|Russia|Iceland|Ireland|Armenia|Latvia|Bosnia-Herzegovina|Kosovo|Finland|Kazakhstan|Liechtenstein|Albania|Moldova|Faroe Islands|North Macedonia|Andorra|Belarus|Lithuania|Gibraltar|Malta|Georgia|Estonia|Northern Ireland|Luxembourg|Montenegro|Wales|San Marino".split("|");
function ranking(countries = nations) {
  const rows = countries.map((nation, index) => {
    const coefficient = (67.675 + 6 - index).toFixed(3);
    return `<tr class="countryline"><td>${index + 1}</td><td><img alt="eq"></td><td>${nation}</td><td>0.000</td><td>0.000</td><td>0.000</td><td>0.000</td><td>${coefficient}</td><td>${coefficient}</td><td>${nation === "Belgium" ? "5/ 5" : "4"}</td></tr>`;
  });
  return `<table><tr><th>#</th><th></th><th>country</th><th>22/23</th><th>23/24</th><th>24/25</th><th>25/26</th><th>26/27</th><th>ranking</th><th>teams</th></tr>${rows.join("")}</table>`;
}

const now = new Date("2026-12-18T07:00:00Z");
const lastModified = "Thu, 17 Dec 2026 22:10:25 GMT";
const feed = (body = ranking(), date = lastModified) => vi.fn(async () => new Response(body, { headers: { "last-modified": date } }));

beforeEach(() => {
  state.current = { rankings: { uefa: { rank: "7", points: "67,675" } } };
});

describe("coefficient UEFA automatique des associations", () => {
  it("conserve le rang, les cinq saisons et le cumul au millième", () => {
    const snapshot = parseUefaCountryRanking(ranking(), 2027);
    expect(snapshot.seasons).toEqual(["22/23", "23/24", "24/25", "25/26", "26/27"]);
    expect(snapshot.entries).toHaveLength(55);
    expect(snapshot.entries[6]).toEqual({ rank: 7, code: "BE", points: [0, 0, 0, 0, 67675], total: 67675, activeClubs: 5, allClubs: 5 });
    expect(formatUefaPoints(snapshot.entries[6].total)).toBe("67,675");
  });

  it("refuse une édition tronquée, d'une autre saison ou dont le cumul est incohérent", () => {
    expect(() => parseUefaCountryRanking(ranking(nations.slice(0, -1)), 2027)).toThrow(/incomplet/);
    expect(() => parseUefaCountryRanking(ranking(), 2028)).toThrow(/Saisons/);
    expect(() => parseUefaCountryRanking(ranking().replace("<td>67.675</td>", "<td>1.125</td>"), 2027)).toThrow(/Cumul/);
  });

  it("utilise le passage du matin et laisse intacte la saisie manuelle", async () => {
    const fetcher = feed();
    expect(await syncUefaCountryRanking(null, state.current, { now: new Date("2026-12-18T04:00:00Z"), fetcher })).toEqual({ skipped: true });
    expect(await syncUefaCountryRanking(null, state.current, { now, fetcher })).toMatchObject({ ok: true, changed: true, associations: 55 });
    expect(state.current.rankings.uefa.points).toBe("67,675");
    expect(state.current[UEFA_RANKING_STATE].sourceUpdatedAt).toBe("2026-12-17T22:10:25.000Z");
    expect(await syncUefaCountryRanking(null, state.current, { now: new Date("2026-12-18T12:00:00Z"), fetcher })).toEqual({ skipped: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("préserve le dernier classement quand la source répond avec des données obsolètes ou invalides", async () => {
    await syncUefaCountryRanking(null, state.current, { now, fetcher: feed() });
    const { entries, checkedAt } = state.current[UEFA_RANKING_STATE];
    const nextMorning = new Date("2026-12-19T07:00:00Z");
    const stale = feed(ranking(), "Wed, 16 Dec 2026 22:00:00 GMT");
    expect(await syncUefaCountryRanking(null, state.current, { now: nextMorning, fetcher: stale })).toMatchObject({ ok: false, error: "Source plus ancienne que le classement en ligne" });
    const followingMorning = new Date("2026-12-20T07:00:00Z");
    expect(await syncUefaCountryRanking(null, state.current, { now: followingMorning, fetcher: feed("404") })).toMatchObject({ ok: false });
    expect(state.current[UEFA_RANKING_STATE]).toMatchObject({ entries, checkedAt, attemptedAt: followingMorning.toISOString() });
  });
});
