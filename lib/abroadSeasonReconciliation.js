// Les bilans de saison et les feuilles détaillées ne sont pas actualisés au
// même rythme. Une feuille de match n'est pas ajoutée au bilan (double compte) :
// les feuilles effectivement importées constituent seulement un minimum connu.
const yearOf = (value) => Number((String(value ?? "").match(/\d{4}/) || [0])[0]);
const number = (value) => value != null && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
const keys = ["appearances", "lineups", "minutes", "goals", "assists", "yellow", "red"];
const keyOf = (competitionId, year) => JSON.stringify([competitionId, year]);
const clubKey = (competitionId, year, clubId) => JSON.stringify([competitionId, year, clubId]);

export function isTrackedBelgianAbroad(player) {
  return player?.tracked === true && player.active !== false
    && /(^|[,;/|]\s*)(Belgium|Belgique)(\s*[,;/|]|$)/i.test(String(player.nationality || "").trim())
    && Boolean(player.country) && !/^(Belgium|Belgique)$/i.test(player.country);
}

// Les compositions d'avant-match et les alias supersédés ne sont pas des
// performances terminées. Une rencontre ne compte qu'une fois ; une identité
// associée aux deux équipes d'une même rencontre est ambiguë, donc ignorée.
export function finishedPlayerPerformances(performances = [], matches = [], playerId) {
  const matchById = new Map(matches.map((match) => [match.id, match]));
  const byMatch = new Map(), ambiguous = new Set();
  for (const row of performances) {
    const match = matchById.get(row.match_id);
    if (!match || match.status !== "finished" || row.identity_superseded_by
      || (playerId && row.player_id !== playerId) || !row.club_id
      || ![match.home_club_id, match.away_club_id].includes(row.club_id)) continue;
    const existing = byMatch.get(match.id);
    if (existing && existing.club_id !== row.club_id) { ambiguous.add(match.id); continue; }
    // Une ligne détaillée doit prévaloir sur une ligne de composition vide.
    if (!existing || (number(row.minutes) > 0 && !(number(existing.minutes) > 0))
      || ((number(row.minutes) > 0) === (number(existing.minutes) > 0)
        && String(row.synced_at || "") > String(existing.synced_at || ""))) byMatch.set(match.id, row);
  }
  return [...byMatch.values()].filter((row) => !ambiguous.has(row.match_id));
}

function matchingPositiveMinutes(row) {
  const raw = row.ext?.statistics?.[0];
  const minutes = number(row.minutes);
  return minutes > 0 && Number.isInteger(minutes) && number(raw?.games?.minutes) === minutes ? raw : null;
}
function matchingValue(value, rawValue) {
  const n = number(value);
  return n !== null && n === number(rawValue) ? n : 0;
}

export function reconcileAbroadSeasonStats({ stats = [], player, competitions = {}, seasons = [], matches = [], performances = [] } = {}) {
  if (!isTrackedBelgianAbroad(player)) return stats;
  const seasonLabels = new Map(seasons.map((season) => [season.id, season.label]));
  const matchById = new Map(matches.map((match) => [match.id, match]));
  const groups = new Map();
  for (const row of finishedPlayerPerformances(performances, matches, player.id)) {
    const match = matchById.get(row.match_id);
    const competition = competitions[match.competition_id];
    const label = seasonLabels.get(match.season_id);
    const year = yearOf(label);
    const raw = matchingPositiveMinutes(row);
    if (!raw || !year || !["etranger", "europe"].includes(competition?.competition_scope)
      || !["league", "cup", "hybrid"].includes(competition.competition_type)
      || /friendl|amical/i.test(competition.name || "")) continue;
    const key = clubKey(match.competition_id, year, row.club_id);
    const group = groups.get(key) || { competition_id: match.competition_id, club_id: row.club_id, season: label, seasonIds: new Set(), appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0 };
    group.seasonIds.add(match.season_id);
    group.appearances++;
    if (row.starter === true) group.lineups++;
    group.minutes += Number(row.minutes);
    // Les champs descriptifs doivent correspondre à la donnée brute importée ;
    // on ne déduit ni but ni passe à partir des événements non vérifiés.
    const goals = matchingValue(row.goals, raw.goals?.total);
    const assists = matchingValue(row.assists, raw.goals?.assists);
    group.goals += row.verified_goal_source ? Math.min(goals, number(row.verified_goals) ?? 0) : goals;
    group.assists += row.verified_assist_source ? Math.min(assists, number(row.verified_assists) ?? 0) : assists;
    group.yellow += matchingValue(row.yellow, raw.cards?.yellow);
    group.red += matchingValue(row.red, raw.cards?.red);
    groups.set(key, group);
  }
  if (!groups.size) return stats;
  // Seulement la dernière campagne connue ; l'historique déjà consolidé ne
  // doit pas être altéré par un sous-ensemble de rencontres.
  const latestYear = Math.max(...stats.map((row) => yearOf(row.season)), ...[...groups.values()].map((group) => yearOf(group.season)));
  const bySeason = new Map();
  for (const row of stats) {
    const key = keyOf(row.competition_id, yearOf(row.season));
    const list = bySeason.get(key) || [];
    list.push(row);
    bySeason.set(key, list);
  }
  const replacements = new Map(), additions = [];
  for (const group of groups.values()) {
    const year = yearOf(group.season);
    if (year !== latestYear || group.seasonIds.size !== 1) continue;
    const sameCompetition = bySeason.get(keyOf(group.competition_id, year)) || [];
    const exact = sameCompetition.filter((row) => row.club_id === group.club_id);
    // Une ligne non attribuée ou plusieurs lignes identiques rendent le bilan
    // ambigu : ne rien ajouter qui pourrait déjà être compté.
    if (sameCompetition.some((row) => !row.club_id) || exact.length > 1 || exact.some((row) => row.duplicateOf || row.locked || (row.source && !["apifootball", "match-sheets", "league-scan"].includes(row.source)))) continue;
    if (exact.length === 1) {
      const row = exact[0];
      const minimum = Object.fromEntries(keys.map((key) => [key, Math.max(number(row[key]) ?? 0, group[key])]));
      if (keys.some((key) => minimum[key] > (number(row[key]) ?? 0))) replacements.set(row, { ...row, ...minimum, matchSheetFloor: true });
    } else {
      // Si un bilan existe déjà dans cette compétition pour un autre club,
      // ne pas supposer qu'il exclut cette équipe (transfert/alias à auditer).
      if (sameCompetition.length || stats.some((row) => !row.competition_id && yearOf(row.season) === year && (!row.club_id || row.club_id === group.club_id))) continue;
      const minimum = Object.fromEntries(keys.map((key) => [key, group[key]]));
      additions.push({ id: `match-floor:${group.competition_id}:${year}:${group.club_id}`, player_id: player.id, competition_id: group.competition_id, club_id: group.club_id, season: group.season, ...minimum, rating: null, source: "match-sheets", matchSheetFloor: true });
    }
  }
  return replacements.size || additions.length ? [...stats.map((row) => replacements.get(row) || row), ...additions] : stats;
}
