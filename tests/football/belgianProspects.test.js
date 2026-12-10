import { describe, expect, it } from "vitest";
import { loadBelgianProspects, selectProspects } from "@/lib/belgianProspects";

const now = new Date("2026-12-07T10:00:00Z");
const clubs = { local: { id: "local", name: "Club belge" }, away: { id: "away", name: "Club étranger" } };
const player = (id, birth, club = "local") => ({ id, name: id, nationality: "Belgium", birth_date: birth, club_id: club });
const stat = (id, club, minutes) => ({ player_id: id, club_id: club, season: "2026-2027", appearances: 5, minutes });

describe("repérage de la relève", () => {
  it("inclut les 21 ans en Belgique et à l'étranger, mais jamais les 22 ans ou les dates inconnues", () => {
    const players = [player("21 ans", "2005-12-07"), player("21 étranger", "2005-12-08", "away"), player("22 ans", "2004-12-07"), player("âge inconnu", null)];
    const rows = players.map((p) => stat(p.id, p.club_id, 800));
    expect(selectProspects(players, clubs, rows, [], now).map((item) => item.player.id)).toEqual(["21 ans", "21 étranger"]);
  });
  it("accepte une sélection officielle active même sans minutes et ignore les clubs précédents", () => {
    const players = [player("sélectionné", "2007-01-01"), player("ancien club", "2007-01-01")];
    const rows = [stat("ancien club", "away", 900)];
    const callups = [{ player_id: "sélectionné", active: true }, { player_id: "ancien club", active: false }];
    const result = selectProspects(players, clubs, rows, callups, now);
    expect(result.map((item) => item.player.id)).toEqual(["sélectionné"]);
    expect(result[0].official).toBe(true);
    expect(result[0].totals.minutes).toBe(0);
  });
  it("n'affiche pas un joueur sans convocation et en dessous du seuil de minutes", () => {
    const players = [player("449", "2007-01-01"), player("450", "2007-01-01")];
    expect(selectProspects(players, clubs, [stat("449", "local", 449), stat("450", "local", 450)], [], now).map((item) => item.player.id)).toEqual(["450"]);
  });
  it("inclut un jeune Belge déjà suivi avec peu de minutes sans lui inventer une sélection", () => {
    const players = [{ ...player("Nathan De Cat", "2008-07-19", "away"), tracked: true }, { ...player("suivi sans minutes", "2008-07-19", "away"), tracked: true }];
    const result = selectProspects(players, clubs, [stat("Nathan De Cat", "away", 78)], [], now);
    expect(result.map((item) => item.player.id)).toEqual(["Nathan De Cat"]);
    expect(result[0]).toMatchObject({ official: false, followedWithMinutes: true, totals: { minutes: 78 } });
  });
  it("conserve un Belge sous d'autres couleurs sans l'annoncer sélectionné par la Belgique", () => {
    const maamar = { ...player("Maamar", "2005-03-23"), nationality: "Belgique, Maroc", national_team_id: "morocco" };
    const nationalClubs = { ...clubs, morocco: { id: "morocco", name: "Maroc", team_type: "national", national_category: "senior" } };
    const [item] = selectProspects([maamar], nationalClubs, [stat("Maamar", "local", 900)], [], now);
    expect(item).toMatchObject({ otherColors: true, nationalTeam: "Maroc", official: false });
    expect(selectProspects([maamar], nationalClubs, [], [{ player_id: "Maamar", active: true }], now)[0]).toMatchObject({ otherColors: true, official: false });
    const youth = { ...clubs, morocco: { ...nationalClubs.morocco, national_category: "u21" } };
    expect(selectProspects([maamar], youth, [stat("Maamar", "local", 900)], [], now)[0].otherColors).toBe(false);
  });
  it("inclut un jeune binational présent dans une liste officielle belge même si la fiche ne mentionne pas la Belgique", () => {
    const players = [{ ...player("sélection officielle", "2007-01-01"), nationality: "France" }, { ...player("sans liste", "2007-01-01"), nationality: "France" }];
    const rows = [stat("sans liste", "local", 900)];
    const callups = [{ player_id: "sélection officielle", active: true }];
    expect(selectProspects(players, clubs, rows, callups, now).map((item) => item.player.id)).toEqual(["sélection officielle"]);
  });
  it("suit le club actuel et ignore les statistiques et le championnat de l'ancien club", () => {
    const players = [{ ...player("transféré", "2007-01-01"), competition: "Ancienne ligue", league_stats: { season: "2026-2027", appearances: 10, minutes: 900 } }];
    const memberships = [{ player_id: "transféré", club_id: "away", active: true, is_primary: true, season_start_year: 2026 }];
    const oldStats = [stat("transféré", "local", 900)];
    const callups = [{ player_id: "transféré", active: true }];
    const [item] = selectProspects(players, clubs, oldStats, callups, now, memberships);
    expect(item.club.id).toBe("away");
    expect(item.clubNeedsConfirmation).toBe(true);
    expect(item.totals.minutes).toBe(0);
    expect(item.competition).toBeNull();
  });
  it("utilise le championnat du club actuel quand ses statistiques le permettent", () => {
    const players = [player("transféré", "2007-01-01")];
    const memberships = [{ player_id: "transféré", club_id: "away", active: true, season_start_year: 2026 }];
    const rows = [{ ...stat("transféré", "away", 600), competition_id: "ligue" }];
    const competitions = { ligue: { id: "ligue", name: "Championnat étranger", competition_type: "league", ext: { country: "France" } } };
    const [item] = selectProspects(players, clubs, rows, [], now, memberships, competitions);
    expect(item.club.id).toBe("away");
    expect(item.competition).toBe("Championnat étranger");
    expect(item.totals.minutes).toBe(600);
  });
});

