import { finishedPlayerPerformances, isTrackedBelgianAbroad, reconcileAbroadSeasonStats } from "./abroadSeasonReconciliation";

const additive = ["appearances", "lineups", "minutes", "goals", "assists", "yellow", "red"];
const int = (value) => Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
const identity = (row) => `${row.player_id}|${row.match_id}`;
const groupKey = (row) => `${row.player_id}|${row.club_id}`;
const yearOf = (value) => Number((String(value || "").match(/\d{4}/) || [0])[0]);

export function supportsFinalMatchCompetition(comp) {
  return comp?.provider === "apifootball" && ["league", "cup", "hybrid"].includes(comp.competition_type)
    && !/friendl|amical/i.test(comp.name || "")
    && (comp.public_visible === true || ["belgique", "europe", "international", "etranger"].includes(comp.competition_scope));
}

export function supportsFinalMatchStats(comp, player) {
  return supportsFinalMatchCompetition(comp) && (comp.public_visible === true
    || ["belgique", "europe", "international"].includes(comp.competition_scope)
    || (comp.competition_scope === "etranger" && isTrackedBelgianAbroad(player)));
}

// Les classements événementiels sont indicatifs ; jamais de minutes ou de
// titularisations déduites lorsque le fournisseur ne livre pas ces feuilles.
export function usesEventRankings(comp) {
  const coverage = comp?.ext?.coverage;
  return coverage?.fixtures?.events !== false && (
    (coverage?.players === false && coverage?.top_scorers === false && coverage?.top_assists === false)
    || (coverage?.fixtures?.events === true && coverage?.fixtures?.statistics_players === false)
  );
}

export function preferEventRanking(comp, metric, hasPositiveSeasonTotal) {
  if (!usesEventRankings(comp)) return false;
  const coverage = comp.ext.coverage;
  const field = metric === "scorers" ? "top_scorers" : "top_assists";
  return coverage[field] === false || !hasPositiveSeasonTotal;
}

export const hasFinalPlayerStats = (match) => match?.status === "finished" && Boolean(match.player_stats_synced_at)
  && !["WO", "AWD"].includes(match.ext?.status_short) && (!match.source || match.source === "apifootball") && match.external_id !== null;
export const hasFinalMatchEvents = (match) => match?.status === "finished" && Boolean(match.events_synced_at)
  && !["WO", "AWD"].includes(match.ext?.status_short);

// Les feuilles avant match/en cours, les lignes sans min et les alias ne sont
// jamais assimilés à une performance finale. Une identité ambiguë est écartée.
export function finalizedPlayerRows(rows = [], matches = [], players = []) {
  const fixtures = new Map(matches.filter(hasFinalPlayerStats).map((match) => [match.id, match]));
  const people = new Map(players.map((player) => [player.id, player]));
  const byFixture = new Map();
  const ambiguous = new Set();
  for (const row of rows) {
    const fixture = fixtures.get(row.match_id);
    const player = people.get(row.player_id);
    if (!fixture || !player || row.identity_superseded_by || row.source !== "apifootball" || player.source !== "apifootball"
      || !row.player_external_id || row.player_external_id !== player.external_id || !row.club_id
      || ![fixture.home_club_id, fixture.away_club_id].includes(row.club_id) || row.competition_id !== fixture.competition_id) continue;
    const key = identity(row);
    if (byFixture.has(key)) { ambiguous.add(key); continue; }
    byFixture.set(key, row);
  }
  return [...byFixture].filter(([key, row]) => !ambiguous.has(key) && int(row.minutes) > 0).map(([, row]) => row);
}

// Bornes minimales, groupées par club (transferts). On ne somme jamais un bilan
// de saison avec ses feuilles déjà incluses. En Pro League les corrections
// indépendantes priment : les buts/passes non corroborés ne relèvent pas le bilan.
function confirmedScoringEvents(matches, events) {
  const groups = new Map();
  for (const event of events) {
    if (event.source !== "apifootball" || event.type !== "goal" || !["normal goal", "penalty", "own goal"].includes(String(event.detail).toLowerCase())) continue;
    if (!groups.has(event.match_id)) groups.set(event.match_id, []);
    groups.get(event.match_id).push(event);
  }
  return new Map(matches.filter((match) => match.events_synced_at && match.home_score != null && match.away_score != null).flatMap((match) => {
    const rows = groups.get(match.id) || [];
    return rows.filter((event) => event.club_id === match.home_club_id).length === match.home_score && rows.filter((event) => event.club_id === match.away_club_id).length === match.away_score && rows.length === match.home_score + match.away_score ? [[match.id, rows]] : [];
  }));
}

