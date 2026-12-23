"use client";
import FirstPaint from "@/components/FirstPaint";
import Link from "next/link";
import { Calendar, CalendarDays, List } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import MatchRow from "@/components/football/MatchRow";
import SeasonCalendar from "@/components/football/SeasonCalendar";
import StandingsTable from "@/components/football/StandingsTable";
import CompetitionTransfers from "@/components/football/CompetitionTransfers";
import CupRounds from "@/components/football/CupRounds";
import FifaU17Fixtures, { useFifaU17Fixtures } from "@/components/football/FifaU17Fixtures";
import { fifaU17BracketExtras, withFifaU17Kickoffs } from "@/lib/fifaU17Fixtures";
import FifaOfficialPrograms from "@/components/football/FifaOfficialPrograms";
import UefaYouthDraw from "@/components/football/UefaYouthDraw";
import NationsLeagueStandings from "@/components/football/NationsLeagueStandings";
import GroupStandings from "@/components/football/GroupStandings";
import CompetitionHeader from "@/components/football/CompetitionHeader";
import CompetitionHonours from "@/components/football/CompetitionHonours";
import CompetitionSyncButton from "@/components/football/CompetitionSyncButton";
import Watermark from "@/components/football/Watermark";
import { computeStandings } from "@/lib/standings";
import { rankBelgianStandings } from "@/lib/belgianStandings";
import { standingsMovement } from "@/lib/standingsMovement";
import StandingMovement from "@/components/football/StandingMovement";
import { canLoadCompetitionSeason, competitionTabLoading, loadCompetitionMatchesStage } from "@/lib/competitionMatchesStage";
import { isMatchOver } from "@/lib/matchStatus";
import { knockoutOverview } from "@/lib/knockoutOverview";
import { isBelgianClubCountry, isBelgianClubMatch, prioritizeBelgianMatches } from "@/lib/belgianMatchPriority";
import { isSeasonOver, nextMatchday, upcomingMatches } from "@/lib/matchdays";
import { competitionPhases, currentInternationalKnockoutPhase, formatCompetitionName, getCompetitionType, isEuropeanClubCompetition, isKnockoutPhase } from "@/lib/competitionType";
import { competitionPath, resolveCompetitionRoute } from "@/lib/competitionRoutes";
import { useLabels } from "@/lib/labels";
import { useTiles } from "@/lib/tiles";
import { zoneAt, zonesForPhase, legendZones } from "@/lib/standingsZones";
import { useStatsSections } from "@/lib/statsSections";
import { publicSeasonState } from "@/lib/publicSeasons";
import { useCompetitionMatchUpdates } from "@/lib/useCompetitionMatchUpdates";
import SeasonNotice from "@/components/football/SeasonNotice";
import { isNationsLeagueCompetition, nationsLeagueGroups } from "@/lib/nationsLeague";
import { mergeGroupStagePhases, phaseGroups } from "@/lib/groupedStandings";
import { PUBLIC_PLAYER_FIELDS, PUBLIC_PLAYER_STATS_FIELDS, loadClubsForMatches, loadGoalEventsForMatches, loadMatchStatsForMatches, loadPlayersByIds, loadSeasonMatches, missingMatchPlayerIds } from "@/lib/publicFootballData";
import { eventRankings } from "@/lib/eventRankings";
import { matchRosterByTeam } from "@/lib/competitionRoster";
import { FIFA_U17_TEAM_ID } from "@/lib/fifaTournamentRoster";
import { FifaTournamentSquad, useFifaTournamentSquad } from "@/components/football/FifaTournamentSquad";
import { playerAge } from "@/lib/playerAge";
import { preferAssignedPlayerStats } from "@/lib/playerStats";
import { changedFinalEventIds, changedFinalMatchIds, confirmedCleanSheets, finalMatchEventVersion, finalMatchStatVersion, hasFinalMatchEvents, hasFinalPlayerStats, preferEventRanking, reconcileFinalCompetitionStats, supportsFinalMatchCompetition, usesEventRankings } from "@/lib/finalMatchSeasonStats";
import { nationalityBadges } from "@/lib/nationalities";
import AdminHint from "@/components/AdminHint";
import { readAll } from "@/lib/readAll";
import { positionLabel } from "@/lib/positions";
import { phaseLabel } from "@/lib/phaseLabels";
import { dedupeTransfers, transferTypeLabel } from "@/lib/transferLabels";
import { competitionHonours } from "@/lib/competitionHonours";

const POS = { Goalkeeper: 0, Defender: 1, Midfielder: 2, Attacker: 3 };
const VARIANTS = {
  topscorer: { border: "border-amber-400/50", glow: "shadow-[0_0_34px_-12px_rgba(244,196,48,0.45)]", grad: "from-amber-400/10", accent: "#f4c430", wm: "ball", icon: "⚽" },
  topassist: { border: "border-red-500/50", glow: "shadow-[0_0_34px_-12px_rgba(239,68,68,0.45)]", grad: "from-red-500/10", accent: "#ef4444", wm: "boot", icon: "👟" },
  cleansheet: { border: "border-sky-400/50", glow: "shadow-[0_0_34px_-12px_rgba(56,189,248,0.45)]", grad: "from-sky-400/10", accent: "#38bdf8", wm: "glove", icon: "🧤" },
};
function seasonKey(value) { return (String(value || "").match(/\d{4}/) || [String(value || "")])[0]; }
function clubForm(ms, clubId) {
  const rel = ms.filter((m) => m.home_score != null && (m.home_club_id === clubId || m.away_club_id === clubId)).sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff)).slice(0, 5).reverse();
  const res = [];
  for (const m of rel) { const home = m.home_club_id === clubId; const gf = home ? m.home_score : m.away_score, ga = home ? m.away_score : m.home_score; res.push(gf > ga ? "V" : gf === ga ? "N" : "D"); }
  return res;
}

function statsByPlayer(rows) {
  const totals = new Map();
  for (const row of rows) {
    const current = totals.get(row.player_id) || { ...row, appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, _clubAppearances: -1, _ratingWeight: 0, _ratingTotal: 0 };
    for (const key of ["appearances", "lineups", "minutes", "goals", "assists", "yellow", "red"]) current[key] += Number(row[key]) || 0;
    const rating = Number(row.rating);
    const weight = Math.max(1, Number(row.appearances) || 0);
    if (rating > 0) { current._ratingTotal += rating * weight; current._ratingWeight += weight; }
    if (row.club_id && (Number(row.appearances) || 0) >= current._clubAppearances) {
      current.club_id = row.club_id;
      current._clubAppearances = Number(row.appearances) || 0;
    }
    current.rating = current._ratingWeight ? current._ratingTotal / current._ratingWeight : null;
    current.matchSheetFloor = Boolean(current.matchSheetFloor || row.matchSheetFloor);
    totals.set(row.player_id, current);
  }
  return Object.fromEntries([...totals.entries()].map(([playerId, row]) => {
    const clean = { ...row };
    delete clean._clubAppearances;
    delete clean._ratingTotal;
    delete clean._ratingWeight;
    return [playerId, clean];
  }));
}

function matchStatsByPlayer(rows) {
  return statsByPlayer(rows.filter((row) => row.player_id).map((row) => ({
    ...row,
    appearances: Number(row.minutes) > 0 || row.starter ? 1 : 0,
    lineups: row.starter ? 1 : 0,
  })));
}

