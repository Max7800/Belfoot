import { abroadPlayerAge } from "@/lib/abroadAgeFilter";
import { currentSeasonStart, seasonTotals } from "@/lib/belgiansRankings";
import { sameClubFamily } from "@/lib/clubFamily";
import { hasBelgianNationality } from "@/lib/playerIdentity";
import { PUBLIC_MATCH_FIELDS, PUBLIC_PLAYER_FIELDS, loadPlayerStatsForPlayers, chunkIds } from "@/lib/publicFootballData";
import { readAll, readChunks } from "@/lib/readAll";
import { readPublicSettings } from "@/lib/sharedPublicSettings";
import { isReserveClub, lastClubMatch, resolveCurrentClubId } from "@/lib/playerCareer";
import { clubCountry, clubNationalLeagues, isNationalLeague, resolvePlayerLeague } from "@/lib/playerSnapshot";
import { readOverviewCompetitions } from "@/lib/footballOverviewReads";
import { fullPlayerName, normalizePersonName } from "@/lib/officialNames";
import { usualRole } from "@/lib/pitchRole";
import { youthSeason } from "@/lib/youthSeason";
import { linkYouthSelections, officialClub, officialYouthRosters, unlinkedYouth } from "@/lib/youthSelections";

export const PROSPECT_MAX_AGE = 23;
const FORM_DAYS = 30;
const LATEST_DAYS = 10;
const ROSTER_SETTINGS = ["football_rbfa_monitor", "football_fifa_u17_2026_belgium"];

// Minutes de la saison dans le club actuel et sa réserve : A. Vanden Driessche (Club
// Bruges) s'affichait à 0 minute, avec 810 minutes jouées au Club NXT (22/12/2026).
function clubSeason(player, club, clubs, rows, now, competitions) {
  const scan = player.league_stats || null;
  const ids = [...new Set([club.id, ...rows.map((row) => row.club_id), scan?.club_id])].filter((id) => id && (id === club.id || sameClubFamily(clubs[id], club)));
  const byClub = ids.map((id) => {
    const ownScan = scan && (scan.club_id ? scan.club_id === id : id === club.id && player.club_id === club.id) ? scan : null;
    return { club: clubs[id] || club, totals: seasonTotals(rows.filter((row) => row.club_id === id), ownScan, now, { clubId: id, competitions }) };
  });
  const sum = (key) => byClub.reduce((total, item) => total + (Number(item.totals[key]) || 0), 0);
  const second = byClub.filter((item) => item.club.id !== club.id && item.totals.minutes > 0).sort((a, b) => b.totals.minutes - a.totals.minutes)[0];
  const minutes = sum("minutes");
  return {
    // Fournisseur contradictoire (A. De Ridder : 4 matchs, 1 044 minutes) : ne pas
    // afficher un nombre de matchs impossible.
    totals: { appearances: minutes > sum("appearances") * 120 ? null : sum("appearances"), minutes, goals: sum("goals"), assists: sum("assists") },
    otherTeam: second ? { id: second.club.id, name: second.club.name, minutes: second.totals.minutes } : null,
  };
}

// Dernier match, 30 derniers jours et poste habituel (45 jours), avec le club ou sa réserve.
function recentMatches(sheets = [], club, clubs, now, position) {
  const played = sheets
    .map((row) => ({ ...row, at: Date.parse(row.matches?.kickoff || "") }))
    .filter((row) => Number(row.minutes) > 0 && row.at <= now.getTime() && (row.club_id === club.id || sameClubFamily(clubs[row.club_id], club)))
    .sort((a, b) => b.at - a.at);
  const recent = played.filter((row) => now.getTime() - row.at <= FORM_DAYS * 86400000);
  const sum = (key) => recent.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  // Équipe qui l'a le plus fait jouer sur la période : club ou réserve.
  const teams = new Map();
  for (const row of recent) teams.set(row.club_id, (teams.get(row.club_id) || 0) + Number(row.minutes));
  const team = [...teams].sort((a, b) => b[1] - a[1])[0]?.[0];
  // Matchs récents avec un but ou une passe décisive, en club ou en réserve.
  const latest = played.filter((row) => now.getTime() - row.at <= LATEST_DAYS * 86400000 && (Number(row.goals) || 0) + (Number(row.assists) || 0) > 0)
    .map((row) => ({ matchId: row.match_id, kickoff: row.matches.kickoff, goals: Number(row.goals) || 0, assists: Number(row.assists) || 0 }));
  return {
    latest,
    lastMatch: played[0] ? { kickoff: played[0].matches.kickoff, minutes: Number(played[0].minutes) } : null,
    place: usualRole(played.map((row) => ({ grid: row.grid, minutes: row.minutes, formation: row.matches?.match_lineups?.find((lineup) => lineup.club_id === row.club_id)?.formation })), position),
    form: recent.length ? { appearances: recent.length, minutes: sum("minutes"), goals: sum("goals"), assists: sum("assists"), team: clubs[team]?.name || club.name, points: Math.round(recent.reduce((total, row) => total + (Number(row.minutes) + 60 * ((Number(row.goals) || 0) + (Number(row.assists) || 0))) * (row.club_id === club.id ? 1 : 0.7), 0)) } : null,
  };
}