export function reconcileFinalCompetitionStats({ stats = [], rows = [], matches = [], players = [], competition, season, events = [] }) {
  if (!competition || !season) return stats;
  const people = new Map(players.map((player) => [player.id, player]));
  const fixtures = new Map(matches.map((match) => [match.id, match]));
  const groups = new Map();
  const proLeague = String(competition.external_id) === "144";
  const scoring = proLeague ? confirmedScoringEvents(matches, events) : new Map();
  for (const row of finalizedPlayerRows(rows, matches, players)) {
    if (!supportsFinalMatchStats(competition, people.get(row.player_id))) continue;
    const fixture = fixtures.get(row.match_id);
    if (fixture.competition_id !== competition.id) continue;
    const group = groups.get(groupKey(row)) || { player_id: row.player_id, club_id: row.club_id, competition_id: competition.id, season, appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, rated: 0, ratingTotal: 0 };
    group.appearances++;
    if (fixture.lineups_synced_at && row.starter === true) group.lineups++;
    group.minutes += int(row.minutes);
    const goals = int(row.goals), assists = int(row.assists);
    const eventsForClub = (scoring.get(row.match_id) || []).filter((event) => event.club_id === row.club_id);
    const matchingGoals = eventsForClub.filter((event) => String(event.detail).toLowerCase() !== "own goal" && (
      (!event.provider_player_id && event.player_id === row.player_id)
      || (event.provider_player_id === row.player_external_id && (!event.player_id || event.player_id === row.player_id))
    )).length;
    const matchingAssists = eventsForClub.filter((event) => String(event.detail).toLowerCase() === "normal goal" && event.provider_assist_id === row.player_external_id).length;
    group.goals += !proLeague ? goals : row.verified_goal_source ? Math.min(goals, int(row.verified_goals)) : matchingGoals === goals ? goals : 0;
    group.assists += !proLeague ? assists : row.verified_assist_source ? Math.min(assists, int(row.verified_assists)) : matchingAssists === assists ? assists : 0;
    group.yellow += int(row.yellow);
    group.red += int(row.red);
    const rating = Number(row.rating);
    if (Number.isFinite(rating) && rating > 0 && rating <= 10) { group.rated++; group.ratingTotal += rating; }
    groups.set(groupKey(row), group);
  }
  const byPlayer = new Map();
  for (const row of stats) {
    if (!byPlayer.has(row.player_id)) byPlayer.set(row.player_id, []);
    byPlayer.get(row.player_id).push(row);
  }
  const replace = new Map(), added = [];
  for (const group of groups.values()) {
    const existing = byPlayer.get(group.player_id) || [];
    const exact = existing.filter((row) => row.club_id === group.club_id);
    if (existing.some((row) => !row.club_id) || exact.length > 1 || exact.some((row) => row.duplicateOf || row.locked || (row.source && !["apifootball", "match-sheets", "league-scan"].includes(row.source)))) continue;
    if (!exact.length && existing.length) continue; // attribution d'un agrégat transféré incertaine
    const original = exact[0];
    const minimum = Object.fromEntries(additive.map((key) => [key, Math.max(int(original?.[key]), group[key])]));
    const completeRating = group.rated === group.appearances && group.appearances >= int(original?.appearances) && group.minutes >= int(original?.minutes);
    const rating = completeRating ? group.ratingTotal / group.rated : original?.rating ?? null;
    if (original) {
      const updateRating = completeRating && (original.rating == null || group.appearances > int(original.appearances));
      if (additive.some((key) => minimum[key] > int(original[key])) || updateRating) replace.set(original, { ...original, ...minimum, rating: updateRating ? rating : original.rating, matchSheetFloor: true });
    } else {
      added.push({ id: `final-sheet:${competition.id}:${season}:${group.player_id}:${group.club_id}`, player_id: group.player_id, club_id: group.club_id, competition_id: competition.id, season, ...minimum, rating, source: "match-sheets", matchSheetFloor: true });
    }
  }
  return replace.size || added.length ? [...stats.map((row) => replace.get(row) || row), ...added] : stats;
}

export function confirmedCleanSheets(rows, matches, players) {
  const fixtures = new Map(matches.map((fixture) => [fixture.id, fixture]));
  const counts = {};
  for (const row of finalizedPlayerRows(rows, matches, players)) {
    const match = fixtures.get(row.match_id);
    if (!row.starter || !match.lineups_synced_at || !/^(g|gk|goalkeeper|gardien)$/i.test(row.position || "") || row.goals_conceded !== 0) continue;
    const opponentScore = row.club_id === match.home_club_id ? match.away_score : match.home_score;
    const fullMinutes = ["AET", "PEN"].includes(match.ext?.status_short) ? 120 : 90;
    if (opponentScore !== 0 || int(row.minutes) < fullMinutes) continue;
    counts[row.player_id] = (counts[row.player_id] || 0) + 1;
  }
  return counts;
}

