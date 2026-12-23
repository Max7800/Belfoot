// Club ACTUEL d'un joueur et marqueur « actuel » du parcours en club.
//
// Constat de l'audit du 26/10/2026 : la fiche prenait la première affectation
// « active et principale » — souvent celle de la SÉLECTION (Belgium 2026) —
// et affichait « Belgium » comme club ; toute affectation encore active
// (Manchester City 2024) était aussi marquée « actuel ».
//
// Règle : jamais une sélection nationale ; parmi les affectations actives en
// club, la saison la plus récente (la principale d'abord, sinon la plus
// récemment rejointe) ; à défaut le club_id de la fiche s'il n'est pas une
// sélection ; à défaut la dernière affectation en club connue.
//
// Une affectation active dépassée par une saison plus récente ne compte plus : les
// anciens effectifs importés le 29/09/2026 sont restés « actifs », et L. Noubi
// s'affichait au Standard (2024) alors qu'il est à La Corogne depuis 2025
// (22/12/2026, 224 joueurs suivis concernés). Dans la dernière saison connue, le
// club de la fiche l'emporte s'il en fait partie. Les saisons futures sont ignorées.
import { isNationalSelectionClub } from "./nationalities";

const seasonStart = (membership) => Number(membership?.season_start_year) || Number((String(membership?.season || "").match(/\d{4}/) || [0])[0]) || 0;
const joinedAt = (membership) => Date.parse(membership?.joined_at || membership?.updated_at || membership?.created_at || "") || 0;

//
// Le dernier match joué l'emporte sur les affectations et sur la fiche : un prêt
// (L. Vázquez à Birmingham) ou un transfert peut n'y figurer nulle part. Sauf s'il
// date de plus de 45 jours, s'il a été joué en réserve, ou si le club connu a été
// enregistré après ce match (transfert plus récent).
const LAST_MATCH_DAYS = 45;
const RESERVE_NAME = /\b(u\s?\d{2}|ii|iii|b|jong|reserves?|futures|nxt|sl16|castilla|primavera)\b/i;
export const isReserveClub = (club) => ["youth", "u23", "reserve"].includes(club?.team_type) || Boolean(club?.parent_club_id) || RESERVE_NAME.test(club?.name || "");

// Dernier match de club réellement joué, d'après les feuilles de match.
export function lastClubMatch(performances = [], matchesById = {}, { clubsById = {}, nationality = "", now = new Date() } = {}) {
  let last = null;
  for (const row of performances) {
    const kickoff = Date.parse(matchesById[row.match_id]?.kickoff || "");
    if (!row.club_id || !(Number(row.minutes) > 0) || !Number.isFinite(kickoff) || kickoff > now.getTime()) continue;
    if (!clubsById[row.club_id] || isNationalSelectionClub(clubsById[row.club_id], nationality)) continue;
    if (!last || kickoff > last.kickoff) last = { club_id: row.club_id, kickoff };
  }
  return last;
}

export function resolveCurrentClubId({ player, memberships = [], clubsById = {}, lastMatch = null, now = new Date() } = {}) {
  const known = clubFromRecords({ player, memberships, clubsById, now });
  if (!lastMatch || lastMatch.club_id === known || isReserveClub(clubsById[lastMatch.club_id])) return known;
  if (now.getTime() - lastMatch.kickoff > LAST_MATCH_DAYS * 86400000) return known;
  const recordedLater = memberships.some((row) => row.club_id === known && Math.max(Date.parse(row.joined_at || "") || 0, Date.parse(row.created_at || "") || 0) > lastMatch.kickoff);
  const scan = player?.league_stats || player?.ext?.league_stats;
  const scannedLater = known && scan?.club_id === known && Date.parse(scan.scanned_at || "") > lastMatch.kickoff;
  return recordedLater || scannedLater ? known : lastMatch.club_id;
}