// Sélection d'un autre pays. D'abord celle fixée sur la fiche (R. Bounida, J. Mokio),
// sinon une équipe A vue dans ses matchs ou son parcours ; à défaut, la dernière
// équipe de jeunes étrangère, qui n'engage pas la suite.
function foreignTeams(player, rows, clubs) {
  const isForeign = (club) => Boolean(club) && !/^belg/i.test(club.name || "");
  const chosen = clubs[player.national_team_id];
  if (chosen) return { otherCountry: isForeign(chosen) ? chosen.name : null, otherYouth: null };
  const year = (row) => Number((String(row.season || row.season_start_year || row.matches?.kickoff || "").match(/\d{4}/) || [0])[0]);
  const teams = rows.map((row) => ({ club: clubs[row.club_id], year: year(row) }))
    .filter(({ club }) => club?.team_type === "national" && isForeign(club)).sort((a, b) => b.year - a.year);
  const senior = teams.find(({ club }) => club.national_category === "senior");
  return { otherCountry: senior?.club.name || null, otherYouth: senior ? null : teams[0]?.club.name || null };
}

// Deux fiches du même joueur chez le fournisseur : garder la plus fournie.
function withoutDuplicates(items) {
  return items.filter((item, index) => !items.some((other, otherIndex) => other !== item && item.birthDate && item.birthDate === other.birthDate
    && normalizePersonName(item.player.name) === normalizePersonName(other.player.name)
    && (other.club.id === item.club.id || sameClubFamily(other.club, item.club))
    && (other.totals.minutes > item.totals.minutes || (other.totals.minutes === item.totals.minutes && otherIndex < index))));
}

// Championnat des derniers matchs, quand ni les totaux ni le club ne le donnent encore
// (D. Moreira, arrivé à Milan). Deux feuilles au moins ; une coupe ne compte pas.
function recentLeague(sheets = [], club, competitions) {
  const counts = new Map();
  for (const row of sheets) {
    const id = row.matches?.competition_id;
    if (row.club_id === club.id && isNationalLeague(competitions[id])) counts.set(id, (counts.get(id) || 0) + 1);
  }
  const best = [...counts].sort((a, b) => b[1] - a[1])[0];
  return best?.[1] >= 2 ? { name: competitions[best[0]].name, competition: competitions[best[0]] } : null;
}

// Prochains matchs utiles : les quatre premiers de chaque championnat représenté.
export function upcomingMatches(matches, prospects, perLeague = 4) {
  const seen = new Map();
  return matches.filter((match) => {
    const leagues = [...new Set(prospects.filter((item) => item.club.id && [match.home_club_id, match.away_club_id].includes(item.club.id)).map((item) => item.competition || ""))];
    const kept = leagues.filter((league) => (seen.get(league) || 0) < perLeague);
    for (const league of kept) seen.set(league, (seen.get(league) || 0) + 1);
    return kept.length > 0;
  });
}

// Buts et passes récents avec leur match, du plus récent au plus ancien. Un match sans
// score final est écarté : cette page est partagée et ne suit pas le direct.
export function latestDecisive(prospects, matches, clubs) {
  const byId = new Map(matches.map((match) => [match.id, match]));
  return prospects.flatMap((item) => (item.latest || []).map((row) => ({ ...row, playerId: item.player.id, match: byId.get(row.matchId) })))
    .filter(({ match }) => match?.status === "finished" && Number.isInteger(match.home_score) && Number.isInteger(match.away_score) && clubs[match.home_club_id] && clubs[match.away_club_id])
    .sort((a, b) => String(b.kickoff).localeCompare(String(a.kickoff)) || b.goals + b.assists - a.goals - a.assists || b.goals - a.goals)
    .map(({ playerId, matchId, kickoff, goals, assists, match }) => ({ playerId, matchId, kickoff, goals, assists, home: clubs[match.home_club_id].name, away: clubs[match.away_club_id].name, score: `${match.home_score}-${match.away_score}` }));
}