describe("chargement de la relève", () => {
  it("conserve les profils si les matchs sont indisponibles et complète la liste officielle", async () => {
    const data = {
      players: [player("belge", "2007-01-01"), { ...player("sélectionné", "2007-01-01"), nationality: "France" }],
      player_season_stats: [stat("belge", "local", 600)],
      player_team_seasons: [],
      national_team_callups: [{ id: "conv-1", player_id: "sélectionné", national_team_id: "u21", active: true, source: "rbfa" }],
      competitions: [],
    };
    class Query {
      constructor(table) { this.table = table; this.filters = []; }
      select() { return this; } eq(key, value) { this.filters.push(["eq", key, value]); return this; }
      in(key, value) { this.filters.push(["in", key, value]); return this; }
      ilike(key, value) { this.filters.push(["ilike", key, value]); return this; }
      gte() { return this; } order() { return this; } range() { return this; } or() { return this; } limit() { return this; }
      then(resolve, reject) {
        if (this.table === "matches") return Promise.resolve({ data: null, error: { code: "timeout" } }).then(resolve, reject);
        if (this.table === "clubs") {
          const teams = this.filters.some(([, key]) => key === "national_category");
          return Promise.resolve({ data: teams ? [{ id: "u21", national_category: "u21", name: "Belgique U21" }] : Object.values(clubs), error: null }).then(resolve, reject);
        }
        let rows = data[this.table] || [];
        for (const [operator, key, value] of this.filters) {
          if (operator === "eq" && key !== "active") rows = rows.filter((row) => row[key] === value);
          if (operator === "in") rows = rows.filter((row) => value.includes(row[key]));
          if (operator === "ilike" && key === "nationality") rows = rows.filter((row) => /belg/i.test(row.nationality));
        }
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      }
    }
    const result = await loadBelgianProspects({ from: (table) => new Query(table) }, now);
    expect(result.prospects.map((item) => item.player.id)).toEqual(["sélectionné", "belge"]);
    expect(result.matchesUnavailable).toBe(true);
    expect(result.matches).toEqual([]);
  });
});
