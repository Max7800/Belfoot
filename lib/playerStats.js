function seasonKey(value) {
  return (String(value || "").match(/\d{4}/) || [String(value || "")])[0];
}

// Les anciennes synchronisations pouvaient conserver une ligne agrégée sans
// club en plus des lignes détaillées par club. Additionner les deux double les
// statistiques (par exemple 21 + une ancienne valeur de 18). Dès qu'une ligne
// attribuée existe pour un joueur/compétition/saison, elle est plus précise et
// la ligne legacy sans club ne doit plus participer aux totaux publics.
export function preferAssignedPlayerStats(rows = []) {
  const groups = new Map();
  for (const row of rows) {
    const key = [row.player_id || "?", row.competition_id || "?", seasonKey(row.season)].join(":");
    const group = groups.get(key) || [];
    group.push(row);
    groups.set(key, group);
  }
  const assigned = [...groups.values()].flatMap((group) => group.some((row) => row.club_id) ? group.filter((row) => row.club_id) : group);
  return withoutOrphanDuplicates(assigned);
}

// player_season_stats.competition_id (et season_id) sont en « on delete set
// null » : supprimer une compétition en double laisse ses lignes orphelines,
// sans compétition, alors que la même ligne a été réimportée dans la compétition
// conservée — elle était additionnée deux fois (ex. 19 matchs au lieu de 13).
// Une orpheline n'est écartée que si une ligne du même joueur, même club et même
// saison porte EXACTEMENT les mêmes chiffres ; sinon elle reste visible
// (« Non attribuée ») et comptée, faute de preuve qu'il s'agit d'un doublon.
const STAT_SIGNATURE = ["appearances", "lineups", "minutes", "goals", "assists", "yellow", "red"];
const signature = (row) => [row.player_id || "?", row.club_id || "?", seasonKey(row.season), ...STAT_SIGNATURE.map((key) => Number(row[key]) || 0)].join(":");

function withoutOrphanDuplicates(rows) {
  const attributed = new Set(rows.filter((row) => row.competition_id).map(signature));
  return rows.filter((row) => row.competition_id || !attributed.has(signature(row)));
}

// Le balayage des championnats (players.ext.league_stats) et l'import de carrière
// (player_season_stats) relèvent le MÊME cumul fournisseur à deux dates : ils ne
// s'additionnent jamais. Au 22/12/2026, 29 Belges à l'étranger affichaient leur
// bilan du 4 octobre (Tielemans : 5 matchs au lieu de 13) malgré un relevé plus
// récent. On garde la valeur la plus haute de chaque chiffre, seulement quand une
// ligne unique correspond au même championnat, au même club et à la même saison.
const FRESH_KEYS = ["appearances", "lineups", "minutes", "goals", "assists", "yellow", "red"];

// Dernier relevé du championnat + feuilles des matchs commencés après lui
// (league_stats.since, calculé par refresh_belgian_league_since_scan). La note
// reste celle du relevé.
export function currentLeagueStats(league = null) {
  if (!league?.scanned_at || !(Number(league.since?.appearances) > 0)) return league;
  return { ...league, ...Object.fromEntries(FRESH_KEYS.map((key) => [key, (Number(league[key]) || 0) + (Number(league.since[key]) || 0)])) };
}

// Moyenne du fournisseur : sous 6, elle est presque toujours tirée vers le bas par des matchs
// passés sur le banc (T. Kaminski : 4,07 au lieu de 6,79). Mieux vaut aucune note.
export const providerRating = (value) => Number(value) >= 6 ? Number(value) : null;

export function freshenLeagueStats(rows = [], league = null, isSameLeague = () => false) {
  if (!league?.club_id || !(Number(league.appearances) > 0)) return rows;
  const same = rows.filter((row) => row.club_id === league.club_id && seasonKey(row.season) === seasonKey(league.season) && isSameLeague(row));
  const [row] = same;
  // « match-sheets » : cumul de nos feuilles, qui ne commencent qu'en octobre à
  // l'étranger. Il masquait le relevé complet (Courtois : 7 matchs au lieu de 15).
  if (same.length !== 1 || row.locked || (row.source && !["apifootball", "match-sheets"].includes(row.source))) return rows;
  // Relevé plus ancien que la ligne : elle fait déjà foi.
  if (!(Number(league.appearances) > (Number(row.appearances) || 0))) return rows;
  const fresh = { ...row, ...Object.fromEntries(FRESH_KEYS.map((key) => [key, Math.max(Number(row[key]) || 0, Number(league[key]) || 0)])) };
  // La note du relevé compte zéro pour chaque match passé sur le banc : seulement à défaut.
  if (!(Number(fresh.rating) > 0)) fresh.rating = providerRating(league.rating);
  return rows.map((item) => (item === row ? fresh : item));
}