// Repérage à partir de données connues : ce n'est pas une prédiction ni une liste exhaustive.
// Un jeune Belge est affiché dès sa première minute en club cette saison, s'il est dans le
// groupe de son club sans avoir joué (T. Ogunsuyi, Sunderland), ou s'il figure dans une
// sélection belge de jeunes, même sans minute ni date de naissance.
export function selectProspects(players, clubs, stats, callups, now = new Date(), memberships = [], competitions = {}, sheets = [], rosters = [], bench = []) {
  const selections = linkYouthSelections({ rosters, players, callups: callups.filter((entry) => entry.active), clubs, now });
  const group = (rows) => {
    const result = new Map();
    for (const row of rows) result.set(row.player_id, [...(result.get(row.player_id) || []), row]);
    return result;
  };
  const membershipsByPlayer = group(memberships);
  // Feuilles de match récentes : { player_id, match_id, club_id, minutes, matches: { kickoff } }.
  const sheetsByPlayer = group(sheets);
  // Feuilles récentes sans une minute jouée, club ou réserve.
  const benchByPlayer = group(bench);
  const statsByPlayer = group(stats);
  const kickoffs = Object.fromEntries(sheets.map((row) => [row.match_id, row.matches]));
  const clubLeagues = clubNationalLeagues(stats, competitions);
  const items = players.flatMap((player) => {
    const selection = selections.get(player.id) || null;
    if (!hasBelgianNationality(player.nationality) && !selection) return [];
    const birthDate = String(player.birth_date || "").slice(0, 10) || selection?.birthDate || null;
    const age = abroadPlayerAge({ birth_date: birthDate }, now);
    if (age === null ? !selection : age > PROSPECT_MAX_AGE) return [];
    const lastMatch = lastClubMatch(sheetsByPlayer.get(player.id), kickoffs, { clubsById: clubs, nationality: player.nationality, now });
    const currentClubId = resolveCurrentClubId({ player, memberships: membershipsByPlayer.get(player.id) || [], clubsById: clubs, lastMatch, now });
    const club = clubs[currentClubId] || officialClub(selection?.clubName, clubs);
    if (!club || club.team_type === "national") return [];
    const playerRows = statsByPlayer.get(player.id) || [];
    const { totals, otherTeam } = clubSeason(player, club, clubs, playerRows, now, competitions);
    const benched = (benchByPlayer.get(player.id) || []).filter((row) => row.club_id === club.id || sameClubFamily(clubs[row.club_id], club)).length;
    // Inscrit cette saison dans une équipe première étrangère, sans minute (K. Furo, Brentford).
    const country = clubCountry(club);
    const enrolled = Boolean(country) && country !== "Belgium" && !isReserveClub(club)
      && (membershipsByPlayer.get(player.id) || []).some((row) => row.club_id === club.id && row.active && row.season_start_year >= currentSeasonStart(now));
    // Chez les jeunes ou la réserve : affiché à part, jamais ajouté à ses minutes.
    const youth = youthSeason(player.youth_stats, now)[0] || null;
    if (!selection && !(totals.minutes > 0) && !benched && !enrolled && !youth) return [];
    const sameClub = club.id === player.club_id;
    const snapshot = sameClub ? player : { ...player, club_id: club.id, competition: null, country: null };
    const known = club.id ? resolvePlayerLeague({ player: snapshot, statRows: playerRows.filter((row) => row.club_id === club.id), competitionsById: competitions, clubLeagues, club }) : { name: null };
    const league = known.name ? known : recentLeague(sheetsByPlayer.get(player.id), club, competitions) || known;
    return [{
      player, age, birthDate, club, competition: league.name, totals, benched, otherTeam, selection, youth,
      // Transfert connu sans feuille de match, ou autre club annoncé par la fédération.
      clubNeedsConfirmation: Boolean(player.club_id && !sameClub && lastMatch?.club_id !== currentClubId)
        || Boolean(club.id && !totals.minutes && !lastMatch && selection?.current && selection.clubName && !sameClubFamily({ name: selection.clubName }, club)),
      ...(club.id ? recentMatches(sheetsByPlayer.get(player.id), club, clubs, now, player.position) : { lastMatch: null, form: null, place: null, latest: [] }),
      maxAge: age === null ? selection.maxAge : null,
      abroad: league.competition?.ext?.country || clubCountry(club) ? (clubCountry(club) || league.competition.ext.country) !== "Belgium" : null,
      ...foreignTeams(player, [...playerRows, ...(sheetsByPlayer.get(player.id) || []), ...(membershipsByPlayer.get(player.id) || [])], clubs),
    }];
  });
  return withoutDuplicates(items).sort((a, b) => b.totals.minutes - a.totals.minutes || b.benched - a.benched || a.player.name.localeCompare(b.player.name, "fr"));
}

