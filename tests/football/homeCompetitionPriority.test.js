import { describe, expect, it } from "vitest";
import { homeCompetitionSeason, liveCompetitionKey, rankHomeCompetitions } from "@/lib/homeCompetitionPriority";

const now = Date.parse("2026-11-22T12:00:00Z");
const candidate = (id, kickoff, status = "scheduled", extra = {}) => ({ competition: { id, name: id, position: 1 }, matches: [{ kickoff, status, ...extra }] });

describe("compétitions à la une", () => {
  it("sélectionne l'édition publique en direct même si une autre saison est marquée active", () => {
    const seasons = [{ id: "ancienne", label: "2025", public_active: true }, { id: "mondial", label: "2026-2027", import_status: "ready" }, { id: "brouillon", label: "2027", import_status: "draft" }];
    const live = { season_id: "mondial", status: "live", kickoff: "2026-11-22T11:00:00Z" };
    expect(homeCompetitionSeason(seasons, [live], now).id).toBe("mondial");
    expect(homeCompetitionSeason(seasons, [{ ...live, season_id: "brouillon" }], now).id).toBe("ancienne");
    expect(homeCompetitionSeason(seasons, [{ ...live, season_id: null }], now).id).toBe("ancienne");
    expect(homeCompetitionSeason(seasons, [{ ...live, kickoff: "2026-11-10T11:00:00Z" }], now).id).toBe("ancienne");
  });
  it("détecte le début ou la fin d'un direct sans recharger à chaque minute", () => {
    const live = { competition_id: "mondial", status: "live", minute: 2 };
    expect(liveCompetitionKey([live, { ...live, minute: 30 }])).toBe("mondial");
    expect(liveCompetitionKey([{ ...live, minute: 89 }])).toBe("mondial");
    expect(liveCompetitionKey([{ ...live, status: "finished" }])).toBe("");
    expect(liveCompetitionKey([live, { competition_id: "autre", status: "live" }])).toBe("autre,mondial");
  });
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
});
