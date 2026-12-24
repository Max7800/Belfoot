import { describe, expect, it } from "vitest";
import { latestDecisive, loadBelgianProspects, selectProspects, upcomingMatches } from "@/lib/belgianProspects";
import { ageGroup, bestEleven, highlights, inScope, inView } from "@/lib/prospectViews";
import { withFirstName } from "@/lib/officialNames";
import { sameClubFamily } from "@/lib/clubFamily";
import { linkYouthSelections, officialYouthRosters, oldestBirthYear, unlinkedYouth } from "@/lib/youthSelections";
import { computeSharedProspects, prospectsPayload } from "@/lib/sharedProspects";

const now = new Date("2026-12-07T10:00:00Z");
const clubs = { local: { id: "local", name: "Club belge" }, away: { id: "away", name: "Club étranger" } };
const player = (id, birth, club = "local") => ({ id, name: id, nationality: "Belgium", birth_date: birth, club_id: club });
const stat = (id, club, minutes) => ({ player_id: id, club_id: club, season: "2026-2027", appearances: 5, minutes });

describe("repérage de la relève", () => {
  it("inclut les 23 ans en Belgique et à l'étranger, mais jamais les 24 ans ou les dates inconnues", () => {
    const players = [player("23 ans", "2002-12-08"), player("jeune étranger", "2005-12-08", "away"), player("24 ans", "2002-12-07"), player("âge inconnu", null)];
    const rows = players.map((p) => stat(p.id, p.club_id, 800));
    expect(selectProspects(players, clubs, rows, [], now).map((item) => item.player.id)).toEqual(["23 ans", "jeune étranger"]);
  });
  it("accepte une sélection officielle active même sans minutes et ignore les clubs précédents", () => {
    const players = [player("sélectionné", "2007-01-01"), player("ancien club", "2007-01-01")];
    const rows = [stat("ancien club", "away", 900)];
    const callups = [{ player_id: "sélectionné", active: true, source: "rbfa", level: "u21" }, { player_id: "ancien club", active: false, source: "rbfa", level: "u21" }];
    const result = selectProspects(players, clubs, rows, callups, now);
    expect(result.map((item) => item.player.id)).toEqual(["sélectionné"]);
    expect(result[0].selection).toMatchObject({ level: "u21", current: true });
    expect(result[0].totals.minutes).toBe(0);
  });
  it("affiche un jeune dès sa première minute en club, jamais sans minute ni sélection", () => {
    const players = [player("0", "2007-01-01"), player("1", "2007-01-01")];
    expect(selectProspects(players, clubs, [stat("0", "local", 0), stat("1", "local", 1)], [], now).map((item) => item.player.id)).toEqual(["1"]);
  });
  it("inclut un jeune Belge déjà suivi avec peu de minutes sans lui inventer une sélection", () => {
    const players = [{ ...player("Nathan De Cat", "2008-07-19", "away"), tracked: true }, { ...player("suivi sans minutes", "2008-07-19", "away"), tracked: true }];
    const result = selectProspects(players, clubs, [stat("Nathan De Cat", "away", 78)], [], now);
    expect(result.map((item) => item.player.id)).toEqual(["Nathan De Cat"]);
    expect(result[0]).toMatchObject({ selection: null, totals: { minutes: 78 } });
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

describe("minutes en réserve", () => {
  const family = { ...clubs, genk: { id: "genk", name: "Genk" }, jong: { id: "jong", name: "Jong Genk" }, nxt: { id: "nxt", name: "Club NXT", parent_club_id: "brugge" }, brugge: { id: "brugge", name: "Club Bruges" }, cercle: { id: "cercle", name: "Cercle Bruges" } };
  it("compte les minutes de la réserve et dit où elles ont été jouées", () => {
    const rows = [{ ...stat("a", "genk", 30), goals: 1 }, { ...stat("a", "jong", 1170), goals: 2, assists: 1 }, stat("a", "away", 500)];
    const [item] = selectProspects([player("a", "2007-01-01", "genk")], family, rows, [], now);
    expect(item).toMatchObject({ club: { id: "genk" }, totals: { appearances: 10, minutes: 1200, goals: 3, assists: 1 }, otherTeam: { name: "Jong Genk", minutes: 1170 } });
  });
  it("n'affiche pas un nombre de matchs incompatible avec les minutes", () => {
    const [item] = selectProspects([player("a", "2007-01-01")], clubs, [{ ...stat("a", "local", 1044), appearances: 4 }], [], now);
    expect(item.totals).toMatchObject({ appearances: null, minutes: 1044 });
  });
  it("ne confond pas deux clubs de la même ville", () => {
    expect(sameClubFamily(family.nxt, family.brugge)).toBe(true);
    expect(sameClubFamily(family.cercle, family.brugge)).toBe(false);
    expect(sameClubFamily({ name: "Standard de Liège" }, { name: "Liège" })).toBe(false);
    for (const [official, ours] of [["K.A.A. Gent", "La Gantoise II"], ["R. Antwerp FC", "Antwerp"], ["RSC Anderlecht (BEL)", "RSCA Futures"], ["Sporting du Pays de Charleroi", "Sporting Charleroi"], ["KV Mechelen", "KV Malines"], ["R. Standard de Liège", "SL16 FC"], ["R. Union St-Gilloise", "Union Saint-Gilloise"], ["Oud-Heverlee Leuven", "OH Louvain"], ["FC Barcelona", "FC Barcelone"], ["PSV Eindhoven", "Jong PSV U21"]]) expect([official, sameClubFamily({ name: official }, { name: ours })]).toEqual([official, true]);
  });
});

describe("forme et catégories", () => {
  const sheet = (match, kickoff, extra = {}) => ({ player_id: "a", match_id: match, club_id: "away", minutes: 90, goals: 1, assists: 0, matches: { kickoff }, ...extra });
  it("compte les 30 derniers jours, sans match futur ni match de sélection", () => {
    const national = { ...clubs, belgique: { id: "belgique", name: "Belgique U21", team_type: "national", national_category: "u21" } };
    const sheets = [sheet("m1", "2026-12-05T19:00:00Z", { assists: 2 }), sheet("m2", "2026-11-10T19:00:00Z"), sheet("m3", "2026-11-01T19:00:00Z"), sheet("m4", "2026-12-20T19:00:00Z"), sheet("m5", "2026-11-20T19:00:00Z", { club_id: "belgique" })];
    const [item] = selectProspects([player("a", "2007-01-01", "away")], national, [stat("a", "away", 900)], [], now, [], {}, sheets);
    expect(item.form).toEqual({ appearances: 2, minutes: 180, goals: 2, assists: 2, team: "Club étranger", points: 420 });
    expect(item.lastMatch).toEqual({ kickoff: "2026-12-05T19:00:00Z", minutes: 90 });
  });
  it("signale un Belge vu en équipe A d'un autre pays et ne le met pas en avant", () => {
    const teams = { ...clubs, maroc: { id: "maroc", name: "Maroc", team_type: "national", national_category: "senior" }, belgique: { id: "belgique", name: "Belgique", team_type: "national", national_category: "senior" } };
    const players = [player("maroc", "2005-01-01"), player("diable", "2005-01-01")];
    const rows = [stat("maroc", "local", 900), stat("maroc", "maroc", 90), stat("diable", "local", 500), stat("diable", "belgique", 90)];
    const items = selectProspects(players, teams, rows, [], now);
    expect(items.map((item) => [item.player.id, item.otherCountry])).toEqual([["maroc", "Maroc"], ["diable", null]]);
    expect(highlights(items).minutes.map((item) => item.player.id)).toEqual(["diable"]);
  });
  it("suit d'abord la sélection fixée sur la fiche, et ne prend pas une équipe de jeunes pour un choix", () => {
    const team = (id, name, category) => ({ id, name, team_type: "national", national_category: category });
    const teams = { ...clubs, rdc: team("rdc", "RD Congo", "senior"), belgique: team("belgique", "Belgique", "senior"), maroc20: team("maroc20", "Maroc U20", "u20"), portugal21: team("portugal21", "Portugal U21", "u21") };
    const players = [{ ...player("choix", "2008-02-29"), national_team_id: "rdc" }, { ...player("diable", "2004-08-06"), national_team_id: "belgique" }, player("jeunes", "2005-01-01")];
    const rows = [...players.map((p) => stat(p.id, "local", 900)), stat("diable", "portugal21", 90), { ...stat("jeunes", "maroc20", 90), season: "2025" }];
    const items = Object.fromEntries(selectProspects(players, teams, rows, [], now).map((item) => [item.player.id, item]));
    expect(items.choix).toMatchObject({ otherCountry: "RD Congo", otherYouth: null });
    expect(items.diable).toMatchObject({ otherCountry: null, otherYouth: null });
    expect(items.jeunes).toMatchObject({ otherCountry: null, otherYouth: "Maroc U20" });
    expect(inView(items.choix, "colors")).toBe(true);
    expect(highlights(Object.values(items)).minutes.map((item) => item.player.id).sort()).toEqual(["diable", "jeunes"]);
  });
  it("range chaque joueur dans une seule tranche d'âge", () => {
    const groups = [{ age: 16 }, { age: 18 }, { age: 19 }, { age: 21 }, { age: 22 }, { age: 23 }, { age: null, maxAge: 17 }, { age: null, maxAge: null }].map(ageGroup);
    expect(groups).toEqual(["gems", "gems", "prospects", "prospects", "confirm", "confirm", "gems", null]);
    expect(inView({ age: 20, selection: { level: "senior", current: true } }, "devils")).toBe(true);
    expect(inView({ age: 20, selection: { level: "u21", current: true } }, "devils")).toBe(false);
    expect(["all", "abroad", "Ligue 1"].map((scope) => inScope({ abroad: null, competition: "Pro League" }, scope))).toEqual([true, false, false]);
    expect(["all", "abroad", "Ligue 1"].map((scope) => inScope({ abroad: true, competition: "Ligue 1" }, scope))).toEqual([true, true, true]);
  });
});

describe("listes officielles de jeunes", () => {
  const belgian = { genk: { id: "genk", name: "Genk" }, jong: { id: "jong", name: "Jong Genk" }, nxt: { id: "nxt", name: "Club NXT" }, away: clubs.away };
  const rosters = officialYouthRosters({
    football_rbfa_monitor: { u19: { players: [{ name: "Wout Fictif", club: "KRC Genk", sourceId: "1" }] }, u18: { players: [{ name: "Karim Exemple", club: "KRC Genk", sourceId: "2" }] }, u16: { players: [{ name: "Trop Jeune", club: "KRC Genk", sourceId: "3" }] }, women: { players: [{ name: "Une Joueuse", club: "KRC Genk", sourceId: "4" }] } },
    football_fifa_u17_2026_belgium: { players: [{ name: "Karim Exemple", club: "KRC Genk (BEL)", birthDate: "2009-05-05" }] },
  });
  const unknown = (id, name, club, extra = {}) => ({ id, name, club_id: club, nationality: null, birth_date: null, ...extra });
  it("relie une fiche sans date de naissance par le nom et le club, et reprend la date officielle", () => {
    const players = [unknown("fictif", "W. Fictif", "jong"), unknown("exemple", "K. Exemple", "genk"), unknown("homonyme", "W. Fictif", "away")];
    const result = selectProspects(players, belgian, [], [], now, [], {}, [], rosters);
    expect(result.map((item) => [item.player.id, item.age, item.maxAge, item.selection.level, item.selection.worldCup])).toEqual([["exemple", 17, null, "u18", true], ["fictif", null, 18, "u19", false]]);
  });
  it("ne tranche pas entre deux fiches, ni avec un joueur trop âgé ou étranger", () => {
    const link = (players, callups = []) => [...linkYouthSelections({ rosters: rosters.slice(0, 1), players, callups, clubs: belgian, now }).keys()];
    expect(link([unknown("a", "W. Fictif", "jong"), unknown("b", "W. Fictif", "genk")])).toEqual([]);
    expect(link([unknown("a", "W. Fictif", "jong"), unknown("b", "W. Fictif", "genk")], [{ player_id: "b", source: "apifootball", level: "u19" }])).toEqual(["b"]);
    expect(link([unknown("a", "W. Fictif", "jong", { birth_date: "2006-03-01" })])).toEqual([]);
    expect(link([unknown("a", "W. Fictif", "jong", { nationality: "Netherlands" })])).toEqual([]);
    expect(link([unknown("a", "Wim Fictif", "jong")])).toEqual([]);
    expect(oldestBirthYear("u19", now)).toBe(2008);
    expect(oldestBirthYear("u21", now)).toBe(2004);
    expect(oldestBirthYear("u21", new Date("2027-10-01"))).toBe(2006);
  });
  it("distingue la liste officielle du moment d'un ancien effectif du fournisseur", () => {
    const players = [player("u21", "2004-01-02"), player("groupe", "2006-01-02")];
    const callups = [{ player_id: "u21", active: true, source: "rbfa", level: "u21" }, { player_id: "groupe", active: true, source: "apifootball", level: "u19" }];
    expect(selectProspects(players, clubs, [], callups, now).map((item) => [item.player.id, item.age, item.selection.current])).toEqual([["groupe", 20, false], ["u21", 22, true]]);
  });
  it("utilise le club de la fédération pour une fiche sans club", () => {
    const callups = [{ player_id: "exemple", active: true, source: "apifootball", level: "u17" }];
    const [item] = selectProspects([unknown("exemple", "K. Exemple", null)], belgian, [], callups, now, [], {}, [], rosters);
    expect(item).toMatchObject({ club: { id: "genk" }, selection: { level: "u18", current: true } });
  });
  it("n'affiche qu'une fois un joueur enregistré deux fois", () => {
    const players = [{ ...player("a", "2009-02-02", "genk"), name: "M. Double" }, { ...player("b", "2009-02-02", "jong"), name: "M. Double" }];
    expect(selectProspects(players, belgian, [stat("a", "genk", 180), stat("b", "jong", 90)], [], now).map((item) => item.player.id)).toEqual(["a"]);
  });
});

describe("résultat partagé de la page Espoirs", () => {
  it("n'envoie que les champs affichés", () => {
    const prospects = [{
      player: { ...player("a", "2009-01-01"), photo_url: "a.png", position: "Defender", external_id: "caché" }, age: 17, birthDate: "2009-01-01", club: { ...clubs.away, ext: { caché: 1 } }, clubNeedsConfirmation: false, competition: "Ligue 1",
      totals: { appearances: 3, minutes: 90, goals: 1, assists: 0 }, otherTeam: { id: "r", name: "Réserve", minutes: 40 }, maxAge: null, abroad: true, otherCountry: null, otherYouth: null, form: { appearances: 1, minutes: 30, goals: 0, assists: 1 }, lastMatch: { matchId: "m0", kickoff: "2026-12-05T19:00:00Z", minutes: 30 },
      selection: { level: "u18", current: true, worldCup: true, birthDate: "2009-01-01", clubName: "caché" },
    }];
    const matches = [{ id: "m", home_club_id: "local", away_club_id: "away", kickoff: "2026-12-26T19:00:00Z", ext: { caché: 1 } }];
    const payload = prospectsPayload({ prospects, clubs, matches, teams: [{ id: "t", level: "u18", name: "Belgique U18" }], unlisted: [{ name: "Jeune Exemple", club: "Club belge", level: "u17", birthDate: "2009-01-01" }] }, now);
    expect(payload).toEqual({
      generatedAt: now.toISOString(), freshSeconds: 93600,
      prospects: [{
        player: { id: "a", name: "a", photo_url: "a.png", position: "Defender" }, age: 17, maxAge: null, abroad: true, otherCountry: null, otherYouth: null, form: { appearances: 1, minutes: 30, goals: 0, assists: 1 }, place: null, club: { id: "away", name: "Club étranger", logo_url: null }, clubNeedsConfirmation: false, competition: "Ligue 1",
        totals: { appearances: 3, minutes: 90, goals: 1, assists: 0 }, benched: 0, youth: null, otherTeam: { name: "Réserve", minutes: 40 }, lastMatch: { kickoff: "2026-12-05T19:00:00Z", minutes: 30 }, selection: { level: "u18", current: true, worldCup: true },
      }],
      teams: [{ id: "t", level: "u18" }],
      latest: [],
      unlisted: [{ name: "Jeune Exemple", club: "Club belge", level: "u17" }],
      matches: [{ id: "m", home_club_id: "local", away_club_id: "away", kickoff: "2026-12-26T19:00:00Z" }],
      clubs: { local: { id: "local", name: "Club belge", logo_url: null }, away: { id: "away", name: "Club étranger", logo_url: null } },
    });
    // Jamais la date de naissance complète d'un mineur dans la réponse publique.
    expect(JSON.stringify(payload)).not.toContain("2009-01-01");
  });
  it("sans base configurée : une erreur, jamais une page vide gardée en mémoire", async () => {
    await expect(computeSharedProspects(null)).rejects.toThrow("non configurée");
  });
});

describe("chargement de la relève", () => {
  it("retrouve un jeune d'une liste officielle dont la fiche a une date mais pas de nationalité", async () => {
    // 22/12/2026 : trois U18 avaient disparu dès que leur date de naissance a été enregistrée.
    const nxt = { id: "nxt", name: "Club NXT" };
    const monitor = { u18: { players: [{ name: "Matteo Exemple", club: "Club Brugge KV", sourceId: "1" }] } };
    const people = [{ ...player("exemple", "2010-02-05", "nxt"), name: "M. Exemple", nationality: null }, { ...player("autre", "2010-02-05", "nxt"), name: "Z. Autre", nationality: null }];
    const query = (table) => {
      const state = { rows: { players: people, clubs: [nxt] }[table] || [] };
      const self = new Proxy({}, { get: (_, method) => {
        if (method === "then") return (resolve) => resolve({ data: state.rows, error: null });
        if (method === "maybeSingle") return async () => ({ data: { football_rbfa_monitor: monitor }, error: null });
        return (key, value) => {
          if (method === "ilike") state.rows = state.rows.filter((row) => /belg/i.test(row[key] || ""));
          if (method === "in") state.rows = state.rows.filter((row) => value.includes(row[key]));
          if (method === "is") state.rows = state.rows.filter((row) => (row[key] ?? null) === value);
          return self;
        };
      } });
      return self;
    };
    const result = await loadBelgianProspects({ from: query }, now);
    expect(result.prospects.map((item) => [item.player.id, item.selection.level])).toEqual([["exemple", "u18"]]);
  });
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
      not() { return this; } is() { return this; } maybeSingle() { return Promise.resolve({ data: null, error: null }); } gte() { return this; } gt() { return this; } lte() { return this; } order() { return this; } range() { return this; } or() { return this; } limit() { return this; }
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
    expect(result.prospects.map((item) => item.player.id)).toEqual(["belge", "sélectionné"]);
    expect(result.matchesUnavailable).toBe(true);
    expect(result.matches).toEqual([]);
  });
});

describe("onze de la relève et joueurs sans fiche", () => {
  const item = (id, slot, minutes, extra = {}) => ({ player: { id }, competition: "Pro League", totals: { minutes }, form: { minutes, goals: 0, assists: 0, points: minutes }, place: { slot, role: slot, flank: 0.5 }, ...extra });
  const base = ["GK", "LB", "CB", "CB", "RB", "CM", "CM", "AM", "LW", "RW", "ST"].map((slot, index) => item(`${slot}${index}`, slot, 100));
  it("place chacun à son poste et ne retient jamais un joueur d'une autre sélection", () => {
    const eleven = bestEleven([...base, item("buteur", "ST", 80, { form: { minutes: 80, goals: 1, assists: 0, points: 140 } }), item("d2e", "CM", 130, { competition: "Challenger Pro League" }), item("gauche", "CB", 300, { place: { slot: "CB", flank: 0.33 } }), item("droit", "CB", 400, { place: { slot: "CB", flank: 0.67 } }),
      item("ailleurs", "LW", 900, { otherCountry: "Maroc" }), item("jeune", "RW", 900, { otherYouth: "Portugal U21" }), item("sans poste", "ST", 900, { place: null })]);
    expect(eleven.map((line) => line.map((entry) => `${entry.slot} ${entry.item.player.id}`))).toEqual([["GK GK0"], ["LB LB1", "CB gauche", "CB droit", "RB RB4"], ["CM CM5", "CM CM6", "CM AM7"], ["LW LW8", "ST buteur", "RW RW9"]]);
  });
  it("laisse une place vide plutôt que d'aligner un joueur à un autre poste", () => {
    expect(bestEleven(base.slice(1))[0]).toEqual([{ slot: "GK", item: null }]);
    expect(bestEleven(base.slice(4))).toBeNull();
  });
  it("sur la saison, ne compte que les minutes avec l'équipe affichée", () => {
    const eleven = bestEleven([...base, item("réserve", "ST", 1200, { otherTeam: { minutes: 1150 } }), item("titulaire", "ST", 800, { form: null })], "season");
    expect(eleven[3][1].item.player.id).toBe("titulaire");
  });
  it("liste une seule fois un jeune sans fiche, à son niveau le plus élevé, sans date de naissance", () => {
    const rosters = [{ name: "Jeune Inconnu", club: "Club X", level: "u17", birthDate: "2010-01-01" }, { name: "Jeune Inconnu", club: "Club X", level: "u18" }, { name: "Grand Diable", club: "Club X", level: "senior" }];
    expect(unlinkedYouth({ rosters, now })).toEqual([{ name: "Jeune Inconnu", club: "Club X", level: "u18" }]);
  });
});

describe("affichage", () => {
  it("liste les derniers buts et passes, matchs terminés seulement, du plus récent au plus ancien", () => {
    const row = (matchId, kickoff, goals, assists) => ({ matchId, kickoff, goals, assists });
    const people = [{ player: { id: "a" }, latest: [row("m1", "2026-12-05", 1, 0), row("direct", "2026-12-07", 2, 0)] }, { player: { id: "b" }, latest: [row("m2", "2026-12-06", 0, 1)] }];
    const match = (id, status) => ({ id, status, home_club_id: "local", away_club_id: "away", home_score: 2, away_score: 1 });
    expect(latestDecisive(people, [match("m1", "finished"), match("m2", "finished"), match("direct", "live")], clubs).map((item) => [item.playerId, item.home, item.score, item.away])).toEqual([["b", "Club belge", "2-1", "Club étranger"], ["a", "Club belge", "2-1", "Club étranger"]]);
  });
  it("complète le prénom sans jamais changer de personne", () => {
    expect(withFirstName("K. Exemple", ["K. Exemple", "Kevin Exemple", "Kevin Exemple"])).toBe("Kevin Exemple");
    expect(withFirstName("M. Exemple-Fictif", ["Mathias Exemple"])).toBe("Mathias Exemple-Fictif");
    // Autre prénom, autre nom, ou deux prénoms possibles : l'initiale reste.
    expect([["Benoit Exemple"], ["Kevin Autre"], ["Kevin Exemple", "Karim Exemple"], []].map((names) => withFirstName("K. Exemple", names))).toEqual(Array(4).fill("K. Exemple"));
    expect(withFirstName("Kevin Exemple", ["Karim Exemple"])).toBe("Kevin Exemple");
  });
  it("affiche un Belge du groupe qui n'a pas encore joué, pas celui qui n'est que dans l'effectif", () => {
    const row = (id, club) => ({ player_id: id, club_id: club, minutes: 0, matches: { kickoff: "2026-12-01T19:00:00Z", status: "finished" } });
    const people = [player("banc", "2006-11-26", "away"), player("effectif", "2006-11-26", "away"), player("ailleurs", "2006-11-26", "away")];
    const items = selectProspects(people, clubs, [], [], now, [], {}, [], [], [row("banc", "away"), row("banc", "away"), row("ailleurs", "local")]);
    expect(items.map((item) => [item.player.id, item.benched, item.totals.minutes])).toEqual([["banc", 2, 0]]);
  });
  it("garde des matchs pour chaque championnat, même s'ils viennent après les autres", () => {
    const item = (club, competition) => ({ club: { id: club }, competition });
    const match = (id, home) => ({ id, home_club_id: home, away_club_id: "x" });
    const kept = upcomingMatches([match(1, "a"), match(2, "a"), match(3, "a"), match(4, "b"), match(5, "sans espoir")], [item("a", "Pro League"), item("b", "Challenger Pro League")], 2);
    expect(kept.map((row) => row.id)).toEqual([1, 2, 4]);
  });
  it("prend le championnat des dernières feuilles si rien d'autre ne le donne, jamais une coupe", () => {
    const competitions = { serie: { id: "serie", name: "Serie A (Italie)", type: "league", competition_type: "league", ext: { country: "Italy" } } };
    const sheets = ["m1", "m2"].map((id, index) => ({ id, player_id: "a", match_id: id, club_id: "away", minutes: 90, goals: 0, assists: 0, matches: { kickoff: `2026-12-0${index + 1}T19:00:00Z`, competition_id: "serie" } }));
    const read = (rows) => selectProspects([player("a", "2007-01-01", "away")], clubs, [stat("a", "away", 900)], [], now, [], competitions, rows)[0].competition;
    expect([read(sheets), read(sheets.slice(1))]).toEqual(["Serie A (Italie)", null]);
  });
});
