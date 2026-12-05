import { describe, expect, it } from "vitest";
import { resolveUefaSeasonEvidence, resolveUefaSeasonMappings, UEFA_PROVIDER_COMPETITIONS } from "@/modules/football/uefaSeasonMapping";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const team = (name, id) => ({ id, translations: { countryName: { FR: name } } });
const official = [
  { id: "1", kickOffTime: { dateTime: "2027-06-16T16:00:00Z" }, homeTeam: team("Italie", "ita"), awayTeam: team("Finlande", "fin") },
  { id: "2", kickOffTime: { dateTime: "2027-06-17T16:00:00Z" }, homeTeam: team("Belgique", "bel"), awayTeam: team("Allemagne", "ger") },
];
const matches = [
  { id: "a", season_id: "season", kickoff: "2027-06-16T16:00:00Z", home_club_id: "ita", away_club_id: "fin" },
  { id: "b", season_id: "season", kickoff: "2027-06-17T16:00:00Z", home_club_id: "bel", away_club_id: "ger" },
];
const clubs = { ita: { name: "Italie U21" }, fin: { name: "Finlande U21" }, bel: { name: "Belgique U21" }, ger: { name: "Allemagne U21" } };
const seasons = [{ id: "season", label: "2026-2027", public_active: true }];

describe("raccordement des saisons UEFA", () => {
  it("identifie une saison grâce à deux matchs distincts", () => {
    expect(resolveUefaSeasonEvidence(official, matches, clubs, seasons)).toMatchObject({ status: "verified", season: "2026-2027", public: true });
    expect(UEFA_PROVIDER_COMPETITIONS["13"]).toEqual({ QUALIFYING: "850", TOURNAMENT: "38" });
  });
  it("attend deux matchs et refuse les doublons, saisons contradictoires ou horaires différents", () => {
    expect(resolveUefaSeasonEvidence(official, matches.slice(0, 1), clubs, seasons)).toMatchObject({ status: "pending", evidence: 1 });
    expect(resolveUefaSeasonEvidence(official, [...matches, { ...matches[0], id: "c" }], clubs, seasons).status).toBe("ambiguous");
    expect(resolveUefaSeasonEvidence(official, [matches[0], { ...matches[1], season_id: "other" }], clubs, seasons).status).toBe("ambiguous");
    expect(resolveUefaSeasonEvidence(official, [matches[0], { ...matches[1], kickoff: "2027-06-17T18:00:00Z" }], clubs, seasons).status).toBe("pending");
    expect(resolveUefaSeasonEvidence([official[0], { ...official[1], awayTeam: { ...official[1].awayTeam, isPlaceHolder: true } }], matches, clubs, seasons).status).toBe("pending");
  });
  it("lit la compétition et la saison réelles sans calculer le label depuis l'année UEFA", async () => {
    const db = createFakeSupabase({ competitions: [{ id: "comp", provider: "apifootball", external_id: "38" }], matches: matches.map((m) => ({ ...m, competition_id: "comp" })), clubs: Object.entries(clubs).map(([id, value]) => ({ id, ...value })), seasons: [{ ...seasons[0], competition_id: "comp", label: "2024-2025" }] });
    const result = await resolveUefaSeasonMappings(db, { id: "13" }, official.map((row) => ({ ...row, competitionPhase: "TOURNAMENT" })));
    expect(result.TOURNAMENT).toMatchObject({ status: "verified", externalId: "38", competitionId: "comp", season: "2024-2025" });
    expect(result.QUALIFYING.status).toBe("pending");
  });
});
