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

// Source : https://www.ajax.nl/wedstrijden/?team=Jong+Ajax (consulté le 20/12/2026).
// Date UTC, identifiants clubs API-Football, score domicile/extérieur.
// Seuls les 17 matchs alors absents de Belfoot ; les deux apparitions
// documentées ci-dessus passent en premier, puis les rencontres les plus récentes.
const JONG_AJAX_MISSING = [
  ["2026-09-11", "425", "417", 0, 2],
  ["2026-09-14", "428", "425", 6, 1],
  ["2026-12-06", "421", "425", 2, 2],
  ["2026-11-27", "425", "206", 4, 4],
  ["2026-11-23", "425", "418", 3, 0],
  ["2026-11-20", "416", "425", 1, 2],
  ["2026-11-02", "425", "200", 1, 1],
  ["2026-10-23", "423", "425", 3, 3],
  ["2026-10-19", "425", "199", 2, 1],
  ["2026-10-09", "425", "204", 0, 3],
  ["2026-09-18", "425", "414", 0, 0],
  ["2026-09-04", "419", "425", 0, 1],
  ["2026-08-31", "411", "425", 1, 1],
  ["2026-08-28", "425", "424", 3, 2],
  ["2026-08-22", "203", "425", 3, 2],
  ["2026-08-17", "425", "208", 4, 6],
  ["2026-08-07", "409", "425", 2, 1],
];

// Source officielle : https://www.psv.nl/match-center?season=2026-2027&subteam=451&team=psv-jong&toplevel=results
// 20 résultats, sept présents et un ancien statut bloqué (déjà géré par
// la réconciliation), soit 12 rencontres totalement absentes dont le derby partagé.
const JONG_PSV_MISSING = [
  ["2026-10-23", "422", "411", 1, 2],
  ["2026-10-19", "411", "409", 0, 1],
  ["2026-10-09", "414", "411", 1, 1],
  ["2026-09-19", "200", "411", 3, 1],
  ["2026-09-14", "411", "418", 1, 1],
  ["2026-09-11", "424", "411", 3, 1],
  ["2026-09-07", "411", "421", 3, 1],
  ["2026-08-31", "411", "425", 1, 1],
  ["2026-08-28", "417", "411", 2, 2],
  ["2026-08-24", "411", "423", 1, 0],
  ["2026-08-14", "419", "411", 3, 1],
  ["2026-08-10", "411", "416", 3, 2],
];

export function verifiedHistoricalFixtures(target, season, fixtures, before) {
  if (target.id !== "89" || season !== 2026) return { fixtures: [], unmatched: 0 };
  const audited = [
    ...(target.clubs.has("425") ? JONG_AJAX_MISSING : []),
    ...(target.clubs.has("411") ? JONG_PSV_MISSING : []),
  ];
  // Le derby est confirmé par les deux clubs, mais ne compte qu'une fois.
  const unique = [...new Map(audited.map((row) => [row.join("|"), row])).values()];
  const matched = [];
  let unmatched = 0;
  for (const [date, home, away, homeScore, awayScore] of unique) {
    // Les rencontres néerlandaises de ce catalogue ont lieu le même jour en UTC.
    if (Date.parse(date + "T23:59:59Z") >= before) continue;
    const candidates = fixtures.filter((match) => match.external_id != null && match.external_id !== ""
      && match.status === "finished" && Number.isFinite(Date.parse(match.kickoff))
      && Date.parse(match.kickoff) < before
      && new Date(match.kickoff).toISOString().slice(0, 10) === date
      && String(match.home_ext) === home && String(match.away_ext) === away
      && match.home_score != null && match.away_score != null
      && String(match.home_score) === String(homeScore) && String(match.away_score) === String(awayScore));
    if (candidates.length === 1 && fixtures.filter((match) => String(match.external_id) === String(candidates[0].external_id)).length === 1) matched.push(candidates[0]);
    else unmatched++;
  }
  return { fixtures: matched, unmatched };
}
