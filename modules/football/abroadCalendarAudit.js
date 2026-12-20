import { EERSTE_DIVISIE_2026_MISSING } from "./audits/eersteDivisie2026";

// Rattrapages ciblés après comparaison avec les calendriers officiels.
// Les résultats de référence servent uniquement à valider un match du fournisseur,
// jamais à fabriquer une feuille de match ou à attribuer une apparition.
// On garde le catalogue borné à la saison auditée.
export const VERIFIED_BACKFILL_PER_CALENDAR = 4;
export const VERIFIED_RESERVES = [
  // Rayane Bounida : deux apparitions confirmées avec Jong Ajax, 11 et 14/09/2026.
  // https://www.ajax.nl/artikelen/jong-ajax-ongelukkig-onderuit-tegen-rkc/
  // https://www.ajax.nl/artikelen/jong-ajax-hard-onderuit-bij-jong-fc-utrecht
  { playerId: "1c9a8b73-daf2-47ea-ba77-5384ba8ad21d", primaryClub: "194", club: "425", league: "89", season: 2026 },
];

// Un catalogue de faits officiels par compétition et saison. Les futurs
// audits n'ont qu'à ajouter leur catalogue ; la logique et les limites sont communes.
const AUDITED_CALENDARS = [
  { league: "89", season: 2026, results: EERSTE_DIVISIE_2026_MISSING },
];

const fixtureKey = (date, home, away, hs, as) => [date, home, away, hs, as].join("|");

export function verifiedHistoricalFixtures(target, season, fixtures, before) {
  const calendar = AUDITED_CALENDARS.find((item) => item.league === target.id && item.season === season);
  if (!calendar) return { fixtures: [], unmatched: 0 };
  // Un seul parcours du calendrier fournisseur, même si plusieurs clubs
  // de la compétition sont concernés. Les doublons d'identifiant ou de
  // résultat sont considérés comme ambigus et ne sont pas importés.
  const indexes = new Map();
  const idCounts = new Map();
  for (const match of fixtures) {
    if (match.external_id == null || match.external_id === "") continue;
    const externalId = String(match.external_id);
    idCounts.set(externalId, (idCounts.get(externalId) || 0) + 1);
    const kickoff = Date.parse(match.kickoff);
    if (match.status !== "finished" || !Number.isFinite(kickoff) || kickoff >= before
      || match.home_score == null || match.away_score == null) continue;
    const key = fixtureKey(new Date(kickoff).toISOString().slice(0, 10), match.home_ext, match.away_ext, match.home_score, match.away_score);
    const candidates = indexes.get(key) || [];
    candidates.push(match);
    indexes.set(key, candidates);
  }
  const matched = [];
  let unmatched = 0;
  for (const [date, home, away, homeScore, awayScore] of calendar.results) {
    if (!target.clubs.has(home) && !target.clubs.has(away)) continue;
    // Les rencontres néerlandaises de ce catalogue ont lieu le même jour en UTC.
    if (Date.parse(date + "T23:59:59Z") >= before) continue;
    const candidates = indexes.get(fixtureKey(date, home, away, homeScore, awayScore)) || [];
    if (candidates.length === 1 && idCounts.get(String(candidates[0].external_id)) === 1) matched.push(candidates[0]);
    else unmatched++;
  }
  return { fixtures: matched, unmatched };
}
