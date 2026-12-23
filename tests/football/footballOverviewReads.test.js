import { describe, expect, it, vi } from "vitest";
import { readFollowedPlayers, readCompetitionSeasons, readHomeCompetitions, readOverviewCompetitions } from "@/lib/footballOverviewReads";
import { matchesAbroadAge } from "@/lib/abroadAgeFilter";
import { createFakeSupabase } from "../helpers/fakeSupabase";

describe("lectures partagées de l'accueil", () => {
  it("fournit la date de naissance nécessaire aux filtres jeunes", async () => {
    let columns = "";
    const query = { select(value) { columns = value; return this; }, eq() { return this; }, is() { return this; }, then(resolve) { return resolve({ data: [{ id: "p", ...(columns.split(",").includes("birth_date") ? { birth_date: "2009-01-15" } : {}) }] }); } };
    const { data } = await readFollowedPlayers({ from: () => query });
    expect(matchesAbroadAge(data[0], "21", new Date("2026-12-06T00:00:00Z"))).toBe(true);
    expect(matchesAbroadAge(data[0], "unknown", new Date("2026-12-06T00:00:00Z"))).toBe(false);
  });
  it("partage les joueurs simultanément demandés, puis relit après résolution", async () => {
    let done;
    const request = new Promise((resolve) => { done = resolve; });
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), then: request.then.bind(request) };
    const db = { from: vi.fn(() => query) };
    const a = readFollowedPlayers(db), b = readFollowedPlayers(db);
    expect(db.from).toHaveBeenCalledTimes(1);
    done({ data: [{ id: "p" }], error: null });
    expect(await a).toEqual(await b);
    await readFollowedPlayers(db);
    expect(db.from).toHaveBeenCalledTimes(2);
  });
  it("ne confond pas compétitions et joueurs", async () => {
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), then: (resolve) => resolve({ data: [] }) };
    const db = { from: vi.fn(() => query) };
    await Promise.all([readFollowedPlayers(db), readOverviewCompetitions(db)]);
    expect(db.from.mock.calls.map((args) => args[0])).toEqual(["players", "competitions"]);
  });
});

it("accueil : compétitions publiques et choisies dans l'admin, rien d'autre", async () => {
  const chosen = "00000000-0000-4000-8000-000000000001";
  const db = createFakeSupabase({ competitions: [{ id: "a", public_visible: true }, { id: "b", public_visible: null }, { id: "c", public_visible: false }, { id: chosen, public_visible: false }] });
  expect((await readHomeCompetitions(db)).data.map(({ id }) => id)).toEqual(["a", "b"]);
  // Lue plusieurs fois par l'accueil, envoyée une seule.
  expect(readHomeCompetitions(db)).toBeInstanceOf(Promise);
  // « followed-belgians » est un bloc de l'accueil, pas une compétition.
  expect((await readHomeCompetitions(db, [chosen, "followed-belgians"])).data.map(({ id }) => id)).toEqual(["a", "b", chosen]);
});

it("accueil : saisons des compétitions affichées, même au-delà de 1 000 lignes", async () => {
  const seasons = Array.from({ length: 1200 }, (_, index) => ({ id: String(index).padStart(4, "0"), competition_id: index % 12 ? "a" : "z", label: "2026-2027" }));
  const { data, error } = await readCompetitionSeasons(createFakeSupabase({ seasons }), ["a"]);
  expect(error).toBeNull();
  expect(data).toHaveLength(1100);
  expect(await readCompetitionSeasons(null, [])).toEqual({ data: [], error: null });
});
