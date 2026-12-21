import { describe, expect, it } from "vitest";
import { playerStatsRetryAt } from "@/modules/football/matchDetailRequests";
import { applyFinalPlayerMatch, playerMatchToRefresh, changedFinalEventIds, changedFinalMatchIds, confirmedCleanSheets, finalMatchEventVersion, finalMatchStatVersion, finalMatchTeamIds, preferEventRanking, reconcileFinalCompetitionStats, reconcileFinalPlayerStats, usesEventRankings } from "@/lib/finalMatchSeasonStats";
const competition = { id: "league", external_id: "145", provider: "apifootball", competition_scope: "belgique", competition_type: "league" };
const player = { id: "p", source: "apifootball", external_id: "1", tracked: true, active: true, nationality: "Belgium", country: "France" };
const match = (id, extra = {}) => ({ id, competition_id: "league", season_id: "s", home_club_id: "home", away_club_id: "away", status: "finished", home_score: 1, away_score: 0, player_stats_synced_at: "final", lineups_synced_at: "final", ...extra });
const row = (id, extra = {}) => ({ match_id: id, player_id: "p", club_id: "home", competition_id: "league", source: "apifootball", player_external_id: "1", position: "G", minutes: 90, starter: true, goals: 1, assists: 1, yellow: 1, red: 0, rating: 7, goals_conceded: 0, ...extra });
const stat = (extra = {}) => ({ id: "season-row", player_id: "p", club_id: "home", competition_id: "league", season: "2026-2027", source: "apifootball", appearances: 1, lineups: 1, minutes: 45, goals: 1, assists: 1, yellow: 1, rating: 6, ...extra });
const reconcile = (stats, rows, matches, comp = competition, person = player) => reconcileFinalCompetitionStats({ stats, rows, matches, players: [person], competition: comp, season: "2026-2027" });
describe("actualisation à partir des feuilles finales", () => {
  it("rapproche les totaux sans les additionner, y compris les notes si toutes les apparitions sont connues", () => {
    const before = [stat()];
    const result = reconcile(before, [row("a"), row("b", { rating: 9 })], [match("a"), match("b")]);
    expect(result[0]).toMatchObject({ appearances: 2, lineups: 2, minutes: 180, goals: 2, assists: 2, yellow: 2, rating: 8, matchSheetFloor: true });
    expect(reconcile(result, [row("a"), row("b", { rating: 9 })], [match("a"), match("b")])).toBe(result);
  });
  it("conserve le bilan plus complet et les lignes verrouillées", () => {
    const full = [stat({ appearances: 8, minutes: 700, yellow: 4, goals: 6, assists: 6, lineups: 8, red: 1 })];
    expect(reconcile(full, [row("a")], [match("a")])).toBe(full);
    const locked = [stat({ locked: true })];
    expect(reconcile(locked, [row("a")], [match("a")])).toBe(locked);
  });
  it("ignore les feuilles live, incomplètes, alias, identités ambiguës et autres équipes", () => {
    const result = reconcile([], [row("a"), row("b"), row("c", { identity_superseded_by: "x" }), row("d"), row("d", { club_id: "away" }), row("e", { club_id: "wrong" }), row("f", { player_external_id: "wrong" }), row("g")], [match("a", { status: "live" }), match("b", { player_stats_synced_at: null }), match("c"), match("d"), match("e"), match("f"), match("g")]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ appearances: 1, minutes: 90 });
  });
  it("ne relève pas les buts et passes Pro League sans vérification indépendante", () => {
    const result = reconcile([stat({ goals: 0, assists: 0 })], [row("a"), row("b", { verified_goal_source: "official", verified_goals: 1, verified_assist_source: "official", verified_assists: 1 })], [match("a"), match("b")], { ...competition, external_id: "144" });
    expect(result[0]).toMatchObject({ appearances: 2, goals: 1, assists: 1 });
  });
  it("relève les buts et passes Pro League concordants avec le score et les identifiants des événements", () => {
    const matches = [match("a", { events_synced_at: "final" })];
    const events = [{ match_id: "a", source: "apifootball", type: "goal", club_id: "home", detail: "Normal Goal", provider_player_id: "1", provider_assist_id: "2" }];
    const options = { stats: [stat({ goals: 0, assists: 0 })], rows: [row("a")], matches, players: [player], competition: { ...competition, external_id: "144" }, season: "2026-2027", events };
    expect(reconcileFinalCompetitionStats(options)[0]).toMatchObject({ goals: 1, assists: 0 });
    expect(reconcileFinalCompetitionStats({ ...options, events: [...events, ...events] })[0]).toMatchObject({ goals: 0, assists: 0 });
  });
  it("reconnaît le joueur Belfoot des anciens événements et refuse les identifiants contradictoires", () => {
    const event = { match_id: "a", source: "apifootball", type: "goal", club_id: "home", detail: "Normal Goal", player_id: "p", provider_player_id: null };
    const options = { stats: [stat({ goals: 0 })], rows: [row("a")], matches: [match("a", { events_synced_at: "final" })], players: [player], competition: { ...competition, external_id: "144" }, season: "2026-2027" };
    expect(reconcileFinalCompetitionStats({ ...options, events: [event] })[0].goals).toBe(1);
    expect(reconcileFinalCompetitionStats({ ...options, events: [{ ...event, provider_player_id: "2" }] })[0].goals).toBe(0);
    expect(reconcileFinalCompetitionStats({ ...options, events: [{ ...event, provider_player_id: "1", player_id: "other" }] })[0].goals).toBe(0);
  });
  it("restreint l’étranger aux joueurs belges suivis, mais couvre aussi les coupes d’Europe", () => {
    expect(reconcile([], [row("a")], [match("a")], { ...competition, competition_scope: "etranger" }, { ...player, tracked: false })).toEqual([]);
    expect(reconcile([], [row("a")], [match("a")], { ...competition, competition_scope: "europe" }, { ...player, tracked: false })).toHaveLength(1);
    expect(reconcileFinalPlayerStats({ stats: [stat()], player, competitions: { league: competition }, seasons: [{ id: "s", label: "2026-2027" }], matches: [match("a"), match("b")], performances: [row("a"), row("b")] })[0]).toMatchObject({ appearances: 2 });
  });
  it("n'attribue pas un clean sheet à un remplaçant, une équipe ayant encaissé ou une feuille non finalisée", () => {
    expect(confirmedCleanSheets([row("a"), row("b", { minutes: 45 }), row("c"), row("d"), row("e")], [match("a"), match("b"), match("c", { away_score: 1 }), match("d", { player_stats_synced_at: null }), match("e", { ext: { status_short: "AET" } })], [player])).toEqual({ p: 1 });
  });
  it("ne relit que les nouveaux marqueurs de statistiques finales", () => {
    expect(changedFinalMatchIds([match("a"), match("b"), match("c", { status: "live" }), match("d", { player_stats_synced_at: null })], new Map([["a", finalMatchStatVersion(match("a"))]]))).toEqual(["b"]);
  });
});

