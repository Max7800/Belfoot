import { compatiblePersonNames, normalizePersonName } from "@/lib/officialNames";

// Le fournisseur envoie parfois un joueur sans identifiant dans une composition, surtout
// des jeunes : 32 titulaires en Belgique entre août et décembre 2026 (K. Timmermans, 8 fois
// à RSCA Futures). L'import les écartait. Le bilan de saison du même club donne leur
// identifiant : même club, nom compatible, un seul candidat, absent du reste du match.
export function resolveMissingPlayerIds(rows, roster, clubMap) {
  const missing = rows.filter((row) => !row.player_ext && row.player_name && clubMap[row.team_ext]);
  if (!missing.length) return new Map();
  const known = rows.filter((row) => row.player_ext);
  const present = new Set(known.map((row) => row.player_ext));
  const chosen = new Map();
  for (const row of missing) {
    const clubId = clubMap[row.team_ext];
    // Identifiant donné par l'autre réponse du même match : même maillot, même nom.
    const twin = known.find((other) => other.team_ext === row.team_ext && row.number != null && String(other.number) === String(row.number) && compatiblePersonNames(row.player_name, other.player_name));
    if (twin) { chosen.set(row, twin.player_ext); continue; }
    const candidates = new Set(roster.filter((player) => player.club_id === clubId && player.external_id && !present.has(player.external_id)
      && compatiblePersonNames(row.player_name, player.name)).map((player) => player.external_id));
    // La même personne peut revenir dans la composition et dans les statistiques.
    if (candidates.size === 1) chosen.set(row, [...candidates][0]);
  }
  // Deux personnes différentes d'un même club ne partagent jamais une fiche.
  const people = new Map();
  for (const [row, id] of chosen) people.set(id, (people.get(id) || new Set()).add(`${row.team_ext}:${row.number ?? normalizePersonName(row.player_name)}`));
  return new Map([...chosen].filter(([, id]) => people.get(id).size === 1));
}

// Une seule lecture, uniquement quand un identifiant manque. Un échec ne bloque pas
// l'import : le joueur reste simplement non relié, comme avant.
export async function fillMissingPlayerIds(db, { rows, clubMap, seasonId }) {
  const clubIds = [...new Set(rows.filter((row) => !row.player_ext && row.player_name).map((row) => clubMap[row.team_ext]).filter(Boolean))];
  if (!clubIds.length) return 0;
  const { data, error } = await db.from("player_season_stats").select("club_id,player:players!inner(external_id,name)")
    .eq("season_id", seasonId).in("club_id", clubIds).is("identity_superseded_by", null).limit(1000);
  if (error) return 0;
  const found = resolveMissingPlayerIds(rows, (data || []).map((row) => ({ club_id: row.club_id, external_id: row.player?.external_id, name: row.player?.name })), clubMap);
  for (const [row, id] of found) row.player_ext = id;
  return found.size;
}