// Realtime : seul le nouveau marqueur final déclenche la lecture de sa feuille.
export function finalMatchStatVersion(match) {
  return [match.status, match.competition_id, match.season_id, match.home_club_id, match.away_club_id,
    match.home_score, match.away_score, match.ext?.status_short, match.player_stats_synced_at,
    match.lineups_synced_at, match.events_synced_at].join("|");
}
export function finalMatchEventVersion(match) {
  return [match.status, match.home_club_id, match.away_club_id, match.home_score, match.away_score,
    match.ext?.status_short, match.events_synced_at].join("|");
}
export function changedFinalMatchIds(matches, known) {
  return matches.filter((match) => (hasFinalPlayerStats(match) || known.has(match.id))
    && known.get(match.id) !== finalMatchStatVersion(match)).map((match) => match.id);
}
export function changedFinalEventIds(matches, known) {
  return matches.filter((match) => (hasFinalMatchEvents(match) || known.has(match.id))
    && known.get(match.id) !== finalMatchEventVersion(match)).map((match) => match.id);
}

export function finalMatchTeamIds(state) {
  return [...new Set([state.currentClubId, state.player?.national_team_id, state.nationalTeam?.id].filter(Boolean))];
}

// Une fiche peut agréger plusieurs compétitions : campagne la plus récente,
// pas de mélange entre les saisons et pas de modifications des lignes verrouillées.
export function reconcileFinalPlayerStats({ stats = [], player, competitions = {}, seasons = [], matches = [], performances = [], events = [] } = {}) {
  const labels = new Map(seasons.map((row) => [row.id, row.label]));
  const latest = Math.max(0, ...stats.map((row) => yearOf(row.season)), ...matches.filter((row) => row.status === "finished").map((row) => yearOf(labels.get(row.season_id))));
  if (!latest) return stats;
  let result = stats;
  for (const comp of Object.values(competitions)) {
    if (!supportsFinalMatchStats(comp, player)) continue;
    // Les lignes orphelines de cette année empêchent de déduire une autre ligne.
    if (stats.some((row) => !row.competition_id && yearOf(row.season) === latest)) continue;
    const fixtures = matches.filter((row) => row.competition_id === comp.id && yearOf(labels.get(row.season_id)) === latest);
    const ids = [...new Set(fixtures.map((row) => row.season_id))];
    if (ids.length !== 1) continue;
    const existing = result.filter((row) => row.competition_id === comp.id && yearOf(row.season) === latest);
    const updated = reconcileFinalCompetitionStats({ stats: existing, rows: performances, matches: fixtures, players: [player], competition: comp, season: labels.get(ids[0]), events });
    if (updated !== existing) result = [...result.filter((row) => !existing.includes(row)), ...updated];
  }
  return result;
}

// Une fiche ouverte reçoit uniquement la version finale d’un match de son club.
// Ne pas relire son parcours, et conserver le bilan importé comme base : une
// correction de feuille ne doit pas garder en mémoire une ancienne borne erronée.
export function playerMatchToRefresh(state, update) {
  if (!state.player || !state.seasonLabels || !update?.id || !state.rawPerformances) return null;
  const known = state.matches.find((match) => match.id === update.id);
  const match = { ...known, ...Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined)) };
  if (!state.seasonLabels[match.season_id] || !supportsFinalMatchStats(state.competitions[match.competition_id], state.player)
    || !finalMatchTeamIds(state).some((teamId) => [match.home_club_id, match.away_club_id, known?.home_club_id, known?.away_club_id].includes(teamId))
    || !state.clubs[match.home_club_id] || !state.clubs[match.away_club_id]
    || (!hasFinalPlayerStats(match) && !hasFinalPlayerStats(known))
    || (known && finalMatchStatVersion(known) === finalMatchStatVersion(match))) return null;
  return match;
}

export function applyFinalPlayerMatch(state, match, rows, goalEvents) {
  const changed = playerMatchToRefresh(state, match);
  if (!changed) return state;
  const matches = [...state.matches.filter((row) => row.id !== changed.id), changed];
  const rawPerformances = [...state.rawPerformances.filter((row) => row.match_id !== changed.id), ...rows.filter((row) => hasFinalPlayerStats(changed) && row.match_id === changed.id && row.player_id === state.player.id)];
  const scoringEvents = [...state.scoringEvents.filter((row) => row.match_id !== changed.id), ...goalEvents.filter((row) => hasFinalMatchEvents(changed) && row.match_id === changed.id)];
  const performances = finishedPlayerPerformances(rawPerformances, matches, state.player.id);
  const seasons = Object.entries(state.seasonLabels).map(([id, label]) => ({ id, label }));
  const options = { player: state.player, competitions: state.competitions, seasons, matches, performances: rawPerformances, events: scoringEvents };
  const finalStats = state.seasonLocksUnavailable ? state.baseStats : reconcileFinalPlayerStats({ ...options, stats: state.baseStats });
  const stats = state.seasonLocksUnavailable ? finalStats : reconcileAbroadSeasonStats({ ...options, stats: finalStats, performances });
  return { ...state, matches, stats, rawPerformances, scoringEvents, performances };
}
