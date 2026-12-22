import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { loadPlayerStatsForPlayers } from "@/lib/publicFootballData";
import { createFakeSupabase } from "../helpers/fakeSupabase";

// 30/10/2026 : l'accueil et la page Belges lisaient les 5 saisons passées importées
// la veille pour n'afficher que la saison en cours.
const rows = [
  { id: "a", player_id: "p1", season: "2026-2027" }, { id: "b", player_id: "p1", season: "2026" },
  { id: "c", player_id: "p1", season: "2025-2026" }, { id: "d", player_id: "p1", season: "2025" }, { id: "e", player_id: "p2", season: "2021" },
];
describe("statistiques des saisons récentes seulement", () => {
  it("à partir de 2026 : 2026-2027 et la saison civile 2026 ; à partir de 2025 : aussi 2025 ; sans filtre : tout", async () => {
    const db = createFakeSupabase({ public_reconciled_player_season_imports: rows });
    expect((await loadPlayerStatsForPlayers(db, ["p1", "p2"], { sinceSeason: 2026 })).map((row) => row.id).sort()).toEqual(["a", "b"]);
    expect((await loadPlayerStatsForPlayers(db, ["p1", "p2"], { sinceSeason: 2025 })).map((row) => row.id).sort()).toEqual(["a", "b", "c", "d"]);
    expect(await loadPlayerStatsForPlayers(db, ["p1", "p2"])).toHaveLength(5);
  });
  it("inclut les feuilles de coupe pour les pages qui les demandent", async () => {
    const cup = { id: "cup", player_id: "p1", season: "2026-2027", minutes: 90 };
    const db = createFakeSupabase({ player_season_stats: rows, public_reconciled_player_season_stats: [...rows, cup] });
    const totals = await loadPlayerStatsForPlayers(db, ["p1"], { sinceSeason: 2026, includeCupSheets: true });
    expect(totals.map(({ id }) => id).sort()).toEqual(["a", "b", "cup"]);
  });
  it("repli sur une vue absente ou un timeout, mais pas sur une erreur de droits", async () => {
    for (const code of ["PGRST205", "42P01", "57014", "42501"]) {
      const fixture = createFakeSupabase({ public_player_season_stats: rows });
      const calls = [];
      const db = { from(name) {
        calls.push(name);
        if (name === "public_reconciled_player_season_stats") {
          const q = { select: () => q, in: () => q, gte: () => q, order: () => q,
            range: async () => ({ data: null, error: { code } }) };
          return q;
        }
        return fixture.from(name);
      } };
      const pending = loadPlayerStatsForPlayers(db, ["p1"], { sinceSeason: 2026, includeCupSheets: true });
      if (code === "42501") {
        await expect(pending).rejects.toMatchObject({ code });
        expect(calls).toEqual(["public_reconciled_player_season_stats"]);
      } else {
        expect((await pending).map((row) => row.id).sort()).toEqual(["a", "b"]);
        expect(calls).toEqual(["public_reconciled_player_season_stats", "public_player_season_stats"]);
      }
    }
  });
  it("calcul partagé : relit après un délai dépassé, sans se rabattre sur les anciens cumuls", async () => {
    let calls = 0;
    const q = { select: () => q, in: () => q, gte: () => q, order: () => q, range: async () => ({ data: null, error: { code: "57014" } }) };
    const db = { from(name) { calls++; expect(name).toBe("public_reconciled_player_season_stats"); return q; } };
    await expect(loadPlayerStatsForPlayers(db, ["p1"], { includeCupSheets: true, strict: true })).rejects.toMatchObject({ code: "57014" });
    expect(calls).toBe(3);
  });
  it("accueil : saison en cours ; page Belges : en cours et précédente", () => {
    expect(fs.readFileSync("lib/homeBelgians.js", "utf8")).toContain("{ sinceSeason: currentSeasonStart(), strict: true }");
    expect(fs.readFileSync("lib/abroadForm.js", "utf8")).toContain("{ sinceSeason: currentSeasonStart() - 1, includeCupSheets: true, strict }");
  });
});
