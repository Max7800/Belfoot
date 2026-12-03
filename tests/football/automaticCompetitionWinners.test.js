import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/siteSettings", () => ({ updateSiteSettings: vi.fn() }));
vi.mock("@/lib/competitionWinnerSuggestions", () => ({ loadCupWinnerSuggestions: vi.fn() }));
import { updateSiteSettings } from "@/lib/siteSettings";
import { loadCupWinnerSuggestions } from "@/lib/competitionWinnerSuggestions";
import { runAutomaticCompetitionWinners } from "@/lib/automaticCompetitionWinners";
import { absoluteUrl } from "@/lib/siteUrl";

describe("palmarès automatique", () => {
  let settings, db;
  beforeEach(() => {
    settings = {};
    updateSiteSettings.mockImplementation(async (_db, change) => {
      const patch = typeof change === "function" ? change(settings) : change;
      if (!patch) return null;
      settings = { ...settings, ...patch };
      return settings;
    });
    const query = { select: () => query, eq: () => query, then: (resolve) => resolve({ data: [{ id: "c", public_visible: true, competition_type: "cup" }] }) };
    db = { from: () => query, rpc: vi.fn().mockResolvedValue({ data: 2 }) };
  });
  it("ajoute les candidats sourcés, signale les désaccords et attend six heures", async () => {
    loadCupWinnerSuggestions.mockResolvedValue([
      { season: "2024-2025", status: "candidate", winner: "A", source: "https://uefa.com/a" },
      { season: "2026-2027", status: "candidate", winner: "B", clubId: "club", matchId: "match" },
      { season: "2022-2023", status: "needs_review", reason: "résultats contradictoires" },
      { season: "2023-2024", status: "candidate", winner: "Sans source" },
    ]);
    const result = await runAutomaticCompetitionWinners(db);
    expect(result).toMatchObject({ ok: true, added: 2, review: 1 });
    expect(db.rpc).toHaveBeenCalledWith("append_competition_winners", { p_competition_id: "c", p_entries: [
      { season: "2024-2025", winner: "A", club_id: null, source: "https://uefa.com/a" },
      { season: "2026-2027", winner: "B", club_id: "club", source: absoluteUrl("/matchs/match") },
    ] });
    expect(await runAutomaticCompetitionWinners(db)).toBeNull();
  });
  it("ne lance rien si désactivé et signale une erreur de base", async () => {
    settings.football_champions_winners_enabled = false;
    expect(await runAutomaticCompetitionWinners(db)).toBeNull();
    settings.football_champions_winners_enabled = true;
    loadCupWinnerSuggestions.mockRejectedValue(new Error("Base indisponible"));
    expect(await runAutomaticCompetitionWinners(db)).toMatchObject({ ok: false, detail: "Base indisponible" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
