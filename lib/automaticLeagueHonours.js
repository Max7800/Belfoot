// Formats publiés pour 2026-2027 uniquement. Une future réforme doit être
// vérifiée avant d'étendre cette table : pas de supposition sur les playoffs.
const FORMATS = {
  "72bd27e6-04d2-4aa9-b6d7-622efbdb611f": 18,
  "74eb8198-be11-443a-a09e-44d47233c841": 15,
};

export function confirmedLeagueWinner({ competition, season, matches, clubMap, standings, now = Date.now() }) {
  const teams = FORMATS[competition?.id];
  if (!teams || competition.provider !== "apifootball" || competition.public_visible === false || season?.label !== "2026-2027" || !season.id) return null;
  if (!Array.isArray(standings) || standings.length !== 1 || !Array.isArray(standings[0].rows) || standings[0].rows.length !== teams) return null;
  const rows = standings[0].rows;
  const uniqueClubs = new Set(rows.map((row) => row.club));
  const uniqueRanks = new Set(rows.map((row) => row.rank));
  if (uniqueClubs.size !== teams || uniqueClubs.has(null) || uniqueClubs.has(undefined) || uniqueRanks.size !== teams || [...uniqueRanks].some((rank) => !Number.isInteger(rank) || rank < 1 || rank > teams)) return null;
  const regular = (matches || []).filter((match) => /^Regular Season - \d+$/i.test(String(match.round || "").trim()));
  if (regular.length !== teams * (teams - 1)) return null;
  const tally = new Map([...uniqueClubs].map((club) => [club, { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, pts: 0 }]));
  const pairings = new Set(); const externalIds = new Set(); const names = new Map(); const rounds = new Map();
  for (const match of regular) {
    const home = clubMap[match.home_ext]; const away = clubMap[match.away_ext];
    const kickoff = Date.parse(match.kickoff || "");
    if (!home || !away || home === away || !tally.has(home) || !tally.has(away) || !match.external_id || externalIds.has(String(match.external_id)) || pairings.has(`${home}:${away}`)) return null;
    if (match.status !== "finished" || match.status_short !== "FT" || !Number.isFinite(kickoff) || kickoff > now || kickoff < Date.parse("2026-07-01T00:00:00Z") || kickoff >= Date.parse("2027-07-01T00:00:00Z")) return null;
    if (!Number.isInteger(match.home_score) || !Number.isInteger(match.away_score) || match.home_score < 0 || match.away_score < 0) return null;
    pairings.add(`${home}:${away}`); externalIds.add(String(match.external_id));
    const round = Number(String(match.round).trim().match(/\d+$/)[0]);
    rounds.set(round, (rounds.get(round) || 0) + 1);
    if (match.home_name) names.set(home, match.home_name);
    if (match.away_name) names.set(away, match.away_name);
    for (const [club, gf, ga] of [[home, match.home_score, match.away_score], [away, match.away_score, match.home_score]]) {
      const current = tally.get(club); current.played++; current.gf += gf; current.ga += ga;
      if (gf > ga) { current.won++; current.pts += 3; }
      else if (gf === ga) { current.drawn++; current.pts++; }
      else current.lost++;
    }
  }
  const expectedRounds = teams === 18 ? 34 : 30;
  if (rounds.size !== expectedRounds || Array.from({ length: expectedRounds }, (_, i) => rounds.get(i + 1)).some((count) => count !== Math.floor(teams / 2))) return null;
  // Le classement fournisseur doit être frais et cohérent avec TOUS les matchs.
  for (const row of rows) {
    const actual = tally.get(row.club);
    if (!actual || ["played", "won", "drawn", "lost", "gf", "ga", "pts"].some((key) => row[key] !== actual[key]) || actual.played !== 2 * (teams - 1)) return null;
  }
  const champion = rows.find((row) => row.rank === 1);
  // En cas d'égalité de points, un départage ou une décision officielle peut
  // être nécessaire : ne pas figer un titre avant confirmation.
  if (!champion || rows.some((row) => row.rank !== 1 && row.pts >= champion.pts) || !String(names.get(champion.club) || "").trim()) return null;
  return { competition_id: competition.id, season_id: season.id, season_label: season.label, club_id: champion.club, winner_name: String(names.get(champion.club)).trim(), final_external_id: null, evidence_type: "league_table", evidence: { teams, fixtures: regular.length, played_per_team: 2 * (teams - 1) } };
}

export async function saveConfirmedLeagueWinner(db, args) {
  const row = confirmedLeagueWinner(args);
  if (!row) return false;
  // Les classements importés ne doivent pas contredire une correction manuelle.
  const { count, error: matchError } = await db.from("matches").select("id", { count: "exact", head: true }).eq("competition_id", row.competition_id).eq("season_id", row.season_id).eq("locked", true);
  if (matchError) throw matchError;
  if (count === null || count === undefined || count > 0) return false;
  const { error } = await db.from("competition_auto_honours").upsert(row, { onConflict: "competition_id,season_label", ignoreDuplicates: true });
  if (error) throw error;
  return true;
}
