import { describe, expect, it, vi } from "vitest";
import { homeFeedSelection } from "@/lib/editorialTaxonomy";
import { homeProspectsPayload } from "@/lib/homeProspects";
import { minutesByTeam } from "@/lib/prospectViews";
import { normalizeHomeConfig } from "@/lib/homeSections";

vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));

const player = (id, extra = {}) => ({
  player: { id, name: `Joueur ${id}`, photo_url: null, position: "MID" }, age: 19, club: { id: "c", name: "Club", logo_url: "logo" },
  totals: { minutes: 900, goals: 3, assists: 1 }, form: { appearances: 3, minutes: 270, goals: 2, assists: 0, team: "Réserve", points: 390 }, ...extra,
});

describe("la relève sur l'accueil", () => {
  it("ne garde que l'affiché ; jamais un joueur qui a choisi un autre pays", () => {
    const row = (playerId) => ({ playerId, matchId: `m-${playerId}`, kickoff: "2026-12-20", goals: 1, assists: 0, home: "A", away: "B", score: "1-0" });
    const result = homeProspectsPayload({ generatedAt: "2026-12-23", prospects: [player("a"), player("b", { otherCountry: "Maroc" })], latest: [row("b"), row("a")] });
    expect(result.count).toBe(2);
    expect(result.moment).toEqual([{ player: { id: "a", name: "Joueur a", photo_url: null }, age: 19, club: { name: "Réserve", logo_url: "logo" }, appearances: 3, minutes: 270, goals: 2, assists: 0 }]);
    expect(result.latest.map((item) => [item.player.id, item.matchId])).toEqual([["a", "m-a"]]);
    expect(result.minutes).toEqual([{ player: { id: "a", name: "Joueur a", photo_url: null }, club: "Club", minutes: 900 }]);
    // Trop peu de joueurs : pas de onze inventé.
    expect(result.eleven).toBeNull();
  });
});

describe("blocs de l'accueil", () => {
  it("le onze suit « En forme » tant que l'administration ne l'a pas placé", () => {
    const keys = (sections) => normalizeHomeConfig({ sections }).sections.map(({ key }) => key);
    const saved = { jpl: { order: 0 }, watch: { order: 1 }, form: { order: 2 }, leagues: { order: 3 }, news: { order: 4 }, brief: { order: 5 }, europe: { order: 6, enabled: false } };
    expect(keys(saved).filter((key) => key !== "live").slice(0, 5)).toEqual(["jpl", "watch", "form", "releve", "leagues"]);
    expect(keys({ ...saved, releve: { order: 9 } }).at(-1)).toBe("releve");
  });
  it("fil d'actualité : l'article en grand dans la une n'y est pas répété", () => {
    const items = ["1", "2", "3", "4", "5", "6", "7", "8"].map((id) => ({ id }));
    const settings = { featuredId: "3", rubrics: [], tabs: [] };
    expect(homeFeedSelection(items, settings).map(({ id }) => id)).toEqual(["1", "2", "4", "5", "6", "7"]);
    expect(homeFeedSelection(items, settings, false).map(({ id }) => id)).toEqual(["1", "2", "3", "4", "5", "6"]);
  });
  it("minutes de la saison : celles du club et de sa réserve sont séparées", () => {
    const item = { club: { name: "Club" }, totals: { minutes: 1214 }, otherTeam: { name: "Réserve", minutes: 668 } };
    expect(minutesByTeam(item)).toBe("Club\u00a0546, Réserve\u00a0668");
    expect(minutesByTeam({ ...item, otherTeam: { name: "Réserve", minutes: 1214 } })).toBe("Réserve");
    expect(minutesByTeam({ ...item, otherTeam: null })).toBe("Club");
  });
});
