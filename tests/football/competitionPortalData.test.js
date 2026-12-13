import { describe, expect, it, vi } from "vitest";
import { loadCompetitionPortal, loadInternationalPortalActivity, loadInternationalPortalSeasons } from "@/lib/competitionPortalData";
import { createFakeSupabase } from "../helpers/fakeSupabase";

const hybrid = { id: "c1", name: "Ligue des champions", position: 1, competition_type: "hybrid", public_visible: true };
const league = { id: "c2", name: "Pro League", position: 2, competition_type: "league", ext: { providerType: "League" }, public_visible: true };
const challenger = { id: "c3", name: "Challenger", position: 3, provider: "apifootball", external_id: "145", ext: { providerType: "League" }, public_visible: true };
const cup = { id: "c4", name: "Coupe de jeunes", position: 4, competition_type: "cup", public_visible: null };
const hidden = { id: "c5", name: "Masquée", competition_type: "cup", public_visible: false };
const oldCup = { id: "c6", name: "Coupe ancienne", public_visible: true };
const now = Date.parse("2026-12-13T14:00:00Z");
const nearby = { id: "m1", competition_id: "c4", season_id: "s1", kickoff: "2026-12-13T12:00:00Z", phase: "Group A", ext: { status_short: "FT" } };
const archive = { id: "m2", competition_id: "c4", season_id: "s0", kickoff: "2025-12-13T12:00:00Z", phase: "Final" };

describe("lectures du portail Compétitions", () => {
  it("conserve l’inférence de format et limite le chargement des phases aux fiches utiles", async () => {
    const db = createFakeSupabase({
      competitions: [hidden, cup, challenger, league, hybrid, oldCup],
      matches: [
        nearby, archive,
        { id: "m3", competition_id: "c3", round_raw: "Promotion Play-offs - Semi-finals" },
        { id: "m4", competition_id: "c6", phase: "Quarter-finals" },
        { id: "m5", competition_id: "c6", phase: "Semi-finals" },
      ],
    });
    const from = db.from;
    const matchFilter = vi.fn();
    vi.spyOn(db, "from").mockImplementation((table) => {
      const query = from(table);
      if (table === "matches") {
        const original = query.in;
        query.in = (column, values) => { matchFilter(column, values); return original(column, values); };
      }
      return query;
    });
    const cards = await loadCompetitionPortal(db);
    expect(cards.map(({ id, display_type }) => [id, display_type])).toEqual([
      ["c1", "hybrid"], ["c2", "league"], ["c3", "hybrid"], ["c4", "hybrid"], ["c6", "cup"],
    ]);
    expect(matchFilter).toHaveBeenCalledExactlyOnceWith("competition_id", ["c3", "c4", "c6"]);
  });

  it("retrouve les phases de coupe qui se trouvent après la première page de résultats", async () => {
    const matches = Array.from({ length: 1001 }, (_, index) => ({
      id: String(index).padStart(4, "0"), competition_id: "c4",
      phase: index === 1000 ? "Group A" : "Final",
    }));
    const db = createFakeSupabase({ competitions: [cup], matches });
    expect(await loadCompetitionPortal(db)).toMatchObject([{ id: "c4", display_type: "hybrid" }]);
  });

  it("ne lit aucun match de format si tous les types sont déjà déterminés", async () => {
    const db = createFakeSupabase({ competitions: [hybrid, league, hidden] });
    const from = vi.spyOn(db, "from");
    await loadCompetitionPortal(db);
    expect(from).not.toHaveBeenCalledWith("matches");
    expect(from).not.toHaveBeenCalledWith("seasons");
  });

  it("limite l’activité aux sélections demandées et à la période de 28 jours", async () => {
    const db = createFakeSupabase({
      seasons: [{ id: "s1", competition_id: "c4" }, { id: "s2", competition_id: "c3" }],
      matches: [nearby, archive, { ...nearby, id: "m3", competition_id: "c3" }],
    });
    expect(await loadInternationalPortalSeasons(db, ["c4"])).toEqual([{ id: "s1", competition_id: "c4" }]);
    expect(await loadInternationalPortalActivity(db, ["c4"], now)).toEqual([nearby]);
  });
});
