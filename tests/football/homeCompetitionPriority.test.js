import { describe, expect, it } from "vitest";
import { homeCompetitionTiles, rankHomeCompetitions } from "@/lib/homeCompetitionPriority";

const now = Date.parse("2026-11-22T12:00:00Z");
const candidate = (id, kickoff, status = "scheduled", extra = {}) => ({ competition: { id, name: id, position: 1 }, matches: [{ kickoff, status, ...extra }] });

describe("compétitions à la une", () => {
  it("classe les matchs actuels et écarte les compétitions achevées, même épinglées", () => {
    const rows = [candidate("qualifs", "2026-10-05T12:00:00Z", "finished"), candidate("D2", "2026-11-23T12:00:00Z"), candidate("Pro", "2026-11-22T10:00:00Z", "live"), candidate("UEFA", "2026-11-26T12:00:00Z")];
    expect(rankHomeCompetitions(rows, { now, featuredId: "qualifs" }).map((r) => r.competition.id)).toEqual(["Pro", "D2", "UEFA"]);
  });
  it("limite à cinq et utilise la préférence comme départage", () => {
    const rows = Array.from({ length: 8 }, (_, i) => candidate(String(i), "2026-11-23T12:00:00Z"));
    const result = rankHomeCompetitions(rows, { now, featuredId: "7" });
    expect(result).toHaveLength(5);
    expect(result[0].competition.id).toBe("7");
  });
  it("ignore les dates éloignées, invalides, reportées et rencontres passées non finalisées", () => {
    const rows = [candidate("loin", "2027-03-25T19:45:00Z"), candidate("date", "invalid"), candidate("report", "2026-11-23T12:00:00Z", "postponed"), candidate("nonjoue", "2026-11-21T12:00:00Z")];
    expect(rankHomeCompetitions(rows, { now })).toEqual([]);
  });
  it("inclut un tournoi international public actif hors de la liste de l'admin, sans exposer les compétitions masquées", () => {
    const world = candidate("mondial", "2026-11-22T11:00:00Z", "live");
    world.competition.competition_scope = "international";
    const hidden = candidate("masquee", "2026-11-22T11:00:00Z", "live");
    hidden.competition = { ...hidden.competition, competition_scope: "international", public_visible: false };
    const other = candidate("autre", "2026-11-22T11:00:00Z", "live");
    const configured = candidate("pro", "2026-11-23T12:00:00Z");
    expect(rankHomeCompetitions([configured, world, hidden, other], { now, configuredIds: ["pro"] }).map((row) => row.competition.id)).toEqual(["mondial", "pro"]);
  });
  it("ne promeut pas un tournoi international trop éloigné", () => {
    const world = candidate("mondial", "2026-11-26T12:00:00Z");
    world.competition.competition_scope = "international";
    expect(rankHomeCompetitions([world], { now, configuredIds: ["pro"] })).toEqual([]);
  });
  it("ajoute la Croky Cup et la Ligue des champions aux cinq aperçus actifs", () => {
    const active = Array.from({ length: 5 }, (_, i) => candidate(`actif-${i}`, "2026-11-23T12:00:00Z"));
    const publicCompetition = (id, external_id) => ({
      competition: { id, provider: "apifootball", external_id, name: id, public_visible: true },
      activeSeason: { id: `s-${id}` }, matches: [],
    });
    const croky = publicCompetition("Croky Cup", "147");
    const champions = publicCompetition("Ligue des champions", "2");
    const tiles = homeCompetitionTiles([...active, croky, champions], { now });
    expect(tiles.slice(0, 5).map(({ competition }) => competition.id)).toEqual(active.map(({ competition }) => competition.id));
    expect(tiles.slice(5)).toEqual([croky, champions]);
    croky.competition.public_visible = false;
    expect(homeCompetitionTiles([...active, croky, champions], { now })).toHaveLength(6);
  });
});
