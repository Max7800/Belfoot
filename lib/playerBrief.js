// « En bref » d'un Belge : quelques phrases exactes, écrites par le serveur. Les fiches se
// remplissent dans le navigateur ; un assistant (ChatGPT, Perplexity…) ou un moteur qui
// n'exécute pas la page n'y lisait que le nom et le club. Mêmes calculs que la fiche :
// club actuel, doublons de saison, chiffres du balayage. Rien de connu : rien d'écrit.
import { unstable_cache } from "next/cache";
import { publicServerClient } from "./publicServerClient";
import { readAll } from "./readAll";
import { loadPlayerStatsForPlayers } from "./publicFootballData";
import { careerStints, clubConfirmed, lastClubMatch, resolveCurrentClubId } from "./playerCareer";
import { dedupeSeasonStats, groupStatsBySeason, isCountableSeasonStat, seasonDisplay } from "./playerSeasons";
import { withLeagueStats } from "./playerSeasonWidget";
import { preferAssignedPlayerStats } from "./playerStats";
import { currentSeasonStartYear } from "./playerSnapshot";
import { isNationalSelectionClub } from "./nationalities";
import { nationalityList } from "./playerIdentity";
import { fullPlayerName } from "./officialNames";
import { frenchNationName } from "./frenchNations";
import { positionLabel } from "./positions";
import { playerAge } from "./playerAge";

const many = (count, one, several = `${one}s`) => `${count.toLocaleString("fr-BE")} ${count > 1 ? several : one}`;
const list = (items) => items.length > 1 ? `${items.slice(0, -1).join(", ")} et ${items.at(-1)}` : items[0] || "";
const must = async (query) => { const { data, error } = await query; if (error) throw error; return data; };

export function buildPlayerBrief({ player, club, confirmed, rows, competitions, clubs, stints }, now = new Date()) {
  const name = fullPlayerName(player);
  const age = player.birth_date ? playerAge(player, now) : null;
  const born = player.birth_date ? new Date(`${player.birth_date}T12:00:00Z`).toLocaleDateString("fr-BE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" }) : null;
  const nations = nationalityList(player.nationality).map(frenchNationName).filter((nation) => nation && nation !== "Belgique");
  const role = positionLabel(player.position)?.toLowerCase();
  const sentences = [`${name} est un ${role || "footballeur"} belge${age ? ` de ${age} ans, né le ${born}` : ""}${nations.length ? ` (autre nationalité : ${list(nations)})` : ""}.`];
  const country = frenchNationName(club?.ext?.country);
  if (club) sentences.push(`${confirmed ? "Club actuel" : "Dernier club connu"} : ${club.name}${country ? ` (${country})` : ""}.`);

  const year = currentSeasonStartYear(now);
  const season = groupStatsBySeason(rows, competitions).find((item) => item.year === year);
  const own = season ? seasonDisplay(season.rows, clubs).clubRows.filter((row) => isCountableSeasonStat(row, competitions)) : [];
  if (own.length) {
    const sum = (key) => own.reduce((total, row) => total + (Number(row[key]) || 0), 0);
    const figures = (goals, assists) => `${many(goals, "but")} et ${many(assists, "passe décisive", "passes décisives")}`;
    sentences.push(`Saison ${year}-${year + 1} en club : ${many(sum("appearances"), "match", "matchs")} joués, ${many(sum("minutes"), "minute")}, ${figures(sum("goals"), sum("assists"))}.`.replace("1 match joués", "1 match joué"));
    const leagues = own.filter((row) => competitions[row.competition_id]?.name && Number(row.appearances) > 0).slice(0, 4)
      .map((row) => `${competitions[row.competition_id].name} (${many(Number(row.appearances), "match", "matchs")}, ${many(Number(row.goals) || 0, "but")})`);
    if (leagues.length > 1) sentences.push(`Par compétition : ${list(leagues)}.`);
  }
  return { sentences, previous: stints.filter((stint) => stint.club_id !== club?.id && clubs[stint.club_id]?.name).slice(0, 5).map((stint) => ({ href: `/clubs/${stint.club_id}`, label: clubs[stint.club_id].name })) };
}

export async function loadPlayerBrief(db, id, now = new Date()) {
  const player = await must(db.from("players").select("id,name,first_name,position,nationality,birth_date,age,club_id,national_team_id,ext").eq("id", id).maybeSingle());
  if (!player || !/belg/i.test(player.nationality || "")) return null;
  const since = new Date(now.getTime() - 60 * 86400000).toISOString();
  const [memberships, sheets, stats] = [
    (await readAll(() => db.from("player_team_seasons").select("id,player_id,club_id,season,season_start_year,active,is_primary,joined_at,created_at").eq("player_id", id))),
    (await readAll(() => db.from("match_player_stats").select("id,player_id,match_id,club_id,minutes,matches!inner(kickoff)").eq("player_id", id).gte("matches.kickoff", since))),
    await loadPlayerStatsForPlayers(db, [id], { sinceSeason: currentSeasonStartYear(now), includeCupSheets: true, strict: true }),
  ];
  if (memberships.error || sheets.error) throw memberships.error || sheets.error;
  const league = player.ext?.league_stats;
  const clubIds = [...new Set([player.club_id, player.national_team_id, league?.club_id, ...memberships.data.map((row) => row.club_id), ...sheets.data.map((row) => row.club_id), ...stats.map((row) => row.club_id)].filter(Boolean))];
  const competitionIds = [...new Set(stats.map((row) => row.competition_id).filter(Boolean))];
  const clubRows = clubIds.length ? await must(db.from("clubs").select("id,name,team_type,parent_club_id,national_category,ext").in("id", clubIds)) : [];
  const competitionRows = competitionIds.length ? await must(db.from("competitions").select("id,name,external_id,competition_scope,competition_type,ext").in("id", competitionIds)) : [];
  // Phrases écrites au masculin : pas pour une joueuse.
  if (clubRows.some((club) => club.team_type === "women" || /women|f[eé]min|flames|\bW$/i.test(`${club.national_category || ""} ${club.name}`))) return null;
  const clubs = Object.fromEntries(clubRows.map((row) => [row.id, row]));
  const lastMatch = lastClubMatch(sheets.data, Object.fromEntries(sheets.data.map((row) => [row.match_id, row.matches])), { clubsById: clubs, nationality: player.nationality, now });
  const currentClubId = resolveCurrentClubId({ player, memberships: memberships.data, clubsById: clubs, lastMatch, now });
  // Sans aucun club, la fiche est souvent celle d'une joueuse des Red Flames : rien d'écrit.
  if (!currentClubId) return null;
  const known = withLeagueStats(preferAssignedPlayerStats(stats), player, Object.fromEntries(competitionRows.map((row) => [row.id, row])));
  const own = memberships.data.filter((row) => row.club_id && !isNationalSelectionClub(clubs[row.club_id], player.nationality));
  return buildPlayerBrief({ player, club: clubs[currentClubId] || null, confirmed: clubConfirmed({ player, memberships: memberships.data, currentClubId, lastMatch, now }),
    rows: dedupeSeasonStats(known.stats, known.competitions), competitions: known.competitions, clubs, stints: careerStints(own, currentClubId) }, now);
}

// Une lecture par joueur et par demi-journée, quel que soit le nombre de robots.
const cachedBrief = unstable_cache((id) => loadPlayerBrief(publicServerClient(), id), ["joueur-en-bref-v2"], { revalidate: 43200 });
export const readPlayerBrief = (id) => cachedBrief(id).catch((error) => { console.error("En bref indisponible", error?.message || error); return null; });