// Une preuve de cette saison, pour ce club : effectif, match joué ou bilan de championnat.
// Sinon la fiche dit « dernier club connu » (K. Furo, vendu depuis un an).
export function clubConfirmed({ player, memberships = [], currentClubId, lastMatch = null, now = new Date() }) {
  if (!currentClubId) return false;
  const year = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  if (memberships.some((row) => row.club_id === currentClubId && seasonStart(row) >= year)) return true;
  if (lastMatch?.club_id === currentClubId && lastMatch.kickoff >= Date.UTC(year, 6, 1)) return true;
  const scan = player?.league_stats || player?.ext?.league_stats;
  return scan?.club_id === currentClubId && seasonStart(scan) >= year;
}

function clubFromRecords({ player, memberships, clubsById, now }) {
  const isClub = (clubId) => Boolean(clubId) && !isNationalSelectionClub(clubsById[clubId], player?.nationality);
  const seasonLimit = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const inClub = memberships.filter((membership) => isClub(membership.club_id) && seasonStart(membership) <= seasonLimit);
  const active = inClub.filter((membership) => membership.active);
  const lastSeason = Math.max(0, ...inClub.map(seasonStart));
  if (active.length) {
    const latest = Math.max(...active.map(seasonStart));
    if (latest < lastSeason) {
      const lastClubs = new Set(inClub.filter((membership) => seasonStart(membership) === lastSeason).map((membership) => membership.club_id));
      if (lastClubs.has(player?.club_id)) return player.club_id;
      if (lastClubs.size === 1) return [...lastClubs][0];
    }
    const candidates = active.filter((membership) => seasonStart(membership) === latest);
    const primary = candidates.filter((membership) => membership.is_primary);
    return [...(primary.length ? primary : candidates)].sort((a, b) => joinedAt(b) - joinedAt(a))[0].club_id;
  }
  if (isClub(player?.club_id)) return player.club_id;
  return [...inClub].sort((a, b) => seasonStart(b) - seasonStart(a) || joinedAt(b) - joinedAt(a))[0]?.club_id || null;
}

// Période d'une ligne de parcours, toujours en saisons « 2026-2027 » (le libellé
// stocké pouvait n'être que « 2026 ») ; plusieurs saisons : « 2015 — 2025 ».
function stintRange({ start, end, seasons }) {
  if (!start) return seasons[0]?.season || "";
  return start === end ? `${start}-${start + 1}` : `${start} — ${end + 1}`;
}

// Parcours en club (une ligne par club), « actuel » sur le seul club actuel.
export function careerStints(memberships = [], currentClubId = null) {
  const stints = new Map();
  for (const membership of memberships) {
    const key = membership.club_id || membership.id;
    const start = seasonStart(membership);
    const stint = stints.get(key) || { ...membership, seasons: [], start, end: start };
    stint.seasons.push(membership);
    stint.start = Math.min(stint.start || start, start || stint.start);
    stint.end = Math.max(stint.end || start, start || stint.end);
    stints.set(key, stint);
  }
  return [...stints.values()]
    // Saisons distinctes : plusieurs lignes d'affectation peuvent porter la même saison
    // (« PSG · 2 saisons » pour la seule 2026-2027, 28/10/2026).
    .map((stint) => ({ ...stint, range: stintRange(stint), season_count: new Set(stint.seasons.map(seasonStart).filter(Boolean)).size || stint.seasons.length, is_current: Boolean(currentClubId) && stint.club_id === currentClubId }))
    .sort((a, b) => Number(b.is_current) - Number(a.is_current) || (b.end || 0) - (a.end || 0));
}

// Résumé de carte (page Belges) : saison d’arrivée au club actuel et clubs
// précédents, du plus récent au plus ancien, sélections écartées.
export function careerSummary(memberships = [], currentClubId = null, clubsById = {}, { limit = 3, nationality = null } = {}) {
  const clubRows = memberships.filter((membership) => membership.club_id && !isNationalSelectionClub(clubsById[membership.club_id], nationality));
  const stints = careerStints(clubRows, currentClubId);
  const current = stints.find((stint) => stint.is_current);
  const previous = stints.filter((stint) => !stint.is_current && clubsById[stint.club_id]?.name);
  return {
    since: current?.start || null,
    previous: previous.slice(0, limit).map((stint) => ({ id: stint.club_id, name: clubsById[stint.club_id].name, range: stint.range })),
    more: Math.max(0, previous.length - limit),
  };
}