// Fiches des clubs belges sans date de naissance, ou sans nationalité : elles échappent
// à la recherche des jeunes Belges, alors que la plupart des U17 à U19 sont dans ce cas.
async function linkedRosterIds(db, rosters, callups, now, oldest) {
  if (!rosters.length) return [];
  const clubResult = await readAll(() => db.from("clubs").select("id,name,team_type,parent_club_id").eq("ext->>country", "Belgium"));
  if (clubResult.error) throw clubResult.error;
  const clubs = Object.fromEntries((clubResult.data || []).map((club) => [club.id, club]));
  const candidates = await readChunks(chunkIds(Object.keys(clubs)), (ids) => db.from("players").select("id,name,birth_date,nationality,club_id").eq("active", true).is("duplicate_of", null).or(`birth_date.is.null,birth_date.gte.${oldest}`).in("club_id", ids), { concurrency: 1 });
  if (candidates.error) throw candidates.error;
  return [...rosters.map((person) => person.playerId).filter(Boolean), ...linkYouthSelections({ rosters, players: candidates.data || [], callups, clubs, now }).keys()];
}

export async function loadBelgianProspects(db, now = new Date()) {
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - PROSPECT_MAX_AGE - 1, now.getUTCMonth(), now.getUTCDate()));
  const [playerResult, teamResult] = await Promise.all([
    readAll(() => db.from("players").select(`${PUBLIC_PLAYER_FIELDS},league_stats:ext->league_stats,youth_stats:ext->youth_stats`).eq("active", true).is("duplicate_of", null).ilike("nationality", "%belg%").gte("birth_date", cutoff.toISOString().slice(0, 10))),
    db.from("clubs").select("id,name,national_category").eq("team_type", "national").in("national_category", ["u17", "u18", "u19", "u21"]).ilike("name", "%belg%"),
  ]);
  if (playerResult.error) throw playerResult.error;
  if (teamResult.error) throw teamResult.error;
  const teamIds = (teamResult.data || []).map((team) => team.id);
  const callupResult = teamIds.length ? await readAll(() => db.from("national_team_callups").select("id,player_id,national_team_id,active,source").eq("active", true).in("national_team_id", teamIds)) : { data: [], error: null };
  if (callupResult.error) throw callupResult.error;
  // Les listes officielles peuvent contenir un binational dont l'API ne
  // renseigne pas la nationalité belge. Charger aussi ces joueurs par ID.
  const knownIds = new Set((playerResult.data || []).map((player) => player.id));
  const levels = Object.fromEntries((teamResult.data || []).map((team) => [team.id, team.national_category]));
  const callups = (callupResult.data || []).map((row) => ({ ...row, level: levels[row.national_team_id] }));
  const rosters = officialYouthRosters(await readPublicSettings(db, ROSTER_SETTINGS));
  const rosterIds = await linkedRosterIds(db, rosters, callups, now, cutoff.toISOString().slice(0, 10));
  const missingIds = [...new Set([...callups.map((row) => row.player_id), ...rosterIds].filter((id) => id && !knownIds.has(id)))];
  const selectedPlayers = await readChunks(chunkIds(missingIds), (ids) => db.from("players").select(`${PUBLIC_PLAYER_FIELDS},league_stats:ext->league_stats,youth_stats:ext->youth_stats`).in("id", ids).eq("active", true).is("duplicate_of", null));
  if (selectedPlayers.error) throw selectedPlayers.error;
  const players = [...(playerResult.data || []), ...(selectedPlayers.data || [])];
  // Calcul partagé par tous les visiteurs (lib/sharedProspects.js) : une lecture lourde
  // à la fois, la base passe avant.
  const playerIds = players.map((player) => player.id);
  // Petits lots : par 150 joueurs, cette lecture pouvait dépasser trois fois de suite les
  // 3 secondes accordées et annuler tout le calcul (23/12/2026).
  // Toutes les saisons : une affectation restée « active » peut être dépassée (L. Noubi).
  const membershipResult = await readChunks(chunkIds(playerIds, 60), (ids) => db.from("player_team_seasons").select("id,player_id,club_id,season_start_year,active,is_primary,joined_at,created_at,updated_at").in("player_id", ids).order("player_id"), { concurrency: 1 });
  const competitionResult = await readOverviewCompetitions(db);
  const stats = await loadPlayerStatsForPlayers(db, playerIds, { sinceSeason: currentSeasonStart(now), includeCupSheets: true, strict: true });
  // Matchs joués depuis 45 jours : le dernier donne le club actuel (prêts, transferts).
  const since = new Date(now.getTime() - 45 * 86400000).toISOString();
  const sheetResult = await readChunks(chunkIds(playerIds, 60), (ids) => db.from("match_player_stats").select("id,player_id,match_id,club_id,minutes,goals,assists,grid,matches!inner(kickoff,status,competition_id,match_lineups(club_id,formation))").in("player_id", ids).gte("matches.kickoff", since).lte("matches.kickoff", now.toISOString()), { concurrency: 1 });
  if (sheetResult.error) throw sheetResult.error;
  const sheetRows = sheetResult.data || [];
  const sheets = sheetRows.filter((row) => Number(row.minutes) > 0);
  const bench = sheetRows.filter((row) => !(Number(row.minutes) > 0) && row.matches?.status === "finished");
  if (membershipResult.error) throw membershipResult.error;
  if (competitionResult.error) throw competitionResult.error;
  const memberships = membershipResult.data || [];
  const clubIds = [...new Set([...players.flatMap((player) => [player.club_id, player.national_team_id]), ...memberships.map((row) => row.club_id), ...stats.map((row) => row.club_id), ...players.map((player) => player.league_stats?.club_id), ...sheetRows.map((row) => row.club_id)].filter(Boolean))];
  const clubResult = await readChunks(chunkIds(clubIds), (ids) => db.from("clubs").select("id,name,logo_url,team_type,parent_club_id,national_category,ext").in("id", ids));
  if (clubResult.error) throw clubResult.error;
  const clubs = Object.fromEntries((clubResult.data || []).map((club) => [club.id, club]));
  const competitions = Object.fromEntries((competitionResult.data || []).map((competition) => [competition.id, competition]));
  const prospects = selectProspects(players, clubs, stats, callups, now, memberships, competitions, sheets, rosters, bench)
    .map((item) => ({ ...item, player: { ...item.player, name: fullPlayerName(item.player) } }));
  const prospectClubIds = [...new Set(prospects.map((item) => item.club.id).filter(Boolean))];
  // Matchs des derniers buts et passes ; une lecture en échec masque seulement ce bloc.
  const latestIds = [...new Set(prospects.flatMap((item) => item.latest.map((row) => row.matchId)))];
  const latestResult = await readChunks(chunkIds(latestIds), (ids) => db.from("matches").select("id,home_club_id,away_club_id,home_score,away_score,status").in("id", ids), { concurrency: 1 });
  const latestMatches = latestResult.data || [];
  const opponentIds = [...new Set(latestMatches.flatMap((match) => [match.home_club_id, match.away_club_id]).filter((id) => id && !clubs[id]))];
  const opponents = await readChunks(chunkIds(opponentIds), (ids) => db.from("clubs").select("id,name,logo_url,team_type,ext").in("id", ids), { concurrency: 1 });
  for (const club of opponents.data || []) clubs[club.id] = club;
  const latest = latestDecisive(prospects, latestMatches, clubs);
  let matches = [];
  let matchesUnavailable = false;
  if (prospectClubIds.length) {
    const result = await db.from("matches").select(PUBLIC_MATCH_FIELDS).or(`home_club_id.in.(${prospectClubIds.join(",")}),away_club_id.in.(${prospectClubIds.join(",")})`).eq("status", "scheduled").gte("kickoff", now.toISOString()).order("kickoff", { ascending: true }).limit(80);
    matchesUnavailable = Boolean(result.error);
    matches = upcomingMatches(result.data || [], prospects);
    const missingIds = [...new Set(matches.flatMap((match) => [match.home_club_id, match.away_club_id]).filter((id) => id && !clubs[id]))];
    if (missingIds.length) {
      const missing = await readChunks(chunkIds(missingIds), (ids) => db.from("clubs").select("id,name,logo_url,team_type,ext").in("id", ids));
      if (!missing.error) for (const club of missing.data || []) clubs[club.id] = club;
    }
  }
  return { prospects, clubs, matches, matchesUnavailable, latest, unlisted: unlinkedYouth({ rosters, players, callups, clubs, now }), teams: (teamResult.data || []).map((team) => ({ id: team.id, level: team.national_category })) };
}
