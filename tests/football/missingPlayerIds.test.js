import { describe, expect, it, vi } from "vitest";
import { completeMatchLineups } from "@/modules/football/matchDetailRequests";
import { fillMissingPlayerIds, resolveMissingPlayerIds } from "@/modules/football/missingPlayerIds";

const clubMap = { 10: "futures", 20: "genk" };
const row = (name, number, id = null, extra = {}) => ({ team_ext: "10", player_ext: id, player_name: name, number, ...extra });
const roster = (...players) => players.map(([external_id, name, club_id = "futures"]) => ({ external_id, name, club_id }));
const ids = (rows, list) => [...resolveMissingPlayerIds(rows, list, clubMap)].map(([item, id]) => [item.player_name, id]);

describe("joueur envoyé sans identifiant par le fournisseur", () => {
  it("retrouve l'identifiant dans le bilan de saison du même club", () => {
    const rows = [row("Kamiel Exemple", 96), row("Cheikh Kéita Ndao", 31), row("Déjà Là", 5, "50")];
    expect(ids(rows, roster(["1", "K. Exemple"], ["2", "C. Kéita"], ["3", "K. Exemple", "genk"]))).toEqual([["Kamiel Exemple", "1"], ["Cheikh Kéita Ndao", "2"]]);
  });
  it("ne tranche pas entre deux candidats, ni avec un joueur déjà aligné", () => {
    expect(ids([row("Luc Double", 9)], roster(["1", "L. Double"], ["2", "Luc Double"]))).toEqual([]);
    expect(ids([row("Paul Frère", 58), row("Aimé Frère", 17, "7")], roster(["7", "A. Frère"]))).toEqual([]);
    expect(ids([row("Luc Aligné", 9), row("L. Aligné", 10, "1")], roster(["1", "L. Aligné"]))).toEqual([]);
    expect(ids([row("Luc Jumeau", 9), row("Léo Jumeau", 11)], roster(["1", "L. Jumeau"]))).toEqual([]);
    expect(ids([row("Autre Club", 9, null, { team_ext: "99" })], roster(["1", "A. Club"]))).toEqual([]);
  });
  it("relie la composition et les statistiques d'une même personne", () => {
    expect(ids([row("Kamiel Exemple", 96), row("K. Exemple", 96)], roster(["1", "K. Exemple"]))).toEqual([["Kamiel Exemple", "1"], ["K. Exemple", "1"]]);
    expect(ids([row("Kamiel Exemple", 96), row("K. Exemple", 96, "1")], [])).toEqual([["Kamiel Exemple", "1"]]);
  });
  it("ne lit la base que si un identifiant manque, et ne bloque jamais l'import", async () => {
    const query = { select: () => query, eq: () => query, in: () => query, is: () => query, limit: vi.fn(async () => ({ data: [{ club_id: "futures", player: { external_id: "1", name: "K. Exemple" } }], error: null })) };
    const db = { from: vi.fn(() => query) };
    expect(await fillMissingPlayerIds(db, { rows: [row("Complet", 1, "9")], clubMap, seasonId: "s" })).toBe(0);
    expect(db.from).not.toHaveBeenCalled();
    const rows = [row("Kamiel Exemple", 96)];
    expect(await fillMissingPlayerIds(db, { rows, clubMap, seasonId: "s" })).toBe(1);
    expect(rows[0].player_ext).toBe("1");
    query.limit = async () => ({ data: null, error: { message: "indisponible" } });
    const untouched = [row("Kamiel Exemple", 96)];
    expect(await fillMissingPlayerIds(db, { rows: untouched, clubMap, seasonId: "s" })).toBe(0);
    expect(untouched[0].player_ext).toBeNull();
  });
});

describe("composition d'avant-match", () => {
  const eleven = (team, offset) => Array.from({ length: 11 }, (_, i) => ({ team_ext: team, player_ext: String(offset + i), player_name: `Joueur ${offset + i}`, number: i + 1, starter: true }));
  const match = { home_club_id: "futures", away_club_id: "genk" };
  it("est complète même si un titulaire n'a pas d'identifiant", () => {
    const home = eleven("10", 100); home[0] = { ...home[0], player_ext: null };
    const lineups = [{ team_ext: "10", players: home }, { team_ext: "20", players: eleven("20", 200) }];
    expect(completeMatchLineups(lineups, clubMap, match)).toBe(true);
    home[0].player_name = null;
    expect(completeMatchLineups(lineups, clubMap, match)).toBe(false);
  });
  it("reste incomplète à dix titulaires", () => {
    expect(completeMatchLineups([{ team_ext: "10", players: eleven("10", 100).slice(1) }, { team_ext: "20", players: eleven("20", 200) }], clubMap, match)).toBe(false);
  });
});
