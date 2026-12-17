import { describe, expect, it, vi } from "vitest";
import { buildAbroadForm } from "@/lib/abroadForm";

vi.mock("@/lib/belgiansAbroad", () => ({ UNKNOWN_COUNTRY: "Pays non précisé", UNKNOWN_COMPETITION: "Championnat non précisé" }));

describe("classement partagé des Belges en forme", () => {
  it("classe les cinq matchs récents de club, ignore la sélection et les performances anciennes", () => {
    const now = Date.now();
    const date = (days) => new Date(now - days * 86400000).toISOString();
    const data = {
      players: [
        { id: "a", name: "Alice", club_id: "fr", nationality: "Belgium", country: "France" },
        { id: "b", name: "Bob", club_id: "fr", nationality: "Belgium", country: "France" },
        { id: "c", name: "Charlie", club_id: "be", nationality: "Belgium", country: "Belgium" },
      ],
      clubs: { fr: { id: "fr", name: "Paris", ext: { country: "France" } }, be: { id: "be", name: "Bruges", ext: { country: "Belgium" } }, national: { id: "national", team_type: "national" } },
      competitions: {}, stats: {}, memberships: {},
      matches: [{ id: "recent", status: "finished", kickoff: date(1) }, { id: "old", status: "finished", kickoff: date(60) }, { id: "other", status: "finished", kickoff: date(2) }, { id: "national-game", status: "finished", kickoff: date(3) }],
      performances: [
        { player_id: "a", club_id: "fr", match_id: "recent", minutes: 90, goals: 2, rating: 8 },
        { player_id: "a", club_id: "fr", match_id: "old", minutes: 90, goals: 10, rating: 10 },
        { player_id: "a", club_id: "national", match_id: "national-game", minutes: 90, goals: 5 },
        { player_id: "b", club_id: "fr", match_id: "other", minutes: 90, goals: 1 },
        { player_id: "c", club_id: "be", match_id: "recent", minutes: 90, goals: 5 },
      ],
    };
    const result = buildAbroadForm(data);
    expect(result.form.map((item) => item.player.id)).toEqual(["a", "b"]);
    expect(result.form[0]).toMatchObject({ goals: 2, recentCount: 1, rating: 8 });
    expect(result.enriched.map((item) => item.player.id)).not.toContain("c");
  });
  it("limite le total à cinq matchs et ignore un match futur", () => {
    const now = Date.now();
    const matches = Array.from({ length: 6 }, (_, i) => ({ id: String(i), status: "finished", kickoff: new Date(now - (i + 1) * 86400000).toISOString() }));
    matches.push({ id: "future", status: "finished", kickoff: new Date(now + 86400000).toISOString() });
    const result = buildAbroadForm({
      players: [{ id: "a", name: "Alice", club_id: "fr", nationality: "Belgium", country: "France" }],
      clubs: { fr: { id: "fr", name: "Paris", ext: { country: "France" } } },
      competitions: {}, stats: {}, memberships: {}, matches,
      performances: matches.map((match) => ({ player_id: "a", club_id: "fr", match_id: match.id, minutes: 90, goals: 1 })),
    });
    expect(result.form[0]).toMatchObject({ goals: 5, recentCount: 5 });
  });

  it("écarte les joueurs sans match récent, les doublons et les matchs encore en direct", () => {
    const now = Date.parse("2026-12-17T17:00:00Z");
    const result = buildAbroadForm({
      players: ["a", "b"].map((id) => ({ id, name: id, club_id: "nl", nationality: "Belgium", country: "Netherlands" })),
      clubs: { nl: { id: "nl", name: "PSV", ext: { country: "Netherlands" } } },
      competitions: {}, stats: {}, memberships: {},
      matches: [
        { id: "cup", competition_id: "knvb", status: "finished", kickoff: "2026-12-16T20:00:00Z" },
        { id: "older", status: "finished", kickoff: "2026-11-25T18:00:00Z" },
        { id: "live", status: "live", kickoff: "2026-12-17T16:30:00Z" },
      ],
      performances: [
        { player_id: "a", club_id: "nl", match_id: "cup", goals: 1, minutes: 90 },
        { player_id: "a", club_id: "nl", match_id: "cup", goals: 1, minutes: 90 },
        { player_id: "b", club_id: "nl", match_id: "older", goals: 4, minutes: 90 },
        { player_id: "b", club_id: "nl", match_id: "live", goals: 1, minutes: 15 },
      ],
    }, now);
    expect(result.form.map((item) => item.player.id)).toEqual(["a"]);
    expect(result.form[0]).toMatchObject({ recentCount: 1, goals: 1 });
    expect(result.performances.map(({ match }) => match.id)).toEqual(["cup", "older"]);
  });
});
