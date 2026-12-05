import { describe, expect, it, vi } from "vitest";
import { readFollowedPlayers, readOverviewCompetitions, readOverviewSeasons } from "@/lib/footballOverviewReads";
import { matchesAbroadAge } from "@/lib/abroadAgeFilter";

describe("lectures partagées de l'accueil", () => {
  it("fournit la date de naissance nécessaire aux filtres jeunes", async () => {
    let columns = "";
    const query = { select(value) { columns = value; return this; }, eq() { return this; }, then(resolve) { return resolve({ data: [{ id: "p", ...(columns.split(",").includes("birth_date") ? { birth_date: "2009-01-15" } : {}) }] }); } };
    const { data } = await readFollowedPlayers({ from: () => query });
    expect(matchesAbroadAge(data[0], "21", new Date("2026-12-06T00:00:00Z"))).toBe(true);
    expect(matchesAbroadAge(data[0], "unknown", new Date("2026-12-06T00:00:00Z"))).toBe(false);
  });
  it("partage les joueurs simultanément demandés, puis relit après résolution", async () => {
    let done;
    const request = new Promise((resolve) => { done = resolve; });
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), then: request.then.bind(request) };
    const db = { from: vi.fn(() => query) };
    const a = readFollowedPlayers(db), b = readFollowedPlayers(db);
    expect(db.from).toHaveBeenCalledTimes(1);
    done({ data: [{ id: "p" }], error: null });
    expect(await a).toEqual(await b);
    await readFollowedPlayers(db);
    expect(db.from).toHaveBeenCalledTimes(2);
  });
  it("ne confond pas compétitions et joueurs", async () => {
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), then: (resolve) => resolve({ data: [] }) };
    const db = { from: vi.fn(() => query) };
    await Promise.all([readFollowedPlayers(db), readOverviewCompetitions(db)]);
    expect(db.from.mock.calls.map((args) => args[0])).toEqual(["players", "competitions"]);
  });
});

it("charge aussi les saisons publiées situées après les 1000 premières lignes", async () => {
  const seasons = Array.from({ length: 1000 }, (_, i) => ({ id: String(i).padStart(4, "0"), competition_id: "autre" }));
  seasons.push({ id: "1000", competition_id: "mondial", label: "2026-2027", public_active: true, import_status: "active" });
  const db = { from: vi.fn(() => ({ select() { return this; }, order() { return this; }, range(from, to) { return Promise.resolve({ data: seasons.slice(from, to + 1), error: null }); } })) };
  const result = await readOverviewSeasons(db);
  expect(result.error).toBeNull();
  expect(result.data).toHaveLength(1001);
  expect(result.data.find((season) => season.competition_id === "mondial")?.public_active).toBe(true);
  expect(db.from).toHaveBeenCalledTimes(2);
});