it("retente une seule fois rapidement après le match puis revient à la temporisation existante", () => {
  const now = Date.parse("2026-12-20T20:00:00Z");
  const fixture = { kickoff: "2026-12-20T18:00:00Z" };
  expect(playerStatsRetryAt(fixture, now)).toBe("2026-12-20T21:00:00.000Z");
  expect(playerStatsRetryAt({ ...fixture, player_stats_retry_at: "2026-12-20T20:00:00Z" }, now)).toBe("2026-12-21T20:00:00.000Z");
  expect(playerStatsRetryAt({ kickoff: "2026-12-01T18:00:00Z" }, now)).toBe("2026-12-27T20:00:00.000Z");
});


it("actualise une fiche ouverte uniquement sur le marqueur final de son club et repart du bilan importé lors d’une correction", () => {
  const state = { player, currentClubId: "home", clubs: { home: {}, away: {} }, competitions: { league: competition }, seasonLabels: { s: "2026-2027" }, baseStats: [stat({ appearances: 0, minutes: 0, goals: 0, assists: 0 })], stats: [], matches: [match("a", { player_stats_synced_at: null })], rawPerformances: [], scoringEvents: [], performances: [] };
  expect(playerMatchToRefresh(state, { id: "a", home_score: 2 })).toBeNull();
  expect(playerMatchToRefresh(state, match("out", { home_club_id: "other" }))).toBeNull();
  const final = applyFinalPlayerMatch(state, match("a"), [row("a")], []);
  expect(final.stats[0]).toMatchObject({ appearances: 1, minutes: 90, goals: 1 });
  expect(final.performances).toHaveLength(1);
  expect(playerMatchToRefresh(final, match("a"))).toBeNull();
  const corrected = applyFinalPlayerMatch(final, match("a", { player_stats_synced_at: "corrected" }), [row("a", { goals: 0, minutes: 45 })], []);
  expect(corrected.stats[0]).toMatchObject({ appearances: 1, minutes: 45, goals: 0 });
  expect(corrected.performances).toHaveLength(1);
});

