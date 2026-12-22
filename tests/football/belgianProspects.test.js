import { describe, expect, it } from "vitest";
import { loadBelgianProspects, selectProspects } from "@/lib/belgianProspects";
import { computeSharedProspects, prospectsPayload } from "@/lib/sharedProspects";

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
  it("repère un jeune joueur dont le championnat porte le total au-dessus du seuil", () => {
    const prospect = { ...player("espoir", "2007-01-01", "away"), league_stats: { club_id: "away", league_id: 88, season: "2026-2027", appearances: 8, minutes: 434 } };
    const rows = [{ ...stat(prospect.id, "away", 52), appearances: 2, competition_id: "champions" }];
    const competitions = { champions: { competition_scope: "europe", external_id: "2" } };
    expect(selectProspects([prospect], clubs, rows, [], now, [], competitions)).toMatchObject([{ totals: { minutes: 486 } }]);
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

describe("jeune prêté ou transféré récemment", () => {
  it("affiche le club de son dernier match, sans demander de confirmation", () => {
    const players = [player("prêté", "2007-01-01")];
    const sheets = [{ player_id: "prêté", match_id: "m1", club_id: "away", minutes: 90, matches: { kickoff: "2026-12-05T19:00:00Z" } }, { player_id: "prêté", match_id: "m0", club_id: "local", minutes: 90, matches: { kickoff: "2026-11-20T19:00:00Z" } }];
    const [item] = selectProspects(players, clubs, [stat("prêté", "away", 600)], [], now, [], {}, sheets);
    expect(item).toMatchObject({ club: { id: "away" }, clubNeedsConfirmation: false, totals: { minutes: 600 } });
  });
});

describe("résultat partagé de la page Espoirs", () => {
  it("n'envoie que les champs affichés", () => {
    const prospects = [{ player: { ...player("a", "2007-01-01"), photo_url: "a.png", position: "Defender", external_id: "caché" }, age: 19, club: { ...clubs.away, ext: { caché: 1 } }, clubNeedsConfirmation: false, competition: "Ligue 1", totals: { minutes: 90, goals: 1 }, official: true, followedWithMinutes: true }];
    const matches = [{ id: "m", home_club_id: "local", away_club_id: "away", kickoff: "2026-12-26T19:00:00Z", ext: { caché: 1 } }];
    const payload = prospectsPayload({ prospects, clubs, matches }, now);
    expect(payload).toEqual({
      generatedAt: now.toISOString(),
      prospects: [{ player: { id: "a", name: "a", photo_url: "a.png", position: "Defender" }, age: 19, club: { id: "away", name: "Club étranger" }, clubNeedsConfirmation: false, competition: "Ligue 1", totals: { minutes: 90 }, official: true }],
      matches: [{ id: "m", home_club_id: "local", away_club_id: "away", kickoff: "2026-12-26T19:00:00Z" }],
      clubs: { local: { id: "local", name: "Club belge" }, away: { id: "away", name: "Club étranger" } },
    });
  });
  it("sans base configurée : une erreur, jamais une page vide gardée en mémoire", async () => {
    await expect(computeSharedProspects(null)).rejects.toThrow("non configurée");
  });
});

describe("chargement de la relève", () => {
  it("conserve les profils si les matchs sont indisponibles et complète la liste officielle", async () => {
    const data = {
      players: [player("belge", "2007-01-01"), { ...player("sélectionné", "2007-01-01"), nationality: "France" }],
      public_reconciled_player_season_stats: [stat("belge", "local", 600)],
      player_team_seasons: [],
      national_team_callups: [{ id: "conv-1", player_id: "sélectionné", national_team_id: "u21", active: true, source: "rbfa" }],
      competitions: [],
    };
    class Query {
      constructor(table) { this.table = table; this.filters = []; }
      select() { return this; } eq(key, value) { this.filters.push(["eq", key, value]); return this; }
      in(key, value) { this.filters.push(["in", key, value]); return this; }
      ilike(key, value) { this.filters.push(["ilike", key, value]); return this; }
      gte() { return this; } gt() { return this; } lte() { return this; } order() { return this; } range() { return this; } or() { return this; } limit() { return this; }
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
