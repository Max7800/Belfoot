"use client";

import Link from "next/link";
import { ArrowLeft, CalendarDays, ChevronDown, Clock3, MapPin, Pencil, RefreshCw, Save, Shield, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { readAll } from "@/lib/readAll";
import { loadGoalEventsForMatches, loadMatchesByIds } from "@/lib/publicFootballData";
import { confirmationText, launchJob } from "@/lib/adminJobs";
import { useLabels } from "@/lib/labels";
import FirstPaint from "@/components/FirstPaint";
import DiscussButton from "@/components/forum/DiscussButton";
import BackButton from "@/components/BackButton";
import { playerAge } from "@/lib/playerAge";
import { birthPlaceLabel } from "@/lib/frenchPlaces";
import { preferAssignedPlayerStats } from "@/lib/playerStats";
import { finishedPlayerPerformances, reconcileAbroadSeasonStats } from "@/lib/abroadSeasonReconciliation";
import { applyFinalPlayerMatch, finalMatchStatVersion, finalMatchTeamIds, hasFinalPlayerStats, playerMatchToRefresh, reconcileFinalPlayerStats } from "@/lib/finalMatchSeasonStats";
import { resolvePlayerCountry, resolvePlayerLeague } from "@/lib/playerSnapshot";
import { competitionHrefs } from "@/lib/competitionLinks";
import { NATIONAL_TEAM_CATALOG, isNationalSelectionClub, nationalityBadges, ratingTone } from "@/lib/nationalities";
import { performanceDisplay } from "@/lib/playerPerformanceDisplay";
import { useAuth } from "@/lib/auth";
import AdminHint from "@/components/AdminHint";
import { careerStints, clubConfirmed, lastClubMatch, resolveCurrentClubId } from "@/lib/playerCareer";
import { dedupeSeasonStats, groupStatsBySeason, hasUnknownAssists, isCountableSeasonStat, isFriendlyCompetition, isWeakSeasonRow, seasonDisplay } from "@/lib/playerSeasons";
import { positionLabel } from "@/lib/positions";
import PlayerOverview, { usePlayedRole } from "@/components/football/PlayerOverview";
import { Heading, Logo, Portrait } from "@/components/football/BelgianTiles";
import { ROLE_LABELS } from "@/lib/pitchRole";
import { fullPlayerName, withFirstName } from "@/lib/officialNames";
import PlayerStatsWidget from "@/components/football/PlayerStatsWidget";
import YouthSeason from "@/components/football/YouthSeason";
import { withLeagueStats } from "@/lib/playerSeasonWidget";
import { frenchNationName } from "@/lib/frenchNations";

const FINISHED = new Set(["finished"]);
// Dernières performances et saisons d'un club du parcours : 3 lignes, puis « voir plus » (28/10/2026).
const VISIBLE_LINES = 3;
const year = (value) => Number((String(value || "").match(/\d{4}/) || [0])[0]);
const matchTime = (match) => match?.kickoff ? new Date(match.kickoff).getTime() : 0;
const matchSeasonYear = (match) => {
  const date = match?.kickoff ? new Date(match.kickoff) : null;
  if (!date || Number.isNaN(date.getTime())) return 0;
  return date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
};

function total(rows, key) {
  return rows.reduce((sum, row) => sum + (Number(row[key]) || 0), 0);
}

function ClubMark({ club, size = "h-7 w-7" }) {
  return club?.logo_url
    ? <img src={club.logo_url} className={`${size} shrink-0 object-contain`} alt="" />
    : <span className={`${size} flex shrink-0 items-center justify-center rounded-lg bg-white/[0.06]`}><Shield className="h-4 w-4 text-muted" /></span>;
}

// Nom de compétition : lien vers sa page Belfoot si elle existe (lib/competitionLinks.js), sinon texte.
function CompetitionName({ competition, href, fallback, className = "" }) {
  const label = competition?.name || fallback;
  return href ? <Link prefetch={false} href={href} className={`${className} relative z-10 transition hover:text-accent hover:underline`}>{label}</Link> : <span className={className}>{label}</span>;
}

function MatchCard({ match, clubs, competitions, competitionLinks = {}, playerTeamIds = [] }) {
  const home = clubs[match.home_club_id];
  const away = clubs[match.away_club_id];
  const playerIsHome = playerTeamIds.includes(match.home_club_id);
  const played = FINISHED.has(match.status);
  const date = match.kickoff ? new Date(match.kickoff) : null;
  const competition = competitions[match.competition_id];
  return (
    <div className="group relative block w-full overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-br from-surface via-surface/80 to-bg/55 transition hover:-translate-y-0.5 hover:border-accent/40">
      <Link prefetch={false} href={`/matchs/${match.id}`} aria-label={`Voir le match ${home?.name || "À confirmer"} – ${away?.name || "À confirmer"}`} className="absolute inset-0 z-[5] rounded-2xl" />
      <div className="flex items-center justify-between gap-3 border-b border-line/10 bg-white/[0.025] px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
        <span>{date ? date.toLocaleDateString("fr-BE", { weekday: "short", day: "numeric", month: "short" }) : "Date à confirmer"}</span>
        <CompetitionName competition={competition} href={competition ? competitionLinks[String(match.competition_id)] : null} fallback="Match" className="max-w-[45%] truncate text-right" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-3">
        <div className={`min-w-0 text-center ${playerIsHome ? "text-content" : "text-muted"}`}><ClubMark club={home} size="mx-auto h-10 w-10" /><div className="mt-1 truncate text-[11px] font-black">{home?.name || "À confirmer"}</div></div>
        <div className="text-center"><div className="rounded-xl border border-line/10 bg-bg/70 px-2.5 py-1.5 text-sm font-black tabular-nums">{played ? `${match.home_score ?? "–"} : ${match.away_score ?? "–"}` : (date ? date.toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" }) : "VS")}</div><div className="mt-1 text-[9px] font-bold uppercase tracking-wider text-muted">{playerIsHome ? "Domicile" : "Extérieur"}</div></div>
        <div className={`min-w-0 text-center ${!playerIsHome ? "text-content" : "text-muted"}`}><ClubMark club={away} size="mx-auto h-10 w-10" /><div className="mt-1 truncate text-[11px] font-black">{away?.name || "À confirmer"}</div></div>
      </div>
    </div>
  );
}

// Toutes ses saisons d'un coup d'œil (lib/playerSeasons.js) : une ligne par saison, la barre
// montre son temps de jeu par rapport à sa saison la plus pleine. Une ligne s'ouvre sur ses
// compétitions.
const SEASON_COLUMNS = "grid grid-cols-[minmax(0,1fr)_repeat(3,2rem)_2.9rem] items-center gap-x-1.5 sm:grid-cols-[minmax(0,1fr)_repeat(5,3.2rem)_3.4rem]";
const ratingText = (value) => Number(value) > 0 ? Number(value).toLocaleString("fr-BE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : null;

function SeasonFigures({ row, strong = false }) {
  const rating = ratingText(row.rating);
  const Cell = strong ? "b" : "span";
  const unknown = row.falseMatches || row.matchesUnknown;
  return <><Cell>{unknown ? "–" : row.appearances ?? 0}</Cell><span className="hidden sm:block">{unknown ? "–" : row.lineups ?? 0}</span><span className="hidden sm:block">{Number(row.minutes || 0).toLocaleString("fr-BE")}</span><Cell>{row.goals ?? 0}</Cell><Cell>{row.assistsUnknown ? "–" : row.assists ?? 0}</Cell>
    <span>{rating ? <b className={`inline-flex min-w-[2.4rem] justify-center rounded-md px-1 py-0.5 text-xs ${ratingTone(row.rating)}`}>{rating}</b> : "–"}</span></>;
}

function SeasonStats({ stats, competitions, clubs, competitionLinks = {} }) {
  const seasons = useMemo(() => groupStatsBySeason(stats, competitions), [stats, competitions]);
  const [open, setOpen] = useState(() => new Set());
  const toggle = (year) => setOpen((current) => { const next = new Set(current); if (next.has(year)) next.delete(year); else next.add(year); return next; });
  if (!seasons.length) return <p className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-5 text-sm text-muted">Pas encore de statistiques de saison.</p>;
  const fullest = Math.max(...seasons.map(({ totals }) => totals.minutes), 1);
  const career = seasons.reduce((sum, { totals }) => { for (const key of ["appearances", "lineups", "minutes", "goals", "assists"]) sum[key] = (sum[key] || 0) + totals[key]; return sum; }, {});
  const competitionName = (stat) => <CompetitionName competition={competitions[stat.competition_id]} href={competitions[stat.competition_id] ? competitionLinks[String(stat.competition_id)] : null} fallback="Non attribuée" />;
  // Copie d'une autre saison : le texte entier, jamais les chiffres faux.
  const competitionRow = (stat) => stat.copiedFrom ? <div key={stat.id} className="flex items-center gap-2 py-2 text-[13px]"><Logo url={competitions[stat.competition_id]?.logo_url} className="h-5 w-5" /><span className="min-w-0"><span className="block font-semibold">{competitionName(stat)}</span><span className="block text-[11px] leading-4 text-muted">{[clubs[stat.club_id]?.name, `à vérifier : la source répète les chiffres de ${stat.copiedFrom.replace("-", "\u2011")}`].filter(Boolean).join(" · ")}</span></span></div> : <div key={stat.id} className={`${SEASON_COLUMNS} py-2 text-right text-[13px] tabular-nums ${stat.duplicateOf || isFriendlyCompetition(competitions[stat.competition_id]) ? "opacity-50" : ""}`}>
    <span className="flex min-w-0 items-center gap-2 text-left"><Logo url={competitions[stat.competition_id]?.logo_url} className="h-5 w-5" /><span className="min-w-0"><span className="block truncate font-semibold">{competitionName(stat)}</span><span className="block truncate text-[11px] text-muted">{[clubs[stat.club_id]?.name, stat.falseMatches && !stat.duplicateOf && "matchs à vérifier", Number(stat.yellow) > 0 && `${stat.yellow} jaune${stat.yellow > 1 ? "s" : ""}`, Number(stat.red) > 0 && `${stat.red} rouge${stat.red > 1 ? "s" : ""}`, stat.duplicateOf && "doublon probable de la source, non compté", isFriendlyCompetition(competitions[stat.competition_id]) && "amical, non compté"].filter(Boolean).join(" · ")}</span></span></span>
    <SeasonFigures row={{ ...stat, assistsUnknown: hasUnknownAssists(stat, competitions[stat.competition_id]) }} />
  </div>;
  return <div className="overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/60">
    <div aria-hidden="true" className={`${SEASON_COLUMNS} border-b border-line/10 px-3.5 py-2.5 text-right text-[11px] text-muted sm:px-4`}><span className="text-left">Saison</span><span>M<span className="hidden sm:inline">atchs</span></span><span className="hidden sm:block">Titulaire</span><span className="hidden sm:block">Minutes</span><span>B<span className="hidden sm:inline">uts</span></span><span>P<span className="hidden sm:inline">asses</span></span><span>Note</span></div>
    <ul className="divide-y divide-line/10">{seasons.map((season) => {
      const expanded = open.has(season.year);
      const display = seasonDisplay(season.rows, clubs);
      const { totals } = season;
      return <li key={season.year}>
        <button type="button" onClick={() => toggle(season.year)} aria-expanded={expanded} aria-label={`${season.label}, ${display.clubIds.map((id) => clubs[id]?.name).filter(Boolean).join(" et ") || "sélection"} : ${totals.matchesUnknown ? "nombre de matchs à vérifier" : `${totals.appearances} matchs`}, ${totals.goals} buts, ${totals.assistsUnknown ? "passes décisives inconnues" : `${totals.assists} passes décisives`}${season.unverified ? ", chiffres en partie à vérifier" : ""}. ${expanded ? "Refermer" : "Voir les compétitions"}`} className="block w-full px-3.5 py-3 text-left transition hover:bg-line/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-4">
          <span className={`${SEASON_COLUMNS} text-right text-sm tabular-nums`}>
            <span className="flex min-w-0 items-center gap-2 text-left"><ChevronDown aria-hidden className={`h-4 w-4 shrink-0 text-muted transition ${expanded ? "rotate-180" : ""}`} /><span className="min-w-0"><b className="block">{season.label}</b><span className="flex min-w-0 items-center gap-1 text-[11px] text-muted">{display.clubIds.slice(0, 2).map((id) => <Logo key={id} url={clubs[id]?.logo_url} className="h-3.5 w-3.5" />)}<span className="truncate">{display.clubIds.map((id) => clubs[id]?.name).filter(Boolean).join(", ") || "Sélection"}</span></span>{season.unverified && <span className="block text-[11px] font-semibold text-amber-500">À vérifier</span>}</span></span>
            {season.unverified && !totals.appearances && !totals.minutes ? <span className="col-span-4 text-muted sm:col-span-6">–</span> : <SeasonFigures row={totals} strong />}
          </span>
          {totals.minutes > 0 && <span aria-hidden className="mt-2 block h-1 overflow-hidden rounded-full bg-line/[0.07]"><span className="block h-full rounded-full bg-accent/70" style={{ width: `${Math.max(1.5, (totals.minutes / fullest) * 100)}%` }} /></span>}
        </button>
        {expanded && <div className="border-t border-line/10 bg-bg/30 px-3.5 py-1.5 sm:px-4">
          {display.clubRows.map(competitionRow)}
          {display.nationalRows.length > 0 && <><p className="pb-0.5 pt-2 text-[11px] font-bold text-sky-500">Sélection</p>{display.nationalRows.map(competitionRow)}</>}
          {totals.minutes > 0 && <p className="py-1.5 text-[11px] text-muted sm:hidden">{totals.minutes.toLocaleString("fr-BE")} minutes{totals.matchesUnknown ? "" : `, ${totals.lineups} fois titulaire`}.</p>}
        </div>}
      </li>;
    })}</ul>
    {seasons.length > 1 && <div className={`${SEASON_COLUMNS} border-t border-line/15 bg-line/[0.04] px-3.5 py-3 text-right text-sm tabular-nums sm:px-4`}><span className="text-left"><b className="block">Total connu</b>{seasons.some((season) => season.unverified || season.totals.assistsUnknown) && <span className="block text-[11px] text-muted">{seasons.some((season) => season.unverified) ? "sans les chiffres à vérifier" : "sans les passes inconnues"}</span>}</span><SeasonFigures row={career} strong /></div>}
  </div>;
}

export default function PlayerPage() {
  const { id } = useParams();
  const L = useLabels();
  const { isAdmin } = useAuth();
  const [state, setState] = useState({ player: undefined, club: null, nationalTeam: null, currentClubId: null, memberships: [], stats: [], performances: [], matches: [], competitions: {}, competitionRoutes: null, clubs: {}, error: "" });
  const [refreshKey, setRefreshKey] = useState(0);
  const latestPlayerState = useRef(state);
  const [editing, setEditing] = useState(false);
  const [editor, setEditor] = useState({ primaryNationality: "", secondNationality: "", nationalTeamId: "", birthDate: "", binationalWatch: false });
  const [nationalTeams, setNationalTeams] = useState([]);
  const [adminStatus, setAdminStatus] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const [profileSection, setProfileSection] = useState("overview");
  const [showFullCareer, setShowFullCareer] = useState(false);
  const [showAllPerformances, setShowAllPerformances] = useState(false);

  useEffect(() => { let alive = true; (async () => {
    const [playerResult, membershipResult, statsResult, performancesResult, lockResult] = await Promise.all([
      supabase.from("players").select("*").eq("id", id).maybeSingle(),
      supabase.from("player_team_seasons").select("*").eq("player_id", id).order("season_start_year", { ascending: false, nullsFirst: false }),
      supabase.from("public_player_season_stats").select("*").eq("player_id", id).order("season", { ascending: false }),
      readAll(() => supabase.from("match_player_stats").select("*").eq("player_id", id)),
      readAll(() => supabase.from("player_season_stats").select("id,locked,bench:ext->substitutes->bench,entered:ext->substitutes->in").eq("player_id", id)),
    ]);
    const { data: player, error: playerError } = playerResult;
    if (playerError) throw playerError;
    if (!player) { if (alive) setState((current) => ({ ...current, player: null })); return; }

    const memberships = membershipResult.error ? [] : (membershipResult.data || []);
    // Club actuel : jamais une sélection (lib/playerCareer.js) — il faut donc
    // connaître le type des équipes des affectations avant de choisir.
    if (performancesResult.error) throw performancesResult.error;
    const sheetRows = performancesResult.data || [];
    const teamIds = [...new Set([...memberships.map((row) => row.club_id), ...sheetRows.map((row) => row.club_id), player.club_id].filter(Boolean))];
    const [{ data: teamRows }, playedMatches] = await Promise.all([
      teamIds.length ? supabase.from("clubs").select("id,name,team_type,parent_club_id,national_category,ext").in("id", teamIds) : { data: [] },
      loadMatchesByIds(supabase, sheetRows.map((row) => row.match_id)),
    ]);
    const teamsById = Object.fromEntries((teamRows || []).map((row) => [row.id, row]));
    const lastMatch = lastClubMatch(sheetRows, Object.fromEntries(playedMatches.map((match) => [match.id, match])), { clubsById: teamsById, nationality: player.nationality });
    const currentClubId = resolveCurrentClubId({ player, memberships, clubsById: teamsById, lastMatch });
    const relevantTeamIds = [...new Set([currentClubId, player.national_team_id].filter(Boolean))];

    const [clubResult, nationalTeamResult, clubMatchesResult] = await Promise.all([
      currentClubId ? supabase.from("clubs").select("id,name,logo_url,city,team_type,parent_club_id,national_category,ext").eq("id", currentClubId).maybeSingle() : Promise.resolve({ data: null }),
      player.national_team_id ? supabase.from("clubs").select("id,name,short_name,logo_url,team_type,national_category").eq("id", player.national_team_id).maybeSingle() : Promise.resolve({ data: null }),
      relevantTeamIds.length ? supabase.from("matches").select("id,source,external_id,competition_id,season_id,home_club_id,away_club_id,home_score,away_score,kickoff,status,ext,player_stats_synced_at,lineups_synced_at,events_synced_at").or(`home_club_id.in.(${relevantTeamIds.join(",")}),away_club_id.in.(${relevantTeamIds.join(",")})`).order("kickoff", { ascending: false }).limit(120) : Promise.resolve({ data: [] }),
    ]);
    if (statsResult.error) throw statsResult.error;
    if (clubMatchesResult.error) throw clubMatchesResult.error;

    const statsRows = preferAssignedPlayerStats(statsResult.data || []);
    const matchesById = new Map([...playedMatches, ...(clubMatchesResult.data || [])].map((match) => [match.id, match]));
    const matches = [...matchesById.values()];
    const clubIds = [...new Set([...matches.flatMap((match) => [match.home_club_id, match.away_club_id]), ...memberships.map((row) => row.club_id), ...statsRows.map((row) => row.club_id), player.ext?.league_stats?.club_id, player.national_team_id].filter(Boolean))];
    const competitionIds = [...new Set([...statsRows.map((row) => row.competition_id), ...matches.map((row) => row.competition_id)].filter(Boolean))];
    const seasonIds = [...new Set(matches.map((match) => match.season_id).filter(Boolean))];
    const [clubsResult, competitionsResult, routesResult, seasonResult] = await Promise.all([
      clubIds.length ? supabase.from("clubs").select("id,name,logo_url,team_type,national_category,ext").in("id", clubIds) : Promise.resolve({ data: [] }),
      competitionIds.length ? supabase.from("competitions").select("id,name,slug,public_visible,logo_url,provider,external_id,competition_scope,competition_type,ext").in("id", competitionIds) : Promise.resolve({ data: [] }),
      competitionIds.length ? supabase.from("competitions").select("id,name,slug") : Promise.resolve({ data: [] }),
      seasonIds.length ? supabase.from("seasons").select("id,label").in("id", seasonIds) : Promise.resolve({ data: [] }),
    ]);
    if (!alive) return;
    // Chiffres du balayage : une ligne de saison de plus (championnat non importé)
    // ou une ligne remise à jour. Les verrous admin sont connus avant.
    const locks = new Map((lockResult.data || []).map((row) => [row.id, row.locked]));
    const weakRows = new Set((lockResult.data || []).filter((row) => isWeakSeasonRow(row)).map((row) => row.id));
    const withLeague = withLeagueStats(statsRows.map((row) => ({ ...row, locked: locks.get(row.id), weak: weakRows.has(row.id) })), player, Object.fromEntries((competitionsResult.data || []).map((row) => [row.id, row])));
    const performances = finishedPlayerPerformances(performancesResult.data || [], matches, player.id);
    const seasons = seasonResult.error ? [] : (seasonResult.data || []);
    const assigned = dedupeSeasonStats(withLeague.stats, withLeague.competitions).map((row) => ({ ...row, player_id: row.player_id || player.id, locked: locks.get(row.id) }));
    const latestYear = Math.max(0, ...assigned.map((row) => Number(String(row.season || "").slice(0, 4)) || 0), ...seasons.map((row) => Number(String(row.label || "").slice(0, 4)) || 0));
    const currentSeasonIds = new Set(seasons.filter((row) => Number(String(row.label || "").slice(0, 4)) === latestYear).map((row) => row.id));
    const proLeagueIds = matches.filter((match) => currentSeasonIds.has(match.season_id) && String(withLeague.competitions[match.competition_id]?.external_id) === "144" && match.status === "finished" && match.events_synced_at && match.player_stats_synced_at).map((match) => match.id);
    const ownMatches = new Set((performancesResult.data || []).map((row) => row.match_id));
    const scoringEvents = await loadGoalEventsForMatches(supabase, proLeagueIds.filter((matchId) => ownMatches.has(matchId))).catch(() => []);
    if (!alive) return;
    const finalStats = lockResult.error ? assigned : reconcileFinalPlayerStats({ stats: assigned, player, competitions: withLeague.competitions, seasons, matches, performances: performancesResult.data || [], events: scoringEvents });
    const reconciled = lockResult.error ? finalStats : reconcileAbroadSeasonStats({ stats: finalStats, player, competitions: withLeague.competitions, seasons, matches, performances });
    setState({
      player,
      // Aucune preuve de cette saison : le club affiché est le dernier connu, pas l'actuel.
      clubConfirmed: clubConfirmed({ player, memberships, currentClubId, lastMatch }),
      club: clubResult.data || null,
      nationalTeam: nationalTeamResult.data || null,
      currentClubId,
      memberships,
      // Doublons de la source écartés ou marqués une fois pour toute la fiche (lib/playerSeasons.js).
      stats: reconciled,
      baseStats: assigned,
      rawPerformances: performancesResult.data || [],
      scoringEvents,
      seasonLocksUnavailable: Boolean(lockResult.error),
      performances,
      seasonLabels: Object.fromEntries(seasons.map((season) => [season.id, season.label])),
      matches,
      clubs: Object.fromEntries((clubsResult.data || []).map((row) => [row.id, row])),
      competitions: withLeague.competitions,
      // Indisponible (erreur) : liens par identifiant, toujours exacts.
      competitionRoutes: routesResult.error ? null : (routesResult.data || []),
      error: "",
    });
  })().catch((error) => alive && setState((current) => ({ ...current, player: null, error: error.message || String(error) }))); return () => { alive = false; }; }, [id, refreshKey]);

  useEffect(() => { latestPlayerState.current = state; }, [state]);
  const watchedTeamsKey = finalMatchTeamIds(state).sort().join(",");
  const watchedPlayer = state.player?.id;
  useEffect(() => {
    if (!watchedTeamsKey || !watchedPlayer || watchedPlayer !== id) return;
    const watchedTeams = watchedTeamsKey.split(",");
    let alive = true;
    const pending = new Map();
    const onMatch = async ({ new: update }) => {
      const snapshot = latestPlayerState.current;
      if (snapshot.player?.id !== watchedPlayer) return;
      const match = playerMatchToRefresh(snapshot, update);
      if (!match) return;
      const version = finalMatchStatVersion(match);
      if (pending.get(match.id) === version) return;
      pending.set(match.id, version);
      try {
        const result = hasFinalPlayerStats(match) ? await readAll(() => supabase.from("match_player_stats").select("*").eq("match_id", match.id).eq("player_id", watchedPlayer)) : { data: [], error: null };
        if (result.error) throw result.error;
        const needEvents = String(snapshot.competitions[match.competition_id]?.external_id) === "144" && match.events_synced_at && result.data?.length;
        const events = needEvents ? await loadGoalEventsForMatches(supabase, [match.id]) : [];
        if (!alive || pending.get(match.id) !== version) return;
        setState((current) => current.player?.id === watchedPlayer ? applyFinalPlayerMatch(current, match, result.data || [], events) : current);
      } catch { /* ne pas remplacer une feuille correcte sur une erreur réseau */ }
      finally { if (pending.get(match.id) === version) pending.delete(match.id); }
    };
    const channel = supabase.channel(`player-final-matches-${watchedPlayer}-${watchedTeamsKey}`);
    for (const teamId of watchedTeams) for (const field of ["home_club_id", "away_club_id"]) {
      channel.on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `${field}=eq.${teamId}` }, onMatch);
    }
    channel.subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [watchedTeamsKey, watchedPlayer, id, refreshKey]);

  const competitionLinks = useMemo(() => competitionHrefs(state.competitions, state.competitionRoutes), [state.competitions, state.competitionRoutes]);
  const view = useMemo(() => {
    const latestSeason = Math.max(0, ...state.stats.map((row) => year(row.season)), ...state.memberships.map((row) => Number(row.season_start_year) || year(row.season)));
    // Doublon probable de la source (même championnat, deux clubs) : hors des chiffres de la saison.
    const latestStats = (latestSeason ? state.stats.filter((row) => year(row.season) === latestSeason) : state.stats).filter((row) => !row.duplicateOf);
    const clubLatestStats = latestStats.filter((row) => isCountableSeasonStat(row, state.competitions) && !isNationalSelectionClub(state.clubs[row.club_id], state.player?.nationality));
    const matchMap = Object.fromEntries(state.matches.map((match) => [match.id, match]));
    const campaignYear = (match) => year(state.seasonLabels?.[match.season_id]) || matchSeasonYear(match);
    const primaryStat = [...clubLatestStats]
      .filter((row) => row.competition_id)
      .sort((a, b) => (Number(b.appearances) || 0) - (Number(a.appearances) || 0))[0];
    const performanceCompetitionCounts = state.performances.reduce((counts, performance) => {
      const competitionId = matchMap[performance.match_id]?.competition_id;
      if (competitionId) counts[competitionId] = (counts[competitionId] || 0) + 1;
      return counts;
    }, {});
    const primaryCompetitionId = primaryStat?.competition_id
      || Object.entries(performanceCompetitionCounts).sort((a, b) => b[1] - a[1])[0]?.[0]
      || null;
    const seasonPerformances = state.performances.filter((performance) => {
      const match = matchMap[performance.match_id];
      return match
        && (!latestSeason || campaignYear(match) === latestSeason)
        && (!primaryCompetitionId || String(match.competition_id) === String(primaryCompetitionId));
    });
    const performanceRatings = seasonPerformances.map((row) => Number(row.rating)).filter((value) => value > 0);
    const ratedStats = clubLatestStats
      .filter((row) => !primaryCompetitionId || String(row.competition_id) === String(primaryCompetitionId))
      .map((row) => ({ rating: Number(row.rating), weight: Math.max(1, Number(row.appearances) || 0) }))
      .filter((row) => row.rating > 0);
    const fallbackRatingWeight = ratedStats.reduce((sum, row) => sum + row.weight, 0);
    const fallbackRating = fallbackRatingWeight
      ? ratedStats.reduce((sum, row) => sum + row.rating * row.weight, 0) / fallbackRatingWeight
      : null;
    const totals = {
      appearances: total(clubLatestStats, "appearances"), minutes: total(clubLatestStats, "minutes"), goals: total(clubLatestStats, "goals"), assists: total(clubLatestStats, "assists"),
      rating: fallbackRating ?? (performanceRatings.length ? performanceRatings.reduce((sum, value) => sum + value, 0) / performanceRatings.length : null),
    };
    const now = Date.now();
    const upcoming = state.matches.filter((match) => match.kickoff && !FINISHED.has(match.status) && matchTime(match) >= now).sort((a, b) => matchTime(a) - matchTime(b)).slice(0, 3);
    const performanceRows = state.performances.map((performance) => ({ performance, match: matchMap[performance.match_id] })).filter((row) => row.match).sort((a, b) => matchTime(b.match) - matchTime(a.match)).slice(0, 20);
    const clubMemberships = state.memberships.filter((membership) => !isNationalSelectionClub(state.clubs[membership.club_id], state.player?.nationality));
    const international = state.stats.reduce((summary, row) => {
      const club = state.clubs[row.club_id];
      if (!isNationalSelectionClub(club, state.player?.nationality)) return summary;
      const marker = `${club?.national_category || ""} ${club?.name || ""}`.toLowerCase();
      const appearances = Number(row.appearances) || 0;
      if (/\bu[ -]?21\b/.test(marker)) summary.u21 += appearances;
      else if (/\bu[ -]?(?:17|18|19|20|22|23)\b|youth|jeune/.test(marker)) summary.youth += appearances;
      else summary.senior += appearances;
      return summary;
    }, { senior: 0, u21: 0, youth: 0 });
    // Pays affiché : pays du club actuel, sinon instantané valide, sinon pays du
    // championnat national — jamais « World » écrit par une coupe d'Europe.
    const league = resolvePlayerLeague({ player: { ...(state.player || {}), club_id: state.currentClubId || state.player?.club_id }, statRows: state.stats, competitionsById: state.competitions });
    const country = resolvePlayerCountry({ player: state.player, club: state.club, league: league.competition });
    const latestPerformances = state.performances.filter((performance) => {
      const match = matchMap[performance.match_id];
      return match && (!latestSeason || campaignYear(match) === latestSeason);
    });
    const seasonLabel = latestSeason ? `${latestSeason}-${latestSeason + 1}` : null;
    return { latestSeason, seasonLabel, latestStats, clubStats: clubLatestStats, latestPerformances, totals, matchSheetFloor: clubLatestStats.some((row) => row.matchSheetFloor), country, upcoming, performanceRows, clubMemberships, careerStints: careerStints(clubMemberships, state.clubConfirmed === false ? null : state.currentClubId), international, primaryCompetitionId, primarySeason: primaryStat?.season || (latestSeason ? `${latestSeason}-${latestSeason + 1}` : "2026-2027"), ratingCompetition: state.competitions[primaryCompetitionId]?.name || "Compétition principale" };
  }, [state]);

  const openEditor = async () => {
    const values = String(state.player?.nationality || "").split(/[,;/|]/).map((value) => value.trim()).filter(Boolean);
    setEditor({
      primaryNationality: values[0] || "",
      secondNationality: values.slice(1).join(", "),
      nationalTeamId: state.player?.national_team_id || "",
      birthDate: String(state.player?.birth_date || "").slice(0, 10),
      binationalWatch: state.player?.ext?.binational_watch === true,
    });
    setAdminStatus(""); setEditing(true);
    if (!nationalTeams.length) {
      const { data } = await supabase.from("clubs").select("id,name,logo_url,national_category").eq("team_type", "national").order("name");
      const stored = data || [];
      const storedNames = new Set(stored.map((team) => String(team.name || "").toLocaleLowerCase("fr")));
      setNationalTeams([
        ...stored.map((team) => ({ ...team, value: team.id, stored: true })),
        ...NATIONAL_TEAM_CATALOG.filter((team) => !storedNames.has(team.name.toLocaleLowerCase("fr"))).map((team) => ({ ...team, id: `catalog:${team.code}`, value: `catalog:${team.code}`, national_category: "senior", stored: false })),
      ].sort((a, b) => a.name.localeCompare(b.name, "fr")));
    }
  };

  const saveEditorialIdentity = async () => {
    setAdminBusy(true); setAdminStatus("");
    const nationality = [editor.primaryNationality.trim(), editor.secondNationality.trim()].filter(Boolean).join(", ");
    const birthDate = editor.birthDate.trim();
    if (birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) { setAdminBusy(false); setAdminStatus("Erreur : date de naissance attendue au format AAAA-MM-JJ."); return; }
    // Marqueurs éditoriaux : les synchronisations ne remplacent plus ces valeurs.
    // Vider la date rend sa mise à jour au provider (la valeur connue est gardée).
    const ext = { ...(state.player?.ext || {}), editorial_nationality: true, editorial_birth_date: Boolean(birthDate), binational_watch: editor.binationalWatch };
    let nationalTeamId = editor.nationalTeamId || null;
    if (nationalTeamId?.startsWith("catalog:")) {
      const code = nationalTeamId.slice("catalog:".length);
      const catalogTeam = NATIONAL_TEAM_CATALOG.find((team) => team.code === code);
      if (!catalogTeam) { setAdminBusy(false); setAdminStatus("Erreur : sélection inconnue."); return; }
      const { data: existingTeam, error: lookupError } = await supabase.from("clubs").select("id").eq("team_type", "national").ilike("name", catalogTeam.name).limit(1).maybeSingle();
      if (lookupError) { setAdminBusy(false); setAdminStatus(`Erreur : ${lookupError.message}`); return; }
      if (existingTeam?.id) nationalTeamId = existingTeam.id;
      else {
        const { data: createdTeam, error: createError } = await supabase.from("clubs").insert({
          name: catalogTeam.name,
          short_name: catalogTeam.name,
          logo_url: catalogTeam.flagUrl,
          team_type: "national",
          national_category: "senior",
          national_gender: "men",
          source: "manual",
          locked: true,
          ext: { country_code: catalogTeam.code, catalog_only: true },
        }).select("id").single();
        if (createError) { setAdminBusy(false); setAdminStatus(`Erreur : ${createError.message}`); return; }
        nationalTeamId = createdTeam.id;
      }
    }
    const { error } = await supabase.from("players").update({
      nationality: nationality || null,
      national_team_id: nationalTeamId,
      national_team_locked: true,
      ...(birthDate ? { birth_date: birthDate } : {}),
      // Un binational classé « à suivre » entre dans le suivi Belfoot ; décocher
      // ne retire pas le suivi (choix séparé, modifiable dans Joueurs).
      ...(editor.binationalWatch ? { tracked: true } : {}),
      ext,
    }).eq("id", id);
    setAdminBusy(false);
    if (error) { setAdminStatus(`Erreur : ${error.message}`); return; }
    setEditing(false); setAdminStatus("Identité sportive enregistrée et protégée des synchronisations.");
    setRefreshKey((value) => value + 1);
  };

  const refreshCareer = async () => {
    if (!view.primaryCompetitionId) { setAdminStatus("Impossible de déterminer la compétition de référence de ce joueur."); return; }
    setAdminBusy(true);
    try {
      const payload = { key: "football.player-careers", competitionId: view.primaryCompetitionId, playerId: id, season: view.primarySeason, includeCareerStats: true, batchSize: 1, requestLimit: 2 };
      const outcome = await launchJob(payload, {
        onStatus: setAdminStatus,
        confirm: (preflight) => window.confirm(confirmationText(`Rafraîchir la carrière et toutes les compétitions jouées par ${state.player.name} en ${view.primarySeason} ?`, preflight)),
      });
      if (outcome.cancelled) return;
      setAdminStatus(outcome.result.detail || "Carrière actualisée.");
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setAdminStatus(`Erreur : ${error.message}`);
    } finally {
      setAdminBusy(false);
    }
  };

  const played = usePlayedRole({ player: state.player, performances: view.latestPerformances, clubs: state.clubs });

  if (state.player === undefined) return <FirstPaint fallback={<div className="space-y-4"><div className="h-7 w-40 animate-pulse rounded bg-surface" /><div className="h-52 animate-pulse rounded-3xl bg-surface" /></div>} />;
  if (state.player === null) return <div><BackButton fallback="/belges-a-l-etranger" className="mb-5" /><p className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-300">{state.error || "Joueur introuvable."}</p></div>;
  const p = state.player;
  const position = ROLE_LABELS[played.role] || positionLabel(p.position);
  // Prénom connu de la fiche, sinon lu sur ses feuilles de match.
  const name = p.first_name ? fullPlayerName(p) : withFirstName(p.name, state.performances.map((row) => row.player_name));
  const goalkeeper = /^(g|gk|goalkeeper|gardien)$/i.test(String(p.position || "").trim());
  const currentAge = playerAge(p);
  const birthPlace = birthPlaceLabel(p.ext?.birth);
  const nationalities = nationalityBadges([p.nationality, ...(Array.isArray(p.ext?.nationalities) ? p.ext.nationalities : [])]);

  return (
    <div className="mx-auto max-w-5xl">
      <header className="relative overflow-hidden rounded-3xl border border-line/10 bg-gradient-to-br from-surface via-surface2/80 to-bg p-5 text-content shadow-[0_24px_70px_-45px_rgba(0,0,0,0.95)] sm:p-7">
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] [background-size:38px_38px]" />
        <div className="relative lg:grid lg:grid-cols-[1.25fr_1fr] lg:items-center lg:gap-6">
          <div className="min-w-0">
            <div className="flex items-center gap-4"><Portrait player={{ ...p, name }} className="h-24 w-24 rounded-3xl text-3xl sm:h-28 sm:w-28" />
              <div className="min-w-0"><h1 className="break-words text-3xl font-black leading-[1.05] sm:text-4xl">{name}</h1><p className="mt-1.5 text-sm font-bold text-muted">{[position || "Joueur belge", currentAge && `${currentAge} ans`].filter(Boolean).join(", ")}</p></div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              {state.club && <Link prefetch={false} href={`/clubs/${state.club.id}`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line/10 bg-bg/50 px-3 font-bold transition hover:border-accent/40"><Logo url={state.club.logo_url} className="h-5 w-5" />{state.clubConfirmed === false && <span className="font-normal text-muted">Dernier club connu</span>}{state.club.name}{view.country && frenchNationName(view.country) !== "Belgique" && <span className="font-normal text-muted">{frenchNationName(view.country)}</span>}</Link>}
              {nationalities.length ? nationalities.map((nationality) => <span key={`${nationality.code}-${nationality.label}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line/10 bg-bg/50 px-3">{nationality.flagUrl ? <img src={nationality.flagUrl} alt="" className="h-[14px] w-[19px] rounded-[2px] object-cover" /> : <span className="text-base leading-none">{nationality.flag}</span>}{nationality.label}</span>) : <span className="text-muted">Nationalité à préciser</span>}
            </div>
            <p className="mt-3 text-xs leading-5 text-muted">{[birthPlace && `Lieu de naissance : ${birthPlace}.`, state.nationalTeam && `Sélection : ${state.nationalTeam.name}.`, (view.international.senior > 0 || view.international.u21 > 0) && `Matchs relevés : ${[view.international.senior > 0 && `${view.international.senior} en équipe A`, view.international.u21 > 0 && `${view.international.u21} en U21`].filter(Boolean).join(", ")}.`].filter(Boolean).join(" ")}</p>
          </div>
          <div className="mt-4 lg:mt-0">
            <dl className={`grid gap-1.5 text-center sm:gap-2 ${goalkeeper ? "grid-cols-3" : "grid-cols-5"}`}>{[["matchs", view.totals.appearances], ["minutes", view.totals.minutes.toLocaleString("fr-BE")], ...(goalkeeper ? [] : [[view.totals.goals > 1 ? "buts" : "but", view.totals.goals], [view.totals.assists > 1 ? "passes" : "passe", view.totals.assists]]), ["note", view.totals.rating?.toLocaleString("fr-BE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) || "–"]].map(([label, value]) => <div key={label} className="flex min-w-0 flex-col-reverse rounded-2xl border border-line/10 bg-bg/50 px-1 py-2.5"><dt className="text-[11px] text-muted">{label}</dt><dd className="text-lg font-black tabular-nums sm:text-xl">{value}</dd></div>)}</dl>
            <p className="mt-2 text-xs leading-5 text-muted">Saison {view.seasonLabel || "non précisée"}, compétitions de club.{view.totals.rating != null && ` Note : ${view.ratingCompetition}.`}</p>
          </div>
        </div>
      </header>
      {view.matchSheetFloor && <p className="mt-2 text-xs text-muted">Bilan de saison rapproché des feuilles de match disponibles. Certains chiffres représentent un minimum connu, la couverture peut être partielle.</p>}

      {isAdmin && <section className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] p-4">
        <div className="flex flex-wrap items-center gap-2"><div className="mr-auto"><div className="text-[10px] font-black uppercase tracking-[.18em] text-amber-200">Outils administrateur</div><p className="mt-1 text-xs text-muted">Corrige l’identité sportive ou actualise uniquement l’histoire de ce joueur.</p></div><button type="button" onClick={openEditor} disabled={adminBusy} className="inline-flex items-center gap-2 rounded-xl border border-line/15 bg-surface px-3 py-2 text-xs font-bold disabled:opacity-50"><Pencil className="h-3.5 w-3.5" />Modifier la fiche</button><button type="button" onClick={refreshCareer} disabled={adminBusy || !view.primaryCompetitionId} className="inline-flex items-center gap-2 rounded-xl border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs font-bold text-amber-100 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${adminBusy ? "animate-spin" : ""}`} />Carrière + stats</button></div>
        {editing && <div className="mt-4 grid gap-3 border-t border-line/10 pt-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_auto] xl:grid-cols-[1fr_1fr_1.3fr_0.9fr_auto_auto]"><label className="text-[10px] font-bold uppercase tracking-wider text-muted">Nationalité principale<input value={editor.primaryNationality} onChange={(event) => setEditor((current) => ({ ...current, primaryNationality: event.target.value }))} placeholder="Belgique" className="mt-1 block w-full rounded-lg border border-line/10 bg-surface2 px-3 py-2 text-sm normal-case tracking-normal text-content" /></label><label className="text-[10px] font-bold uppercase tracking-wider text-muted">Deuxième nationalité<input value={editor.secondNationality} onChange={(event) => setEditor((current) => ({ ...current, secondNationality: event.target.value }))} placeholder="Maroc, RD Congo, Grèce…" className="mt-1 block w-full rounded-lg border border-line/10 bg-surface2 px-3 py-2 text-sm normal-case tracking-normal text-content" /></label><label className="text-[10px] font-bold uppercase tracking-wider text-muted">Sélection représentée<select value={editor.nationalTeamId} onChange={(event) => setEditor((current) => ({ ...current, nationalTeamId: event.target.value }))} className="mt-1 block w-full rounded-lg border border-line/10 bg-surface2 px-3 py-2 text-sm normal-case tracking-normal text-content"><option value="">Aucune / à préciser</option>{nationalTeams.map((team) => <option key={team.id} value={team.value || team.id}>{team.flag || "🌍"} {team.name}{team.stored && team.national_category ? ` · ${team.national_category}` : ""}</option>)}</select></label><label className="text-[10px] font-bold uppercase tracking-wider text-muted">Date de naissance<input type="date" value={editor.birthDate} onChange={(event) => setEditor((current) => ({ ...current, birthDate: event.target.value }))} className="mt-1 block w-full rounded-lg border border-line/10 bg-surface2 px-3 py-2 text-sm normal-case tracking-normal text-content" /></label><label className="flex items-center gap-2 self-end pb-2 text-xs font-bold text-content"><input type="checkbox" checked={editor.binationalWatch} onChange={(event) => setEditor((current) => ({ ...current, binationalWatch: event.target.checked }))} className="h-4 w-4 accent-[rgb(var(--accent))]" />Belge binational à suivre</label><div className="flex items-end gap-2"><button type="button" onClick={saveEditorialIdentity} disabled={adminBusy || !editor.primaryNationality.trim()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-3 text-xs font-bold text-white disabled:opacity-50"><Save className="h-3.5 w-3.5" />Enregistrer</button><button type="button" onClick={() => setEditing(false)} disabled={adminBusy} className="inline-flex h-10 items-center rounded-lg border border-line/10 px-3 text-muted"><X className="h-4 w-4" /></button></div></div>}
        {adminStatus && <p className={`mt-3 rounded-lg border px-3 py-2 text-xs ${adminStatus.startsWith("Erreur") ? "border-red-400/25 bg-red-500/10 text-red-200" : "border-emerald-400/20 bg-emerald-500/10 text-emerald-200"}`}>{adminStatus}</p>}
      </section>}

      <nav aria-label="Sections de la fiche joueur" className="mt-5 grid grid-cols-4 gap-1.5 sm:flex sm:gap-2">
        {[["overview", "Aperçu"], ["stats", "Statistiques"], ["career", "Parcours"], ["matches", "Matchs"]].map(([key, label]) => (
          <button key={key} type="button" onClick={() => setProfileSection(key)} aria-pressed={profileSection === key} className={`min-h-10 rounded-xl border px-1 text-xs font-bold transition sm:px-4 sm:text-sm ${profileSection === key ? "border-accent/50 bg-accent/10 text-content" : "border-line/10 bg-surface text-muted hover:border-accent/50 hover:text-content"}`}>{label}</button>
        ))}
      </nav>

      {profileSection === "overview" && <div className="mt-8"><PlayerOverview player={p} name={name} played={played} performances={view.latestPerformances} performanceRows={view.performanceRows} upcoming={view.upcoming} stints={view.careerStints} clubs={state.clubs} competitions={state.competitions} onOpenCareer={() => setProfileSection("career")} /></div>}

      {profileSection === "stats" && <div className="mt-8 space-y-8">
        <PlayerStatsWidget key={p.id} title={`Saison ${view.seasonLabel || "en cours"}`} updatedAt={p.synced_at ? new Date(p.synced_at).toLocaleDateString("fr-BE", { day: "numeric", month: "long" }) : null} player={p} stats={view.clubStats} performances={view.latestPerformances} matches={state.matches} competitions={state.competitions} competitionLinks={competitionLinks} goalkeeper={goalkeeper} />
        <YouthSeason stats={p.ext?.youth_stats} />
        {state.stats.length > 0 && <section aria-labelledby="saisons"><Heading id="saisons" icon={CalendarDays} color="text-sky-400" title="Saison par saison" text="Touchez une saison pour voir ses compétitions. La barre montre son temps de jeu." /><SeasonStats stats={state.stats} competitions={state.competitions} clubs={state.clubs} competitionLinks={competitionLinks} /></section>}
      </div>}

      <div className={["stats", "overview"].includes(profileSection) ? "hidden" : "mt-5 grid grid-cols-1 gap-5"}>
        <div className="space-y-5">
          <section hidden={profileSection === "career"}><div className="mb-3 flex items-center gap-2"><CalendarDays className="h-5 w-5 text-accent" /><h2 className="text-lg font-black">Prochains matchs</h2></div>{view.upcoming.length ? <div className="space-y-3">{view.upcoming.map((match) => <MatchCard key={match.id} match={match} clubs={state.clubs} competitions={state.competitions} competitionLinks={competitionLinks} playerTeamIds={[state.currentClubId, p.national_team_id].filter(Boolean)} />)}</div> : <div className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-5 text-sm leading-6 text-muted">Aucun prochain match connu pour son club ou sa sélection.</div>}</section>
          <section hidden={profileSection === "matches"}><div className="mb-3 flex items-center gap-2"><Shield className="h-5 w-5 text-accent" /><h2 className="text-lg font-black">Parcours en club</h2></div>{view.careerStints.length ? <><div className="space-y-2">{view.careerStints.slice(0, showFullCareer ? undefined : 4).map((stint) => { const club = state.clubs[stint.club_id] || (state.club?.id === stint.club_id ? state.club : null); return <Link prefetch={false} key={stint.club_id || stint.id} href={`/clubs/${stint.club_id}`} className="flex items-center gap-3 rounded-2xl border border-line/10 bg-surface/60 p-3 transition hover:border-accent/40"><ClubMark club={club} size="h-9 w-9" /><div className="min-w-0 flex-1"><div className="truncate text-sm font-black">{club?.name || "Club à préciser"}</div><div className="text-[11px] text-muted">{stint.range}{stint.season_count > 1 ? ` · ${stint.season_count} saisons` : ""}</div></div>{stint.is_current && <span className="rounded-full bg-accent/10 px-2 py-1 text-[9px] font-bold uppercase text-accent">actuel</span>}</Link>; })}</div>{view.careerStints.length > 4 && <button type="button" onClick={() => setShowFullCareer((current) => !current)} className="mt-3 w-full rounded-xl border border-line/15 px-3 py-2 text-xs font-bold text-muted transition hover:border-accent/40 hover:text-content">{showFullCareer ? "Réduire l’historique" : `Voir les ${view.careerStints.length - 4} autres clubs`}</button>}</> : <div className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-5 text-sm text-muted">Historique des clubs pas encore disponible.<AdminHint>complété par les imports de carrière ou manuellement dans l’administration.</AdminHint></div>}</section>
        </div>

        <div hidden={profileSection === "career"} className="space-y-8">
          <section><div className="mb-3 flex items-center gap-2"><Clock3 className="h-5 w-5 text-accent" /><h2 className="text-lg font-black">{L("player.recent.performances", "Dernières performances")}</h2></div>{view.performanceRows.length ? <><div className="space-y-2">{view.performanceRows.slice(0, showAllPerformances ? undefined : VISIBLE_LINES).map(({ performance, match }) => {
            const home = state.clubs[match.home_club_id]; const away = state.clubs[match.away_club_id];
            const display = performanceDisplay(performance);
            return <Link prefetch={false} key={performance.id} href={`/matchs/${performance.match_id}`} className="block rounded-2xl border border-line/10 bg-surface/65 p-3 transition hover:border-accent/40"><div className="flex items-center gap-2"><ClubMark club={home} /><span className="min-w-0 flex-1 truncate text-xs font-semibold">{home?.name || "—"}</span><b className="shrink-0 rounded-lg bg-bg/70 px-2.5 py-1.5 text-sm tabular-nums">{match.home_score ?? "–"} : {match.away_score ?? "–"}</b><span className="min-w-0 flex-1 truncate text-right text-xs font-semibold">{away?.name || "—"}</span><ClubMark club={away} /></div><div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line/10 pt-3 text-[11px] text-muted"><span>{new Date(match.kickoff).toLocaleDateString("fr-BE", { day: "numeric", month: "short" })}</span><span>{display.minutes === null ? "Temps de jeu inconnu" : display.minutes === 0 ? "0 min enregistrée" : <><b className="text-content">{display.minutes}</b> min</>}</span>{performance.starter && <span>Titulaire</span>}{performance.goals > 0 && <b className="text-content">⚽ {performance.goals}</b>}{performance.assists > 0 && <b className="text-sky-300">A {performance.assists}</b>}{display.rating != null && <b className={`ml-auto rounded-lg px-2 py-1 ${ratingTone(display.rating)}`}>{display.rating.toFixed(1)}</b>}</div></Link>;
          })}</div>{view.performanceRows.length > VISIBLE_LINES && <button type="button" onClick={() => setShowAllPerformances((current) => !current)} className="mt-3 w-full rounded-xl border border-line/15 px-3 py-2 text-xs font-bold text-muted transition hover:border-accent/40 hover:text-content">{showAllPerformances ? "Réduire" : `Voir les ${view.performanceRows.length - VISIBLE_LINES} autres matchs`}</button>}</> : <div className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-5 text-sm leading-6 text-muted">Les statistiques de saison sont disponibles ; le détail match par match ne l’est pas encore.<AdminHint>synchronisation ciblée « Compositions & performances ».</AdminHint></div>}</section>
        </div>
      </div>
      <div className="mt-8"><DiscussButton refType="player" refId={p.id} title={`Discussion : ${name}`} label="Discuter de ce joueur" categorySlug="belges-etranger" /></div>
    </div>
  );
}