it("étend les feuilles fiables aux sélections et aux futures compétitions publiques, sans étendre les ligues étrangères masquées", () => {
  const unknown = { ...player, nationality: "France", tracked: false };
  const international = { ...competition, competition_scope: "international", competition_type: "hybrid", public_visible: true };
  expect(reconcile([], [row("a")], [match("a")], international, unknown)[0]).toMatchObject({ appearances: 1, minutes: 90 });
  expect(reconcile([], [row("a")], [match("a")], { ...competition, competition_scope: "etranger", public_visible: true }, unknown)).toHaveLength(1);
  expect(reconcile([], [row("a")], [match("a")], { ...competition, competition_scope: "nouveau", public_visible: true }, unknown)).toHaveLength(1);
  expect(reconcile([], [row("a")], [match("a")], { ...competition, competition_scope: "etranger", public_visible: false }, unknown)).toEqual([]);
  expect(reconcile([], [row("a")], [match("a", { player_stats_synced_at: null })], international)).toEqual([]);
  expect(reconcile([], [row("a")], [match("a", { ext: { status_short: "AWD" } })], international)).toEqual([]);
});

it("les événements finaux se rafraîchissent indépendamment des feuilles et une correction invalide l'ancienne version", () => {
  const cup = { ext: { coverage: { players: false, top_scorers: false, top_assists: false, fixtures: { events: true, statistics_players: false } } } };
  expect(usesEventRankings(cup)).toBe(true);
  expect(usesEventRankings({ ext: { coverage: { ...cup.ext.coverage, fixtures: { events: false } } } })).toBe(false);
  const old = match("event", { player_stats_synced_at: null, events_synced_at: "old" });
  const corrected = { ...old, events_synced_at: "new" };
  expect(changedFinalMatchIds([corrected], new Map())).toEqual([]);
  expect(changedFinalEventIds([corrected], new Map([[old.id, finalMatchEventVersion(old)]]))).toEqual(["event"]);
  expect(changedFinalEventIds([{ ...corrected, status: "cancelled" }], new Map([[old.id, finalMatchEventVersion(old)]]))).toEqual(["event"]);
  const completed = match("final");
  expect(changedFinalMatchIds([{ ...completed, status: "postponed", player_stats_synced_at: null }], new Map([[completed.id, finalMatchStatVersion(completed)]]))).toEqual(["final"]);
});

it("reçoit aussi le marqueur de la sélection et retire une feuille annulée sans toucher au bilan importé", () => {
  const international = { ...competition, competition_scope: "international", competition_type: "hybrid", public_visible: true };
  const national = { ...player, national_team_id: "home" };
  const state = { player: national, currentClubId: "club", nationalTeam: { id: "home" }, clubs: { home: {}, away: {}, club: {} }, competitions: { league: international }, seasonLabels: { s: "2026-2027" }, baseStats: [], stats: [], matches: [match("a", { player_stats_synced_at: null })], rawPerformances: [], scoringEvents: [], performances: [] };
  expect(finalMatchTeamIds(state)).toEqual(["club","home"]);
  const final = applyFinalPlayerMatch(state, match("a"), [row("a")], []);
  expect(final.stats[0]).toMatchObject({ appearances: 1, minutes: 90 });
  const cancelled = applyFinalPlayerMatch(final, match("a", { status: "cancelled", player_stats_synced_at: null }), [], []);
  expect(cancelled.stats).toEqual([]);
  expect(cancelled.performances).toEqual([]);
});

it("utilise les événements uniquement comme repli lorsque les statistiques agrégées sont disponibles", () => {
  const qualifiers = { ext: { coverage: { players: true, top_scorers: true, top_assists: true, fixtures: { events: true, statistics_players: false } } } };
  expect(usesEventRankings(qualifiers)).toBe(true);
  expect(preferEventRanking({ ext: { coverage: { ...qualifiers.ext.coverage, top_scorers: false } } }, true)).toBe(false);
  expect(preferEventRanking(qualifiers, true)).toBe(false);
  expect(preferEventRanking(qualifiers, false)).toBe(true);
  expect(preferEventRanking({ ext: { coverage: { ...qualifiers.ext.coverage, fixtures: { events: false } } } }, false)).toBe(false);
});