export default function CompetitionPage() {
  const { slug } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const L = useLabels();
  const [comp, setComp] = useState(undefined);
  const tileScope = (comp?.competition_scope === "international" || isNationsLeagueCompetition(comp)) ? "international" : isEuropeanClubCompetition(comp) ? "europe" : "national";
  const tiles = useTiles(tileScope);
  const [competitions, setCompetitions] = useState([]);
  const [tab, setTab] = useState("overview");
  const [automaticHonours, setAutomaticHonours] = useState({ competitionId: null, rows: [] });
  const [seasons, setSeasons] = useState([]); const [seasonLabel, setSeasonLabel] = useState("");
  const [seasonsReadyFor, setSeasonsReadyFor] = useState(null);
  const [unpublishedSeasons, setUnpublishedSeasons] = useState(false);
  const [goalEvents, setGoalEvents] = useState([]);
  const [matches, setMatches] = useState([]);
  const [clubsMap, setClubsMap] = useState({});
  const finalSheetsLoaded = useRef(new Map());
  const finalEventsLoaded = useRef(new Map());
  const latestMatches = useRef([]);
  const [players, setPlayers] = useState([]); const [playerStats, setPlayerStats] = useState([]); const [playerMemberships, setPlayerMemberships] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [matchPlayerStats, setMatchPlayerStats] = useState([]);
  const [seasonLoading, setSeasonLoading] = useState(false); const [dataError, setDataError] = useState("");
  const [matchesReadyFor, setMatchesReadyFor] = useState(null);
  const [phase, setPhase] = useState(() => searchParams.get("phase")); const [round, setRound] = useState("all");
  const [matchView, setMatchView] = useState("list");
  const matchViewChosen = useRef(false);
  const [selClub, setSelClub] = useState(null); const [posFilter, setPosFilter] = useState("all");
  const [anchor, setAnchor] = useState(null);
  const { snapshot: fifaSquad } = useFifaTournamentSquad({ teamId: FIFA_U17_TEAM_ID, competitionId: comp?.id, season: seasonLabel });
  const fifaFixtures = useFifaU17Fixtures(comp?.id === "d7088941-8ca5-4d6f-aa3d-c3724d44ba2b" && seasonLabel === "2026-2027");
  const [nationsDivision, setNationsDivision] = useState("A");
  const competitionType = getCompetitionType(comp, matches);
  const isCup = competitionType === "cup";
  const isHybrid = competitionType === "hybrid";
  const isInternational = comp?.competition_scope === "international";
  const isNationsLeague = isNationsLeagueCompetition(comp);
  const statsConfig = useStatsSections(comp?.id);
  useEffect(() => { if (!matchViewChosen.current && window.matchMedia("(max-width: 639px)").matches) setMatchView("calendar"); }, []);
  const chooseMatchView = (next) => { matchViewChosen.current = true; setMatchView(next); };
  useEffect(() => { if (tab === "stats" && anchor) { const el = document.getElementById(anchor); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); setAnchor(null); } }, [tab, anchor]);
  const goStats = (sec) => { setTab("stats"); setAnchor(sec); };

  useEffect(() => {
    if (tab !== "palmares" || !comp?.id) return undefined;
    let active = true;
    supabase.from("competition_auto_honours").select("competition_id,season_label,club_id,winner_name").eq("competition_id", comp.id)
      .then(({ data, error }) => { if (active && !error) setAutomaticHonours({ competitionId: comp.id, rows: data || [] }); });
    return () => { active = false; };
  }, [tab, comp?.id]);
  const honours = useMemo(() => competitionHonours(comp, automaticHonours.competitionId === comp?.id ? automaticHonours.rows : []), [comp, automaticHonours]);
  const TABS = [["overview", L("comp.tab.overview", "Vue d'ensemble")], ["matchs", L("nav.matchs", "Matchs")], ["classement", isHybrid ? "Classement & tableau" : isCup ? L("cup.bracket", "Tableau") : L("nav.classement", "Classement")], ["clubs", isInternational ? "Sélections" : L("nav.clubs", "Clubs")], ["joueurs", L("nav.joueurs", "Joueurs")], ["stats", L("comp.tab.stats", "Stats")], ...(isInternational ? [] : [["transferts", "Transferts"]]), ...(honours ? [["palmares", "Palmarès"]] : [])];

  useEffect(() => {
    const requestedTab = searchParams.get("tab");
    if (["overview", "matchs", "classement", "clubs", "joueurs", "stats", "transferts", "palmares"].includes(requestedTab)) setTab(requestedTab === "palmares" && comp && !honours ? "overview" : requestedTab);
  }, [searchParams, comp, honours]);

  useEffect(() => { let alive = true; (async () => {
    setComp(undefined); setSeasonsReadyFor(null); setSeasons([]); setSeasonLabel(""); setSeasonLoading(true);
    setDataError("");
    setPlayerStats([]);
    setMatchPlayerStats([]);
    const { data: competitionRows, error: competitionError } = await supabase.from("competitions").select("*");
    if (competitionError) throw competitionError;
    if (!alive) return;
    setCompetitions([...(competitionRows || [])].filter((item) => item.public_visible !== false).sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || (a.name || "").localeCompare(b.name || "")));
    const c = resolveCompetitionRoute(competitionRows || [], slug);
    if (!c) { setComp(null); return; }
    // Afficher l'identité et commencer le téléchargement de l'image sans
    // attendre les saisons ; le chargement des matchs reste verrouillé.
    setComp(c);
    const se = await supabase.from("seasons").select("*").eq("competition_id", c.id);
    if (se.error) throw se.error;
    if (!alive) return;
    const { seasons: orderedSeasons, unpublished } = publicSeasonState(se.data || []);
    const requestedSeason = new URL(window.location.href).searchParams.get("season");
    setSeasons(orderedSeasons); setSeasonLabel(orderedSeasons.find((item) => item.id === requestedSeason)?.label || orderedSeasons[0]?.label || "");
    setUnpublishedSeasons(unpublished);
    setSeasonsReadyFor(c.id);
  })().catch(() => { if (alive) setComp(null); }); return () => { alive = false; }; }, [slug]);

  const activeSeason = seasons.find((season) => season.label === seasonLabel) || null;
  const useEventRankings = usesEventRankings(comp);
  const matchLoadKey = comp?.id ? `${comp.id}:${activeSeason?.id || "sans-saison"}` : null;
  const matchesReady = Boolean(matchLoadKey && matchesReadyFor === matchLoadKey);
  const { showLoader, showMatchData } = competitionTabLoading({ tab, seasonLoading, matchesReady, dataError });
  // Scores, fins de match et corrections arrivent en direct : classements et groupes sont recalculés.
  useCompetitionMatchUpdates(seasonsReadyFor === comp?.id ? comp?.id : null, activeSeason?.id || null, setMatches);
  useEffect(() => { if (!canLoadCompetitionSeason({ competitionId: comp?.id, seasonsReadyFor, seasons, activeSeason })) return; let alive = true; (async () => {
    setSeasonLoading(true); setMatchesReadyFor(null); setDataError(""); setMatches([]); setClubsMap({}); setPlayers([]); setPlayerStats([]); setPlayerMemberships([]); setTransfers([]); setMatchPlayerStats([]); setGoalEvents([]); setRound("all");
    const core = await loadCompetitionMatchesStage({
      loadMatches: () => loadSeasonMatches(supabase, comp.id, activeSeason?.id),
      loadClubs: (rows) => loadClubsForMatches(supabase, rows),
      isCurrent: () => alive,
      onReady: ({ matches: rows, clubs }) => {
        setMatches(rows); setClubsMap(clubs); setMatchesReadyFor(matchLoadKey);
      },
    });
    if (!core) return;
    const { matches: seasonMatches, clubs: clubMap } = core;
    const activeYear = seasonKey(activeSeason?.label);
    // Lectures complètes (lib/readAll.js) : plus de 1 000 lignes en coupe d'Europe.
    // Deux vagues au lieu de cinq lectures en série (11 s sur la Ligue des
    // champions le 28/10/2026) : stats de saison, effectifs et transferts
    // ensemble, puis joueurs et performances de match ensemble. Pas plus : une
    // rafale plus large faisait dépasser le délai d'exécution de la base (26/10).
    const clubIds = Object.keys(clubMap);
    const [statsResult, membershipResult, transferResult] = await Promise.all([
      unpublishedSeasons ? Promise.resolve({ data: [], error: null }) : readAll(() => {
        const query = supabase.from("player_season_stats").select(`${PUBLIC_PLAYER_STATS_FIELDS},source,locked,identity_superseded_by`).eq("competition_id", comp.id).is("identity_superseded_by", null);
        return activeYear ? query.ilike("season", `${activeYear}%`) : query;
      }),
      activeYear && clubIds.length ? readAll(() => supabase.from("player_team_seasons")
        .select("id,player_id,club_id,position,shirt_number,squad_role,membership_type,is_primary,active,season_start_year")
        .eq("season_start_year", Number(activeYear))
        .eq("active", true)
        .in("club_id", clubIds)
        .order("club_id")) : Promise.resolve({ data: [], error: null }),
      activeYear
        ? supabase.from("player_transfers").select("id,player_id,player_name,from_club_id,to_club_id,from_club_name,to_club_name,transfer_date,transfer_type").eq("season_start_year", Number(activeYear)).order("transfer_date", { ascending: false }).limit(100)
        : Promise.resolve({ data: [] }),
    ]);
    if (!alive) return;
    if (statsResult.error) throw statsResult.error;
    if (membershipResult.error) throw membershipResult.error;
    const statsRows = preferAssignedPlayerStats(statsResult.data || []);
    const membershipRows = membershipResult.data || [];
    const playerIds = [...new Set([
      ...statsRows.map((row) => row.player_id),
      ...membershipRows.map((row) => row.player_id),
    ].filter(Boolean))];
    const [loadedPlayers, exactMatchStats] = await Promise.all([
      playerIds.length ? loadPlayersByIds(supabase, playerIds) : Promise.resolve([]),
      // Matchs terminés ou en cours seulement : un match à venir n'a aucune performance.
      loadMatchStatsForMatches(supabase, seasonMatches.filter((match) => ["finished", "live"].includes(match.status)).map((match) => match.id)),
    ]);
    if (!alive) return;
    const events = useEventRankings || String(comp.external_id) === "144" ? await loadGoalEventsForMatches(supabase, seasonMatches.filter((match) => match.status === "finished").map((match) => match.id)) : [];
    const missingPlayerIds = missingMatchPlayerIds(loadedPlayers, exactMatchStats);
    let playerRows = missingPlayerIds.length ? [...loadedPlayers, ...await loadPlayersByIds(supabase, missingPlayerIds)] : loadedPlayers;
    if (!playerRows.length && clubIds.length) {
      const fallback = await readAll(() => supabase.from("players").select(PUBLIC_PLAYER_FIELDS).in("club_id", clubIds).order("name"));
      if (fallback.error) throw fallback.error;
      playerRows = fallback.data || [];
    }
    const competitionClubIds = new Set(clubIds);
    const transferRows = transferResult.error ? [] : dedupeTransfers((transferResult.data || []).filter((transfer) => competitionClubIds.has(transfer.from_club_id) || competitionClubIds.has(transfer.to_club_id))).slice(0, 5);
    if (!alive) return;
    finalSheetsLoaded.current = new Map(seasonMatches.filter(hasFinalPlayerStats).map((match) => [match.id, finalMatchStatVersion(match)]));
    finalEventsLoaded.current = new Map(seasonMatches.filter(hasFinalMatchEvents).map((match) => [match.id, finalMatchEventVersion(match)]));
    setPlayers(playerRows); setPlayerStats(statsRows); setPlayerMemberships(membershipRows); setTransfers(transferRows); setMatchPlayerStats(exactMatchStats); setGoalEvents(events); setSeasonLoading(false);
  })().catch((loadError) => { if (alive) { setSeasonLoading(false); setDataError(loadError.message || String(loadError)); } }); return () => { alive = false; }; }, [comp?.id, comp?.external_id, useEventRankings, activeSeason, seasons, seasonsReadyFor, unpublishedSeasons, matchLoadKey]);

  // Les coupes sans statistiques individuelles peuvent recevoir les événements
  // finaux plus tard. Leur classement doit bouger sans relire les feuilles.
  const finalVersionKey = matches.filter((match) => hasFinalPlayerStats(match) || hasFinalMatchEvents(match))
    .map((match) => `${match.id}:${finalMatchStatVersion(match)}`).join(";");
  useEffect(() => { latestMatches.current = matches; }, [matches]);
  useEffect(() => {
    if (!matchesReady || seasonLoading || dataError || !comp?.id) return;
    const snapshot = latestMatches.current;
    const ids = changedFinalMatchIds(snapshot, finalSheetsLoaded.current);
    const needEvents = String(comp.external_id) === "144" || usesEventRankings(comp);
    const eventIds = needEvents ? changedFinalEventIds(snapshot, finalEventsLoaded.current) : [];
    if (!ids.length && !eventIds.length) return;
    let alive = true;
    const affected = new Set(ids), affectedEvents = new Set(eventIds);
    const sheetReads = snapshot.filter((match) => affected.has(match.id) && hasFinalPlayerStats(match)).map((match) => match.id);
    const eventReads = snapshot.filter((match) => affectedEvents.has(match.id) && hasFinalMatchEvents(match)).map((match) => match.id);
    Promise.all([loadMatchStatsForMatches(supabase, sheetReads), loadGoalEventsForMatches(supabase, eventReads)]).then(async ([rows, events]) => {
      if (!alive) return;
      const missing = missingMatchPlayerIds(players, rows);
      const extra = missing.length ? await loadPlayersByIds(supabase, missing) : [];
      if (!alive) return;
      for (const match of snapshot) {
        if (affected.has(match.id)) {
          if (hasFinalPlayerStats(match)) finalSheetsLoaded.current.set(match.id, finalMatchStatVersion(match));
          else finalSheetsLoaded.current.delete(match.id);
        }
        if (affectedEvents.has(match.id)) {
          if (hasFinalMatchEvents(match)) finalEventsLoaded.current.set(match.id, finalMatchEventVersion(match));
          else finalEventsLoaded.current.delete(match.id);
        }
      }
      if (ids.length) setMatchPlayerStats((previous) => [...previous.filter((row) => !affected.has(row.match_id)), ...rows]);
      if (eventIds.length) setGoalEvents((previous) => [...previous.filter((row) => !affectedEvents.has(row.match_id)), ...events]);
      if (extra.length) setPlayers((previous) => [...new Map([...previous, ...extra].map((row) => [row.id, row])).values()]);
    }).catch(() => { /* conserver les données existantes ; nouvelle lecture à la prochaine notification */ });
    return () => { alive = false; };
  }, [finalVersionKey, matchesReady, seasonLoading, dataError, comp, players]);

  const pss = useMemo(() => {
    const activeSeason = seasonKey(seasonLabel);
    const rows = activeSeason ? playerStats.filter((stat) => seasonKey(stat.season) === activeSeason) : playerStats;
    const reconciled = reconcileFinalCompetitionStats({ stats: rows, rows: matchPlayerStats, matches, players, competition: comp, season: seasonLabel, events: goalEvents });
    const seasonTotals = statsByPlayer(reconciled);
    const scoped = supportsFinalMatchCompetition(comp);
    const matchTotals = scoped ? {} : matchStatsByPlayer(matchPlayerStats.filter((row) => !row.identity_superseded_by));
    // Le bilan agrégé reste prioritaire sauf minimum attesté plus élevé.
    // Hors périmètre, conserver le repli historique sur les feuilles.
    return { ...matchTotals, ...seasonTotals };
  }, [playerStats, matchPlayerStats, seasonLabel, matches, players, comp, goalEvents]);
  // Phases de groupes éclatées par l'API (U21 2023) : regroupées pour l'affichage.
  const seasonMatches = useMemo(() => {
    const snapshot = comp?.id === "d7088941-8ca5-4d6f-aa3d-c3724d44ba2b" && seasonLabel === "2026-2027" ? fifaFixtures : null;
    return mergeGroupStagePhases(comp, seasonLabel, withFifaU17Kickoffs(matches, clubsMap, snapshot), { isKnockout: isKnockoutPhase });
  }, [comp, seasonLabel, matches, clubsMap, fifaFixtures]);
  const fifaTimeCorrected = useMemo(() => {
    if (!fifaFixtures) return false;
    const original = new Map(matches.map((match) => [match.id, match.kickoff]));
    return seasonMatches.some((match) => {
      const before = Date.parse(original.get(match.id)); const after = Date.parse(match.kickoff);
      return Number.isFinite(before) && Number.isFinite(after) && before !== after;
    });
  }, [fifaFixtures, matches, seasonMatches]);
  const fifaBracketExtras = useMemo(() => {
    const snapshot = comp?.id === "d7088941-8ca5-4d6f-aa3d-c3724d44ba2b" && seasonLabel === "2026-2027" ? fifaFixtures : null;
    return fifaU17BracketExtras(seasonMatches, clubsMap, snapshot);
  }, [comp?.id, seasonLabel, seasonMatches, clubsMap, fifaFixtures]);
  const phases = useMemo(() => competitionPhases(seasonMatches, competitionType), [seasonMatches, competitionType]);
  const primaryPhase = useMemo(() => {
    const internationalKnockout = isInternational && isHybrid ? currentInternationalKnockoutPhase(seasonMatches) : null;
    if (internationalKnockout && phases.includes(internationalKnockout)) return internationalKnockout;
    const def = (isCup ? phases[phases.length - 1] : phases[0]) || null;
    if (!def) return null;
    const played = (ph) => seasonMatches.some((m) => (m.phase || "—") === ph && m.status === "finished" && m.home_score != null);
    if (played(def)) return def;
    // Phase par défaut pas encore commencée (ex. League Stage à venir) → on montre
    // la phase contenant le match joué le plus récent, pour ne pas afficher du vide.
    let best = def, bestTime = -Infinity;
    for (const m of seasonMatches) {
      if (m.status === "finished" && m.home_score != null && m.kickoff) {
        const t = new Date(m.kickoff).getTime();
        if (t > bestTime) { bestTime = t; best = m.phase || "—"; }
      }
    }
    return best;
  }, [phases, isCup, isInternational, isHybrid, seasonMatches]);
  const curPhase = phase && phases.includes(phase) ? phase : primaryPhase;
  // Garder le contexte dans l'adresse : le retour du navigateur retrouve le
  // même onglet et le même tour, y compris après ouverture d'une fiche match.
  useEffect(() => {
    if (!matchesReady || !activeSeason?.id) return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    url.searchParams.set("season", activeSeason.id);
    if (curPhase) url.searchParams.set("phase", curPhase); else url.searchParams.delete("phase");
    if (url.href !== window.location.href) window.history.replaceState(null, "", url);
  }, [matchesReady, activeSeason?.id, tab, curPhase]);
  const phaseIsKnockout = isCup || (isHybrid && isKnockoutPhase(curPhase));
  const knockoutPhases = useMemo(() => phases.filter(isKnockoutPhase), [phases]);
  const phaseMatches = useMemo(() => seasonMatches.filter((m) => (m.phase || "—") === curPhase), [seasonMatches, curPhase]);
  const nationsGroups = useMemo(() => isNationsLeague ? nationsLeagueGroups(comp, seasonLabel, seasonMatches, clubsMap) : [], [isNationsLeague, comp, seasonLabel, seasonMatches, clubsMap]);
  const groupTables = useMemo(() => (!isNationsLeague && !phaseIsKnockout) ? phaseGroups(comp, seasonLabel, phaseMatches, clubsMap) : [], [isNationsLeague, phaseIsKnockout, comp, seasonLabel, phaseMatches, clubsMap]);
  const nationsDivisions = useMemo(() => [...new Set(nationsGroups.map((group) => group.division).filter(Boolean))].sort(), [nationsGroups]);
  useEffect(() => {
    if (!nationsDivisions.length) return;
    setNationsDivision((current) => nationsDivisions.includes(current) ? current : nationsDivisions.includes("A") ? "A" : nationsDivisions[0]);
  }, [nationsDivisions]);
  const zones = zonesForPhase(comp, activeSeason, curPhase, primaryPhase);
  // Un match compte au classement s'il est terminé, OU s'il a un score final et a
  // commencé il y a > 3 h (règle centralisée dans isMatchOver ; le direct reste exclu).
  const phaseFinished = phaseMatches.filter(isMatchOver);
  const standings = useMemo(() => phaseIsKnockout ? [] : rankBelgianStandings(computeStandings(phaseFinished), phaseFinished, comp, seasonLabel, curPhase), [phaseFinished, phaseIsKnockout, comp, seasonLabel, curPhase]);
  const movement = useMemo(() => standingsMovement(phaseFinished, standings, comp, seasonLabel, curPhase), [phaseFinished, standings, comp, seasonLabel, curPhase]);
  const rounds = useMemo(() => { const seen = new Map(); for (const m of phaseMatches) { const k = m.round_number != null ? String(m.round_number) : (m.round_raw || "?"); if (!seen.has(k)) seen.set(k, { key: k, num: m.round_number, label: m.round_number != null ? `${L("comp.round", "Journée")} ${m.round_number}` : (m.round_raw || "Tour") }); } return [...seen.values()].sort((a, b) => (a.num ?? 999) - (b.num ?? 999)); }, [phaseMatches]);
  const shownMatches = round === "all" ? phaseMatches : phaseMatches.filter((m) => (m.round_number != null ? String(m.round_number) : (m.round_raw || "?")) === round);
  const grouped = useMemo(() => { const g = {}; for (const m of shownMatches) { const k = m.round_number != null ? String(m.round_number) : (m.round_raw || "?"); (g[k] ||= { label: m.round_number != null ? `${L("comp.round", "Journée")} ${m.round_number}` : (m.round_raw || "Tour"), num: m.round_number, items: [] }).items.push(m); } return Object.values(g).sort((a, b) => (a.num ?? 999) - (b.num ?? 999)); }, [shownMatches]);

  const clubName = (id) => clubsMap[id]?.name || "—";
  const playerClubId = (player) => pss[player.id] ? (pss[player.id].club_id || null) : (player.club_id || null);
  const visiblePlayers = Object.keys(pss).length ? players.filter((player) => pss[player.id] && (Number(pss[player.id].appearances) || 0) > 0) : players;
  const membershipByPlayer = useMemo(() => new Map(playerMemberships.map((row) => [row.player_id, row])), [playerMemberships]);
  const rosterPlayers = playerMemberships.length ? players.filter((player) => membershipByPlayer.has(player.id)) : visiblePlayers;
  const rosterClubId = (player) => membershipByPlayer.get(player.id)?.club_id || playerClubId(player);
  const partialNationalRoster = isInternational && comp?.ext?.coverage?.players === false;
  const matchRosters = useMemo(() => matchRosterByTeam(matchPlayerStats, players), [matchPlayerStats, players]);
  const withStats = visiblePlayers.map((p) => ({ p, st: pss[p.id] })).filter((x) => x.st);
  const topBy = (key) => withStats.filter((x) => x.st[key] != null).sort((a, b) => (b.st[key] || 0) - (a.st[key] || 0)).slice(0, 10);
  const eventFallback = {
    scorers: preferEventRanking(comp, withStats.some((x) => Number(x.st.goals) > 0)),
    assists: preferEventRanking(comp, withStats.some((x) => Number(x.st.assists) > 0)),
  };
  const fromEvents = eventFallback.scorers || eventFallback.assists;
  const finalEventMatchIds = new Set(matches.filter((match) => match.status === "finished" && !["WO", "AWD"].includes(match.ext?.status_short)).map((match) => match.id));
  const eventLeaders = eventRankings(goalEvents.filter((row) => finalEventMatchIds.has(row.match_id)));
  const maxApp = Math.max(0, ...withStats.map((x) => x.st.appearances || 0));
  const ratingThreshold = comp?.rating_min ?? Math.max(5, Math.round(maxApp * 0.4));
  const topRating = withStats.filter((x) => x.st.rating != null && (x.st.appearances || 0) >= ratingThreshold).sort((a, b) => b.st.rating - a.st.rating).slice(0, 10);

  if (comp === undefined) return <FirstPaint />;
  if (comp === null) return <p className="text-muted">Compétition introuvable.</p>;
  const seasonClubIds = new Set(seasonMatches.flatMap((match) => [match.home_club_id, match.away_club_id]).filter(Boolean));
  const clubsList = Object.values(clubsMap).filter((club) => seasonClubIds.has(club.id));
  const europeanClubCompetition = isEuropeanClubCompetition(comp);
  const belgianEuropeanRows = europeanClubCompetition ? standings.map((row, index) => ({ ...row, position: index + 1 })).filter((row) => isBelgianClubCountry(clubsMap[row.club]?.ext?.country)) : [];
  const partialCompetition = comp.ext?.imported_for === "national-teams" && !comp.ext?.full_competition_seasons?.[seasonLabel];
  const zoneFor = (pos) => zoneAt(zones, pos);

  const goals = phaseFinished.reduce((s, m) => s + m.home_score + m.away_score, 0);
  let homeW = 0, draw = 0, awayW = 0;
  phaseFinished.forEach((m) => { if (m.home_score > m.away_score) homeW++; else if (m.home_score === m.away_score) draw++; else awayW++; });
  const maxPlayed = Math.max(0, ...standings.map((r) => r.played));
  const eligible = standings.filter((r) => r.played >= Math.max(3, maxPlayed * 0.5));
  const bestAtk = [...eligible].sort((a, b) => b.gf - a.gf)[0];
  const bestDef = [...eligible].sort((a, b) => a.ga - b.ga)[0];
  const inForm = standings.map((r) => ({ club: r.club, res: clubForm(phaseFinished, r.club) })).map((r) => ({ ...r, pts: r.res.filter((x) => x === "V").length * 3 + r.res.filter((x) => x === "N").length })).sort((a, b) => b.pts - a.pts)[0];
  const topScorer = topBy("goals")[0]; const topAssist = topBy("assists")[0];

  // Ne plus attribuer les clean sheets du club au gardien présumé : seules les
  // feuilles finales établissent le gardien, son temps de jeu et le score.
  const exactCsMap = confirmedCleanSheets(matchPlayerStats, phaseFinished, players);
  const gkCleanSheets = Object.entries(exactCsMap).map(([playerId, v]) => {
    const p = players.find((player) => player.id === playerId);
    return p ? { p, st: { cs: v }, v } : null;
  }).filter(Boolean).sort((a, b) => b.v - a.v).slice(0, 10);
  const topCS = gkCleanSheets[0];

  const lastRound = Math.max(-1, ...phaseFinished.map((m) => m.round_number ?? -1));
  const lastResults = lastRound >= 0 ? phaseMatches.filter((m) => (m.round_number ?? -1) === lastRound) : [...phaseFinished].sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff)).slice(0, 10);
  // Journée en cours → journée complète suivante ; reports, annulations et
  // directs bloqués ne retiennent jamais la carte (règle dans lib/matchdays.js).
  const nowMs = Date.now();
  const prioritizeOverview = (rows) => prioritizeBelgianMatches(rows, clubsMap, europeanClubCompetition);
  const knockout = phaseIsKnockout ? knockoutOverview(phaseMatches, nowMs, prioritizeOverview) : null;
  const nextDay = nextMatchday(phaseMatches, nowMs);
  const nextRound = nextDay ? nextDay.round : Infinity;
  const upcoming = nextDay ? nextDay.matches : upcomingMatches(seasonMatches, nowMs);
  const overviewResults = prioritizeOverview(knockout ? knockout.results : lastResults);
  const overviewUpcoming = prioritizeOverview(knockout ? knockout.upcoming : upcoming);
  const allFinished = isSeasonOver(seasonMatches, nowMs);

  const clubHref = (id) => `/clubs/${id}?season=${encodeURIComponent(seasonLabel)}`;
  const ClubChip = ({ id }) => <Link prefetch={false} href={clubHref(id)} className="inline-flex min-w-0 items-center gap-2 hover:text-accent">{clubsMap[id]?.logo_url && <img src={clubsMap[id].logo_url} className="h-5 w-5 shrink-0 object-contain" alt="" />}<span className="truncate">{clubName(id)}</span></Link>;

  const OverviewMatch = ({ match }) => {
    const belgian = europeanClubCompetition && isBelgianClubMatch(match, clubsMap);
    return <div className={belgian ? "rounded-xl border-l-2 border-amber-400 pl-1" : undefined}>
      {belgian && <span className="sr-only">Match d’un club belge</span>}
      <MatchRow m={match} clubs={clubsMap} href={`/matchs/${match.id}`} compact />
    </div>;
  };

  const Card = ({ title, onSee, children, bgKey, className = "" }) => {
    const t = bgKey ? tiles(bgKey) : null;
    const style = { ...(t?.background_url ? { backgroundImage: `url(${t.background_url})`, backgroundSize: "cover", backgroundPosition: "center" } : {}), ...(t?.border_color ? { borderColor: t.border_color } : {}) };
    return (
      <div className={`relative flex h-full flex-col overflow-hidden rounded-2xl border border-line/10 p-4 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)] ${t?.background_url ? "" : "bg-gradient-to-b from-surface to-bg/40"} ${className}`} style={style}>
        {t?.background_url && <span className="absolute inset-0" style={{ background: `rgba(0,0,0,${t.overlay ?? 0.5})` }} />}
        {t?.wm && !t?.background_url && <span className="pointer-events-none absolute -bottom-4 -right-2 select-none text-7xl opacity-[0.06]">{t.wm}</span>}
        <div className="relative mb-3 flex shrink-0 items-center justify-between">
          <div className="text-xs font-bold uppercase tracking-wider text-content/90">{title}</div>
          {onSee && <button onClick={onSee} className="text-xs font-semibold text-accent hover:underline">{L("comp.seeall", "Voir tout")} →</button>}
        </div>
        <div className="relative flex-1">{children}</div>
      </div>
    );
  };

  const LeaderCard = ({ title, x, unit, meta, onClick, variant }) => {
    const v = VARIANTS[variant]; const t = tiles(variant);
    const on = t.enabled !== false;
    const accent = (on && t.accent) || v.accent;
    const bg = on ? t.background_url : null;
    const style = { ...(bg ? { backgroundImage: `url(${bg})`, backgroundSize: "cover", backgroundPosition: "center" } : {}), ...(on ? { borderColor: t.border_color || accent } : {}) };
    // Sur fond image : texte blanc + ombre pour rester lisible. Sinon, tons habituels.
    const overName = bg ? "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.75)]" : "text-content";
    const overSub = bg ? "text-white/90 [text-shadow:0_1px_2px_rgba(0,0,0,0.7)]" : "text-muted";
    const overSub2 = bg ? "text-white/70" : "text-muted/70";
    return (
      <button onClick={onClick} className={`relative w-full overflow-hidden rounded-2xl border p-4 text-left transition hover:brightness-110 ${on ? v.glow : "border-line/10"} ${on && !bg ? `bg-gradient-to-br ${v.grad} to-transparent` : (bg ? "" : "bg-surface")}`} style={style}>
        {bg && <span className="absolute inset-0" style={{ background: `linear-gradient(105deg, rgba(0,0,0,${Math.min(0.85, (t.overlay ?? 0.55) + 0.2)}) 0%, rgba(0,0,0,${t.overlay ?? 0.55}) 55%, rgba(0,0,0,${Math.max(0.3, (t.overlay ?? 0.55) - 0.15)}) 100%)` }} />}
        {on && <span className="pointer-events-none absolute -bottom-3 -right-2"><Watermark kind={v.wm} color={accent} /></span>}
        <div className="relative">
          <div className={`text-xs font-bold uppercase tracking-wider ${overSub}`}>{v.icon} {title}</div>
          {x ? (
            <div className="mt-2 flex items-center gap-3">
              {x.p.photo_url && <img src={x.p.photo_url} className="h-14 w-14 rounded-full object-cover ring-2" style={{ "--tw-ring-color": accent }} alt="" />}
              <span className="min-w-0 flex-1"><b className={`line-clamp-2 leading-tight [overflow-wrap:anywhere] ${overName}`} title={x.p.name}>{x.p.name}</b><span className={`flex min-w-0 items-center gap-1 text-xs ${overSub}`}>{clubsMap[playerClubId(x.p)]?.logo_url && <img src={clubsMap[playerClubId(x.p)].logo_url} className="h-3.5 w-3.5 object-contain" alt="" />}{clubName(playerClubId(x.p))}</span>{meta && <span className={`block text-[11px] ${overSub2}`}>{meta(x.st)}</span>}</span>
              <b className="ml-auto text-2xl" style={{ color: bg ? "#fff" : accent, textShadow: bg ? `0 1px 6px ${accent}, 0 1px 3px rgba(0,0,0,0.8)` : "none" }}>{unit}</b>
            </div>
          ) : <p className={`mt-2 text-sm ${overSub}`}>—</p>}
        </div>
      </button>
    );
  };

  const FormDots = ({ res }) => <span className="hidden gap-0.5 sm:flex">{res.map((r, i) => <span key={i} className={`h-2 w-2 rounded-full ${r === "V" ? "bg-green-400" : r === "N" ? "bg-white/25" : "bg-red-400"}`} title={r} />)}</span>;
  const PhaseChips = () => phases.length > 1 ? <><select value={curPhase || ""} onChange={(event) => { setPhase(event.target.value); setRound("all"); }} className="mb-4 w-full rounded-xl border border-line/10 bg-surface px-3 py-2 text-sm sm:hidden">{phases.map((ph) => <option key={ph} value={ph}>{phaseLabel(ph)}</option>)}</select><div className="mb-4 hidden flex-wrap gap-1 sm:flex">{phases.map((ph) => <button key={ph} onClick={() => { setPhase(ph); setRound("all"); }} className={`rounded-full border px-3 py-1 text-xs ${curPhase === ph ? "border-accent bg-accent/10 text-accent" : "border-line/20 text-muted"}`}>{phaseLabel(ph)}</button>)}</div></> : null;

  function TopCategory({ title, id, rows, fmt, meta, accent = "#ef4444" }) {
    if (!rows.length) return <div id={id} className="h-full rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/35 p-4"><h3 className="mb-2 font-bold" style={{ color: accent }}>{title}</h3><p className="text-sm text-muted">—</p></div>;
    const [a, b, c, ...rest] = rows;
    const Sub = ({ cid }) => <span className="flex items-center gap-1 text-[11px] text-muted">{clubsMap[cid]?.logo_url && <img src={clubsMap[cid].logo_url} className="h-3.5 w-3.5 object-contain" alt="" />}{clubName(cid)}</span>;
    const Med = ({ x, tone, ring }) => <Link prefetch={false} href={`/players/${x.p.id}`} className={`flex items-center gap-2 rounded-xl border p-2 ${tone}`}><img src={x.p.photo_url || ""} className={`h-9 w-9 rounded-full object-cover ring-1 ${ring}`} alt="" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{x.p.name}</span><Sub cid={playerClubId(x.p)} /></span><b>{fmt(x.st)}</b></Link>;
    return (
      <div id={id} className="h-full rounded-2xl border bg-gradient-to-b from-surface to-bg/35 p-4 shadow-[0_18px_45px_-34px_rgba(0,0,0,0.95)]" style={{ borderColor: `${accent}45` }}>
        <div className="mb-3 flex items-center gap-2"><span className="h-4 w-1 rounded-full" style={{ background: accent }} /><h3 className="font-black">{title}</h3></div>
        <Link prefetch={false} href={`/players/${a.p.id}`} className="mb-2 flex items-center gap-3 rounded-2xl border p-3 transition hover:brightness-110" style={{ borderColor: `${accent}60`, background: `${accent}12` }}>
          <img src={a.p.photo_url || ""} className="h-14 w-14 rounded-full object-cover ring-2" style={{ "--tw-ring-color": `${accent}90` }} alt="" />
          <span className="min-w-0 flex-1"><span className="block truncate font-black">{a.p.name}</span><Sub cid={playerClubId(a.p)} />{meta && <span className="block text-[11px] text-muted/70">{meta(a.st)}</span>}</span>
          <b className="text-2xl" style={{ color: accent }}>{fmt(a.st)}</b>
        </Link>
        {(b || c) && <div className="mb-2 grid grid-cols-2 gap-2">{b && <Med x={b} tone="border-slate-300/25 bg-slate-300/5" ring="ring-slate-300/40" />}{c && <Med x={c} tone="border-amber-700/30 bg-amber-700/5" ring="ring-amber-700/40" />}</div>}
        {rest.length > 0 && <ol className="space-y-1 text-sm">{rest.map((x, i) => <li key={x.p.id} className="flex items-center gap-2"><span className="w-4 text-muted">{i + 4}</span><Link prefetch={false} href={`/players/${x.p.id}`} className="min-w-0 flex-1 truncate hover:text-accent">{x.p.name}</Link><b>{fmt(x.st)}</b></li>)}</ol>}
      </div>
    );
  }

  function StatsBlock({ section }) {
    if (eventFallback[section.key]) {
      const rows = eventLeaders[section.key];
      return <div id={section.key === "scorers" ? "buteurs" : "passeurs"} className="rounded-2xl border border-line/10 bg-surface p-4"><h3 className="font-black">{section.label}</h3><p className="mt-1 text-xs text-muted">Classement indicatif calculé à partir des événements disponibles, potentiellement incomplet.</p><ol className="mt-3 space-y-2">{rows.map((row, index) => <li key={row.key} className="flex items-center gap-2 text-sm"><span className="text-muted">{index + 1}.</span><span className="min-w-0 flex-1">{row.name}<span className="block text-xs text-muted">{clubsMap[row.clubId]?.name || "Sélection"}</span></span><b>{row.total}</b></li>)}</ol>{!rows.length && <p className="mt-3 text-sm text-muted">Aucun événement exploitable.</p>}</div>;
    }
    if (section.key === "overview") return (
      <div className="sm:col-span-2 lg:col-span-3">
        <div className="mb-3 flex items-center gap-2"><span className="h-4 w-1 rounded-full" style={{ background: section.accent }} /><h3 className="font-black">{section.label}</h3></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            [phaseFinished.length, L("stat.played", "Matchs joués")],
            [goals, L("stat.goals", "Buts")],
            [phaseFinished.length ? (goals / phaseFinished.length).toFixed(2) : "0", L("stat.avg", "Buts / match")],
            [`${homeW}/${draw}/${awayW}`, L("stat.hda", "Dom/Nul/Ext")],
          ].map(([value, label]) => <div key={label} className="relative overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/45 p-4"><span className="absolute inset-y-0 left-0 w-1" style={{ background: section.accent }} /><div className="text-2xl font-black">{value}</div><div className="mt-1 text-xs text-muted">{label}</div></div>)}
        </div>
      </div>
    );
    const props = {
      scorers: { id: "buteurs", rows: topBy("goals"), fmt: (stat) => stat.goals },
      assists: { id: "passeurs", rows: topBy("assists"), fmt: (stat) => stat.assists },
      clean_sheets: { id: "cleansheets", rows: gkCleanSheets, fmt: (stat) => stat.cs, meta: () => "gardien" },
      minutes: { id: "minutes", rows: topBy("minutes"), fmt: (stat) => stat.minutes },
      lineups: { id: "titu", rows: topBy("lineups"), fmt: (stat) => stat.lineups },
      ratings: { id: "notes", rows: topRating, fmt: (stat) => stat.rating?.toFixed?.(2) ?? stat.rating, meta: (stat) => `${stat.appearances || 0} app · ${stat.minutes || 0} min` },
    }[section.key];
    return props ? <TopCategory {...props} title={section.label} accent={section.accent} /> : null;
  }

  return (
    <div className="relative">
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute inset-0" style={{ background: "radial-gradient(1100px 520px at 50% -120px, rgba(36,92,180,0.16), transparent 70%)" }} />
        <div className="absolute inset-0" style={{ background: "radial-gradient(760px 420px at 100% 110%, rgba(18,48,110,0.14), transparent 70%)" }} />
      </div>
      <Link prefetch={false} href={`/competitions?univers=${tileScope}`} className="mb-3 inline-flex items-center gap-1 text-xs font-bold text-muted transition hover:text-content">← {tileScope === "national" ? "Compétitions belges" : tileScope === "europe" ? "Coupes d’Europe" : "Compétitions internationales"}</Link>
      <CompetitionHeader comp={comp} seasonLabel={seasonLabel} kicker={L("comp.kicker", "Compétitions")} />
      {competitions.length > 1 && (
        <div className="-mt-2 mb-5 flex justify-center">
          <select aria-label="Changer de compétition" value={comp.id} onChange={(event) => {
            const item = competitions.find(({ id }) => id === event.target.value);
            if (item) router.push(`${competitionPath(item)}?tab=${tab === "palmares" && !competitionHonours(item) ? "overview" : tab}`);
          }} className="min-h-11 w-full rounded-xl border border-line/15 bg-surface2 px-3 text-base font-semibold sm:hidden">
            {competitions.map((item) => <option key={item.id} value={item.id}>{formatCompetitionName(item.header_title?.trim() || item.name)}</option>)}
          </select>
          <div className="hidden max-w-full flex-wrap justify-center gap-1 rounded-2xl border border-line/10 bg-surface2/80 p-1 shadow-[0_12px_30px_-20px_rgba(0,0,0,0.9)] backdrop-blur sm:flex">
            {competitions.map((item) => {
              const active = item.id === comp.id;
              return <Link prefetch={false} key={item.id} href={`${competitionPath(item)}?tab=${tab === "palmares" && !competitionHonours(item) ? "overview" : tab}`} aria-current={active ? "page" : undefined} className={`group flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition sm:px-4 ${active ? "bg-accent text-white shadow-[0_5px_18px_-8px_rgba(239,68,68,0.9)]" : "text-muted hover:bg-white/[0.05] hover:text-content"}`}>{item.logo_url && <img src={item.logo_url} className="h-5 w-5 object-contain" alt="" />}<span>{formatCompetitionName(item.header_title?.trim() || item.name)}</span></Link>;
            })}
          </div>
        </div>
      )}
      <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-line/10 pb-2">
        <nav aria-label="Sections de la compétition" className="grid w-full min-w-0 grid-cols-3 gap-1 sm:flex sm:w-auto sm:flex-1 sm:flex-wrap">
          {TABS.map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={`min-h-11 min-w-0 rounded-md border-b-2 px-1 text-xs leading-tight sm:px-2 sm:text-sm ${tab === key ? "border-accent bg-accent/10 font-bold text-content" : "border-transparent text-muted hover:text-content"}`}>{label}</button>)}
        </nav>
        <div className="flex w-full min-w-0 items-center gap-2 empty:hidden sm:w-auto">
          {tab !== "palmares" && seasons.length > 0 && <select aria-label="Saison" value={seasonLabel} onChange={(e) => { setSeasonLabel(e.target.value); setPhase(null); setRound("all"); }} className="min-h-11 min-w-0 flex-1 rounded-xl border border-line/15 bg-surface px-3 text-base sm:text-sm">{seasons.map((s) => <option key={s.id}>{s.label}</option>)}</select>}
          <CompetitionSyncButton competition={comp} season={seasonLabel || null} />
        </div>
      </div>

      {tab !== "palmares" && <SeasonNotice unpublished={unpublishedSeasons} season={activeSeason} matchCount={matches.length} loading={seasonLoading} error={dataError} />}
      {tab !== "palmares" && dataError && <p className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">Impossible de charger les données de cette saison : {dataError}</p>}
      {tab !== "palmares" && fifaTimeCorrected && <p className="mb-5 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-xs text-muted">Les horaires de cette page suivent le programme officiel FIFA. Certaines fiches de match peuvent encore afficher l’ancien horaire du fournisseur.</p>}
      {partialCompetition && <p className="mb-5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100"><b>Données partielles.</b> Seuls les matchs de la sélection belge sont disponibles pour le moment ; le classement et le tableau complets arriveront prochainement.<AdminHint>lancer la synchronisation de base de cette compétition.</AdminHint></p>}
      {tab !== "palmares" && showLoader && <div className="h-72 animate-pulse rounded-3xl bg-surface" />}

      {tab === "palmares" && honours && <CompetitionHonours honours={honours} seasons={seasons} onOpenSeason={(label) => { setSeasonLabel(label); setPhase(null); setRound("all"); setTab("overview"); }} />}

      {showMatchData && tab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-3">
            {partialCompetition ? (
              <Card title="Classement à venir">
                <div className="flex h-full flex-col justify-center rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
                  <div className="text-lg font-black text-amber-200">Vue volontairement limitée</div>
                  <p className="mt-2 text-xs leading-5 text-muted">Belfoot affiche les matchs déjà connus, sans fabriquer de classement à partir d'un sous-ensemble incomplet.</p>
                </div>
              </Card>
            ) : isNationsLeague && nationsGroups.length ? (
              <Card title={`Classements — Ligue ${nationsDivision}`} onSee={() => setTab("classement")}>
                <NationsLeagueStandings groups={nationsGroups} clubs={clubsMap} division={nationsDivision} onDivisionChange={setNationsDivision} compact />
              </Card>
            ) : groupTables.length ? (
              <Card title={L("std.groups", "Phase de groupes")} onSee={() => setTab("classement")}>
                <GroupStandings groups={groupTables} clubs={clubsMap} entityLabel={isInternational ? "Sélection" : null} compact L={L} />
              </Card>
            ) : phaseIsKnockout ? (
              <Card title={L("cup.currentRound", "Tour sélectionné")} onSee={() => setTab("classement")}>
                <div className="flex h-full flex-col justify-center rounded-xl border border-accent/15 bg-accent/5 p-4">
                  <div className="text-2xl font-black">{phaseLabel(curPhase) || "—"}</div>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted"><span><b className="text-content">{phaseMatches.length}</b> matchs</span><span><b className="text-content">{phaseFinished.length}</b> terminés</span>{knockout.live.length > 0 && <span className="font-bold text-red-300">{knockout.live.length} en direct</span>}</div>
                  {phaseMatches.length > 0 && <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Matchs terminés dans ce tour" aria-valuemin={0} aria-valuemax={phaseMatches.length} aria-valuenow={phaseFinished.length}><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, phaseFinished.length / phaseMatches.length * 100)}%` }} /></div>}
                  <p className="mt-3 text-xs text-muted">{L("cup.noPointsShort", "Format à élimination directe, sans classement à points.")}</p>
                </div>
              </Card>
            ) : (
              <Card title={europeanClubCompetition ? "Course au Top 8" : L("comp.top5", "Classement — Top 5")} onSee={() => setTab("classement")}>
                <div className="flex h-full flex-col">
                  <div className="flex flex-1 flex-col">
                    {standings.length === 0 ? <p className="py-3 text-muted">—</p> : europeanClubCompetition ? (() => {
                      const top = standings.slice(0, 8).map((r, i) => ({ r, pos: i + 1 }));
                      const shown = new Set(top.map((x) => x.r.club));
                      const belOutside = standings.map((r, i) => ({ r, pos: i + 1 })).filter((x) => !shown.has(x.r.club) && isBelgianClubCountry(clubsMap[x.r.club]?.ext?.country));
                      const erow = ({ r, pos }) => {
                        const bel = isBelgianClubCountry(clubsMap[r.club]?.ext?.country);
                        const z = zoneFor(pos) || { color: pos <= 8 ? "#34d399" : pos <= 24 ? "#fbbf24" : "#f87171" };
                        return (
                          <div key={r.club} className={`flex min-w-0 items-center gap-2 px-1.5 py-2 ${bel ? "bg-gradient-to-r from-red-500/[0.18] via-amber-300/[0.07] to-transparent shadow-[inset_3px_0_0_rgba(252,211,77,.9)]" : ""}`}>
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-black tabular-nums" style={{ background: `${z.color}26`, color: z.color, boxShadow: `inset 0 0 0 1px ${z.color}55` }}>{pos}</span>
                            <StandingMovement movement={movement?.changes[r.club]} />
                            {clubsMap[r.club]?.logo_url && <img src={clubsMap[r.club].logo_url} className="h-6 w-6 shrink-0 object-contain" alt="" />}
                            <Link prefetch={false} href={clubHref(r.club)} className={`min-w-0 flex-1 truncate font-semibold hover:text-accent ${bel ? "text-amber-100" : ""}`}>{clubName(r.club)}</Link>
                            {bel && <span className="shrink-0 text-xs" title="Club belge">🇧🇪</span>}
                            <FormDots res={clubForm(phaseFinished, r.club)} />
                            <b className="w-8 shrink-0 text-right tabular-nums">{r.pts}</b>
                          </div>
                        );
                      };
                      return (
                        <div className="divide-y divide-white/[0.05]">
                          {top.map(erow)}
                          {belOutside.length > 0 && <div key="sep" className="py-1 text-center text-sm leading-none text-muted/60">⋯</div>}
                          {belOutside.map(erow)}
                        </div>
                      );
                    })() : (
                      <div className="flex flex-1 flex-col justify-between gap-1">
                        {standings.slice(0, 5).map((r, i) => { const z = zoneFor(i + 1); return (
                          <div key={r.club} className="group flex min-w-0 items-center gap-2 rounded-xl border border-white/[0.035] bg-gradient-to-r from-white/[0.045] to-transparent px-2 py-1.5 transition hover:border-accent/20 hover:bg-white/[0.06]">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-black" style={z ? { borderColor: `${z.color}80`, background: `${z.color}22`, color: z.color } : { borderColor: "rgba(148,163,184,0.5)", background: "rgba(148,163,184,0.2)", color: "rgb(226,232,240)" }}>{i + 1}</span>
                            <StandingMovement movement={movement?.changes[r.club]} />
                            {clubsMap[r.club]?.logo_url && <img src={clubsMap[r.club].logo_url} className="h-6 w-6 shrink-0 object-contain" alt="" />}
                            <Link prefetch={false} href={clubHref(r.club)} className="min-w-0 flex-1 truncate font-semibold hover:text-accent">{clubName(r.club)}</Link>
                            <FormDots res={clubForm(phaseFinished, r.club)} />
                            <b className="min-w-9 rounded-lg bg-white/[0.06] px-1.5 py-1 text-center tabular-nums">{r.pts}</b>
                          </div>); })}
                      </div>
                    )}
                  </div>
                  {europeanClubCompetition ? <div className="mt-3 rounded-lg border border-amber-300/15 bg-amber-300/[0.05] px-2.5 py-2 text-[10px] text-muted"><b className="text-amber-200">9–24</b> disputent les barrages. Le classement complet reste disponible dans l’onglet dédié.</div> : zones.length > 0 && <div className="mt-3 flex flex-wrap gap-x-2 gap-y-1 border-t border-line/10 pt-2 text-[10px] text-muted">{legendZones(zones).map((z, i) => <span key={i} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: z.color }} />{z.label}</span>)}</div>}
                  {movement && <p className="mt-2 text-[10px] text-muted">Évolution depuis le début de la journée {movement.round}.</p>}
                </div>
              </Card>
            )}
            <Card title={phaseIsKnockout ? `${knockout.live.length ? "En direct et résultats" : L("comp.results", "Résultats")} — ${phaseLabel(curPhase) || L("cup.round", "Tour")}` : (lastRound >= 0 ? `${L("comp.results", "Résultats")} — ${L("comp.round", "Journée")} ${lastRound}` : L("comp.results", "Derniers résultats"))} onSee={() => setTab("matchs")}>
              <div className="space-y-1.5">{overviewResults.map((m) => <OverviewMatch key={m.id} match={m} />)}{overviewResults.length === 0 && <p className="text-sm text-muted">Aucun résultat pour ce tour pour le moment.</p>}</div>
            </Card>
            <Card title={!phaseIsKnockout && Number.isFinite(nextRound) ? `${L("comp.upcoming", "Prochaine journée")} — J${nextRound}` : L("comp.upcoming", "Prochains matchs")} onSee={() => setTab("matchs")} bgKey="upcoming">
              {overviewUpcoming.length ? <div className="space-y-1.5">{overviewUpcoming.map((m) => <OverviewMatch key={m.id} match={m} />)}</div>
                : <div className="flex flex-col items-center gap-2 py-10 text-muted"><Calendar className="h-6 w-6" /><span className="text-sm">{allFinished ? L("empty.season", "Saison terminée") : L("empty.upcoming", "Aucun match à venir")}</span></div>}
            </Card>
          </div>

          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted"><span className="h-3 w-1 rounded bg-accent" />{L("comp.leaders", "Les leaders")}</div>
            {seasonLoading ? <p className="rounded-xl border border-line/10 bg-surface p-4 text-sm text-muted" role="status">Chargement des statistiques des joueurs…</p> : dataError ? <p className="rounded-xl border border-line/10 bg-surface p-4 text-sm text-muted">Statistiques des joueurs indisponibles pour le moment.</p> : <><div className="grid gap-3 sm:grid-cols-3">
              {["scorers", "assists"].map((key) => {
                const scorer = key === "scorers";
                const variant = scorer ? "topscorer" : "topassist";
                const onClick = () => goStats(scorer ? "buteurs" : "passeurs");
                if (eventFallback[key]) {
                  const row = eventLeaders[key][0];
                  return <LeaderCard key={key} title={scorer ? "Buteurs · indicatif" : "Passeurs · indicatif"} x={row ? { p: { name: row.name, club_id: row.clubId }, st: {} } : null} unit={row?.total} onClick={onClick} variant={variant} />;
                }
                const leader = scorer ? topScorer : topAssist;
                return <LeaderCard key={key} title={scorer ? L("comp.topscorer", "Meilleur buteur") : L("comp.topassist", "Meilleur passeur")} x={leader} unit={scorer ? leader?.st.goals : leader?.st.assists} onClick={onClick} variant={variant} />;
              })}
              <LeaderCard title={L("comp.cleansheets", "Matchs sans encaisser")} x={topCS} unit={topCS?.v} onClick={() => goStats("cleansheets")} variant="cleansheet" />
            </div>
            {fromEvents ? <p className="mt-2 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs text-muted">Classements indicatifs issus des événements enregistrés, susceptibles d’être incomplets. Les buts contre leur camp sont exclus.</p> : !withStats.length && <p className="mt-2 rounded-xl border border-dashed border-line/15 bg-surface/30 px-3 py-2 text-xs text-muted">Les fonds personnalisés restent visibles. Les noms et chiffres apparaîtront après l’import des effectifs et des statistiques.</p>}</>}
          </div>

          {transfers.length > 0 && <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted"><span className="h-3 w-1 rounded bg-accent" />Top 5 transferts · {seasonLabel}</div>
            <div className="grid gap-2 lg:grid-cols-5">
              {transfers.map((transfer) => <Link prefetch={false} key={transfer.id} href={transfer.player_id ? `/players/${transfer.player_id}` : "#"} className="rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/40 p-3 transition hover:border-accent/40">
                <div className="truncate text-sm font-black">{transfer.player_name}</div>
                <div className="mt-2 flex items-center gap-1 text-[11px] text-muted"><span className="min-w-0 flex-1 truncate">{transfer.from_club_name || "Libre"}</span><span className="shrink-0 text-accent">→</span><span className="min-w-0 flex-1 truncate text-right text-content">{transfer.to_club_name || "Libre"}</span></div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-line/10 pt-2 text-[10px] text-muted"><span>{new Date(`${transfer.transfer_date}T12:00:00`).toLocaleDateString("fr-BE", { day: "numeric", month: "short" })}</span>{transferTypeLabel(transfer.transfer_type) && <span className="max-w-[60%] truncate rounded-full bg-white/[0.05] px-2 py-0.5">{transferTypeLabel(transfer.transfer_type)}</span>}</div>
              </Link>)}
            </div>
          </div>}

          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted"><span className="h-3 w-1 rounded bg-accent" />{L("comp.otherstats", "Autres statistiques")}</div>
            {phaseIsKnockout ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/40 p-4"><div className="text-xs font-bold uppercase tracking-wider text-muted">{L("cup.roundMatches", "Matchs du tour")}</div><b className="mt-2 block text-2xl">{phaseMatches.length}</b></div>
                <div className="rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/40 p-4"><div className="text-xs font-bold uppercase tracking-wider text-muted">{L("cup.roundGoals", "Buts du tour")}</div><b className="mt-2 block text-2xl">{goals}</b></div>
                <button onClick={() => setTab("classement")} className="rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/40 p-4 text-left transition hover:border-accent/40"><div className="text-xs font-bold uppercase tracking-wider text-muted">{L("cup.allRounds", "Tous les tours")}</div><b className="mt-2 block text-2xl">{phases.length}</b></button>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                <Link prefetch={false} href={inForm ? clubHref(inForm.club) : "#"} className="block rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/40 p-4 transition hover:border-accent/40"><div className="text-xs font-bold uppercase tracking-wider text-muted">🔥 {isInternational ? "Sélection en forme" : L("comp.inform", "Club en forme")}</div>{inForm ? <div className="mt-2"><ClubChip id={inForm.club} /><div className="mt-1 flex gap-1 text-xs">{inForm.res.map((r, i) => <span key={i} className={`rounded px-1 ${r === "V" ? "bg-green-500/20 text-green-400" : r === "N" ? "bg-white/10 text-muted" : "bg-red-500/20 text-red-400"}`}>{r}</span>)}</div></div> : <p className="mt-2 text-sm text-muted">—</p>}</Link>
                <button onClick={() => setTab("classement")} className="rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/40 p-4 text-left transition hover:border-accent/40"><div className="text-xs font-bold uppercase tracking-wider text-muted">{L("stat.bestatk", "Meilleure attaque")}</div>{bestAtk ? <div className="mt-2 flex items-center justify-between"><ClubChip id={bestAtk.club} /><b className="text-xl">{bestAtk.gf}</b></div> : <p className="mt-2 text-sm text-muted">—</p>}</button>
                <button onClick={() => setTab("classement")} className="rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/40 p-4 text-left transition hover:border-accent/40"><div className="text-xs font-bold uppercase tracking-wider text-muted">{L("stat.bestdef", "Meilleure défense")}</div>{bestDef ? <div className="mt-2 flex items-center justify-between"><ClubChip id={bestDef.club} /><b className="text-xl">{bestDef.ga}</b></div> : <p className="mt-2 text-sm text-muted">—</p>}</button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-line/10 pt-4 text-center text-xs text-muted sm:grid-cols-4">
            <div><b className="block text-base text-content">{clubsList.length}</b>{isInternational ? "sélections" : L("nav.clubs", "clubs")}</div>
            <div><b className="block text-base text-content">{seasonMatches.length}</b>{L("nav.matchs", "matchs")}</div>
            <div><b className="block text-base text-content">{seasonLoading || dataError ? "—" : rosterPlayers.length}</b>{L("nav.joueurs", "joueurs")}</div>
            <div><b className="block text-base text-content">{seasons.length}</b>saisons</div>
          </div>
        </div>
      )}

      {showMatchData && tab === "matchs" && (
        <div>
          <div className="mb-4"><FifaU17Fixtures enabled={comp?.id === "d7088941-8ca5-4d6f-aa3d-c3724d44ba2b" && seasonLabel === "2026-2027"} matches={seasonMatches} clubs={clubsMap} /></div>
          <PhaseChips />
          <div className="mb-4 flex sm:justify-end"><div className="inline-flex w-full rounded-xl border border-line/10 bg-surface p-1 sm:w-auto"><button onClick={() => chooseMatchView("calendar")} className={`order-1 flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold sm:order-2 sm:flex-none sm:py-1.5 ${matchView === "calendar" ? "bg-accent text-white" : "text-muted hover:text-content"}`}><CalendarDays className="h-3.5 w-3.5" />Calendrier</button><button onClick={() => chooseMatchView("list")} className={`order-2 flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold sm:order-1 sm:flex-none sm:py-1.5 ${matchView === "list" ? "bg-accent text-white" : "text-muted hover:text-content"}`}><List className="h-3.5 w-3.5" />Liste</button></div></div>
          {matchView === "calendar" ? <SeasonCalendar matches={phaseMatches} clubs={clubsMap} selectedRound={round} onRoundChange={setRound} /> : <>
            {rounds.length > 1 && <select value={round} onChange={(event) => setRound(event.target.value)} className="mb-4 w-full rounded-xl border border-line/10 bg-surface px-3 py-2 text-sm sm:hidden"><option value="all">{L("filter.allRounds", "Toutes les journées")}</option>{rounds.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>}
            {rounds.length > 1 && <div className="mb-4 hidden flex-wrap gap-1 sm:flex"><button onClick={() => setRound("all")} className={`rounded-full border px-3 py-1 text-xs ${round === "all" ? "border-accent bg-accent/10 text-accent" : "border-line/20 text-muted"}`}>{L("filter.all", "Tout")}</button>{rounds.map((r) => <button key={r.key} onClick={() => setRound(r.key)} className={`rounded-full border px-3 py-1 text-xs ${round === r.key ? "border-accent bg-accent/10 text-accent" : "border-line/20 text-muted"}`}>{r.num != null ? `J${r.num}` : r.label}</button>)}</div>}
            {grouped.map((g) => {
              const ds = g.items.map((m) => m.kickoff).filter(Boolean).sort();
              const range = ds.length ? new Date(ds[0]).toLocaleDateString("fr-BE", { day: "numeric", month: "short" }) + (ds[0].slice(0, 10) !== ds[ds.length - 1].slice(0, 10) ? " – " + new Date(ds[ds.length - 1]).toLocaleDateString("fr-BE", { day: "numeric", month: "short" }) : "") : "";
              return (
                <details key={g.label} open className="group/round mb-5">
                  <summary className="mb-2 flex cursor-pointer list-none items-baseline gap-2 rounded-lg py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                    <span aria-hidden="true" className="text-muted transition-transform group-open/round:rotate-90">▶</span>
                    <span className="text-xs font-bold uppercase tracking-wider text-muted">{g.label}</span>
                    {range && <span className="text-[11px] text-muted/60">{range}</span>}
                    <span className="ml-auto text-[11px] text-muted">{g.items.length} match{g.items.length > 1 ? "s" : ""}</span>
                  </summary>
                  <div className="space-y-2">{g.items.map((m) => {
                    const belgian = europeanClubCompetition && [m.home_club_id, m.away_club_id].some((id) => isBelgianClubCountry(clubsMap[id]?.ext?.country));
                    return <div key={m.id} className={belgian ? "rounded-xl border-l-4 border-amber-400 bg-amber-400/10 pl-1" : undefined}>
                      {belgian && <div className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">Club belge</div>}
                      <MatchRow m={m} clubs={clubsMap} href={`/matchs/${m.id}`} />
                    </div>;
                  })}</div>
                </details>
              );
            })}
            {shownMatches.length === 0 && <p className="text-muted">{L("empty.matches", "Aucun match.")}</p>}
          </>}
        </div>
      )}

      {showMatchData && tab === "classement" && <div className="mb-4 space-y-4"><FifaU17Fixtures enabled={comp?.id === "d7088941-8ca5-4d6f-aa3d-c3724d44ba2b" && seasonLabel === "2026-2027"} matches={seasonMatches} clubs={clubsMap} /><UefaYouthDraw competition={comp} season={seasonLabel} /><FifaOfficialPrograms competition={comp} season={seasonLabel} matches={seasonMatches} clubs={clubsMap} /></div>}
      {showMatchData && tab === "classement" && (partialCompetition
        ? <div className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-6 text-center"><div className="font-black text-amber-200">Classement indisponible pour le moment</div><p className="mt-2 text-sm text-muted">Il sera affiché dès que toutes les équipes et tous les matchs seront disponibles.<AdminHint>lancer la synchronisation complète et contrôlée depuis l’administration.</AdminHint></p></div>
        : isNationsLeague && nationsGroups.length
        ? <div className="space-y-7"><NationsLeagueStandings groups={nationsGroups} clubs={clubsMap} division={nationsDivision} onDivisionChange={setNationsDivision} />{knockoutPhases.length > 0 && <section><h2 className="mb-3 text-sm font-black uppercase tracking-wider text-muted">Phase finale et barrages</h2><CupRounds highlight={(clubId) => europeanClubCompetition && isBelgianClubCountry(clubsMap[clubId]?.ext?.country)} matches={seasonMatches} clubs={clubsMap} phases={knockoutPhases} activePhase={knockoutPhases.includes(curPhase) ? curPhase : knockoutPhases[0]} onPhaseChange={(next) => { setPhase(next); setRound("all"); }} L={L} /></section>}</div>
        : isCup
        ? <CupRounds highlight={(clubId) => europeanClubCompetition && isBelgianClubCountry(clubsMap[clubId]?.ext?.country)} matches={seasonMatches} clubs={clubsMap} phases={phases} activePhase={curPhase} onPhaseChange={(next) => { setPhase(next); setRound("all"); }} L={L} />
        : isHybrid
          ? <div><PhaseChips />{phaseIsKnockout
            ? <CupRounds highlight={(clubId) => europeanClubCompetition && isBelgianClubCountry(clubsMap[clubId]?.ext?.country)} matches={seasonMatches} clubs={clubsMap} phases={knockoutPhases} activePhase={curPhase} onPhaseChange={(next) => { setPhase(next); setRound("all"); }} showPhaseSelector={false} L={L} bracketExtras={fifaBracketExtras} />
            : (groupTables.length ? <GroupStandings groups={groupTables} clubs={clubsMap} entityLabel={isInternational ? "Sélection" : null} L={L} /> : (isInternational && standings.length === 0 ? <p className="rounded-xl border border-line/10 bg-surface/40 p-4 text-sm text-muted">Le classement apparaîtra lorsque des matchs auront été joués.</p> : <StandingsTable standings={standings} clubs={clubsMap} zones={zones} L={L} movement={movement} entityLabel={isInternational ? "Sélection" : null} highlight={(clubId) => europeanClubCompetition && isBelgianClubCountry(clubsMap[clubId]?.ext?.country)} />))}</div>
          : <div><PhaseChips />{groupTables.length ? <GroupStandings groups={groupTables} clubs={clubsMap} entityLabel={isInternational ? "Sélection" : null} L={L} /> : (isInternational && standings.length === 0 ? <p className="rounded-xl border border-line/10 bg-surface/40 p-4 text-sm text-muted">Le classement apparaîtra lorsque des matchs auront été joués.</p> : <StandingsTable standings={standings} clubs={clubsMap} zones={zones} L={L} movement={movement} entityLabel={isInternational ? "Sélection" : null} highlight={(clubId) => europeanClubCompetition && isBelgianClubCountry(clubsMap[clubId]?.ext?.country)} />)}</div>)}

      {showMatchData && tab === "clubs" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {clubsList.map((c) => { const belgian = europeanClubCompetition && String(c.ext?.country || "").toLowerCase() === "belgium"; return <Link prefetch={false} key={c.id} href={clubHref(c.id)} className={`flex items-center gap-3 rounded-xl border bg-surface p-3 transition hover:border-accent/40 ${belgian ? "border-amber-300/35 ring-1 ring-amber-300/10" : "border-line/10"}`}>{c.logo_url && <img src={c.logo_url} className="h-8 w-8 object-contain" alt="" />}<span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>{belgian && <span className="shrink-0 rounded-full bg-amber-300/10 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-amber-200">🇧🇪 Belge</span>}</Link>; })}
          {clubsList.length === 0 && <p className="text-muted">{isInternational ? "Aucune sélection." : L("empty.clubs", "Aucun club.")}</p>}
        </div>
      )}

      {!seasonLoading && tab === "joueurs" && (
        selClub === null ? (<div>{partialNationalRoster && <p className="mb-3 text-xs text-muted">Pour les sélections sans liste FIFA, les joueurs affichés proviennent des feuilles de match disponibles et peuvent être incomplets.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[...clubsList].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
              <button key={c.id} onClick={() => { setSelClub(c.id); setPosFilter("all"); }} className="rounded-2xl border border-line/10 bg-surface p-4 text-center transition hover:border-accent/40">{c.logo_url && <img src={c.logo_url} className="mx-auto h-14 w-14 object-contain" alt="" />}<div className="mt-2 font-bold">{c.name}</div><div className="text-xs text-muted">{fifaSquad && c.id === FIFA_U17_TEAM_ID ? "21 joueurs · liste FIFA" : partialNationalRoster ? (matchRosters.get(c.id)?.size ? `${matchRosters.get(c.id).size} joueurs sur les feuilles` : "Effectif indisponible") : `${rosterPlayers.filter((p) => rosterClubId(p) === c.id).length} ${L("nav.joueurs", "joueurs")}`}</div></button>
            ))}
            {clubsList.length === 0 && <p className="text-muted">{L("empty.players", "Aucun joueur.")}</p>}
          </div></div>
        ) : (() => {
          const POS_LABEL = { all: L("pos.all", "Tous"), Goalkeeper: L("pos.gk", "Gardiens"), Defender: L("pos.def", "Défenseurs"), Midfielder: L("pos.mid", "Milieux"), Attacker: L("pos.fwd", "Attaquants") };
          const roster = partialNationalRoster ? [...(matchRosters.get(selClub)?.values() || [])] : rosterPlayers.filter((p) => (selClub === "__none__" ? !rosterClubId(p) : rosterClubId(p) === selClub));
          const shown = roster.filter((p) => posFilter === "all" || (membershipByPlayer.get(p.id)?.position || p.position) === posFilter).sort((a, b) => (POS[membershipByPlayer.get(a.id)?.position || a.position] ?? 9) - (POS[membershipByPlayer.get(b.id)?.position || b.position] ?? 9) || (a.name || "").localeCompare(b.name || ""));
          return (
            <div>
              <div className="mb-3 flex items-center gap-3"><button onClick={() => setSelClub(null)} className="text-sm text-muted hover:text-content">← {isInternational ? "Sélections" : L("nav.clubs", "Clubs")}</button><span className="flex items-center gap-2 font-bold">{clubsMap[selClub]?.logo_url && <img src={clubsMap[selClub].logo_url} className="h-6 w-6 object-contain" alt="" />}{clubName(selClub)}</span></div>
              {partialNationalRoster && !(fifaSquad && selClub === FIFA_U17_TEAM_ID) && clubsMap[selClub]?.national_followed && <p className="mb-4 rounded-xl border border-line/10 bg-surface p-3 text-xs text-muted">Les joueurs ci-dessous proviennent des feuilles de ce tournoi. <Link prefetch={false} className="font-bold text-amber-300 underline" href={`/diables-rouges/selection?equipe=${selClub}`}>Voir aussi la sélection actuelle</Link>, qui peut concerner un autre rassemblement.</p>}
              {fifaSquad && selClub === FIFA_U17_TEAM_ID ? <FifaTournamentSquad snapshot={fifaSquad} /> : <><div className="mb-4 flex flex-wrap gap-1">{["all", "Goalkeeper", "Defender", "Midfielder", "Attacker"].map((pf) => <button key={pf} onClick={() => setPosFilter(pf)} className={`rounded-full border px-3 py-1 text-xs ${posFilter === pf ? "border-accent bg-accent/10 text-accent" : "border-line/20 text-muted"}`}>{POS_LABEL[pf]}</button>)}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {shown.map((p) => { const age = playerAge(p); const membership = membershipByPlayer.get(p.id); const nationalities = nationalityBadges(p.nationality); const Card = p.id ? Link : "div"; return <Card key={p.id || p.rosterKey} {...(p.id ? { href: `/players/${p.id}` } : {})} className="rounded-2xl border border-line/10 bg-surface p-3 text-center transition hover:border-accent/40"><img src={p.photo_url || ""} className="mx-auto h-16 w-16 rounded-full object-cover" alt="" /><div className="mt-2 truncate text-sm font-bold">{p.name}</div><div className="text-xs text-muted">{[positionLabel(membership?.position || p.position), age ? `${age} ans` : null].filter(Boolean).join(" · ")}</div>{nationalities.length > 0 && <div className="mt-1 flex justify-center gap-1">{nationalities.map((nationality) => nationality.flagUrl ? <img key={`${nationality.code}-${nationality.label}`} src={nationality.flagUrl} title={nationality.label} alt={nationality.label} className="h-3 w-4 rounded-[2px] object-cover" /> : <span key={nationality.label} title={nationality.label}>🌍</span>)}</div>}{!p.id && <div className="mt-1 text-xs text-muted">Fiche non reliée</div>}</Card>; })}
                {shown.length === 0 && <p className="text-muted">{partialNationalRoster ? "Aucun joueur identifié dans les feuilles de match disponibles." : L("empty.players", "Aucun joueur.")}</p>}
              </div></>}
            </div>
          );
        })()
      )}

      {!seasonLoading && tab === "stats" && (
        <div className="space-y-5">
          <PhaseChips />
          <div className="relative overflow-hidden rounded-3xl border border-line/10 bg-gradient-to-r from-surface to-bg/40 px-5 py-6 sm:px-7">
            <div className="absolute -right-12 -top-20 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
            <div className="relative"><div className="text-[10px] font-bold uppercase tracking-[0.24em] text-accent">{seasonLabel}{curPhase ? ` · ${phaseLabel(curPhase)}` : ""}</div><h2 className="mt-1 text-2xl font-black sm:text-3xl">{statsConfig.title}</h2>{statsConfig.subtitle && <p className="mt-2 max-w-2xl text-sm text-muted">{statsConfig.subtitle}</p>}</div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {statsConfig.sections.filter((section) => section.enabled).map((section) => <StatsBlock key={section.key} section={section} />)}
          </div>
        </div>
      )}

      {!seasonLoading && tab === "transferts" && <CompetitionTransfers competition={comp} />}
    </div>
  );
}
