"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Crown,
  Flame,
  Globe2,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import MatchRow from "@/components/football/MatchRow";
import LiveScoreRibbon from "@/components/football/LiveScoreRibbon";
import HomeEditorial from "@/components/HomeEditorial";
import NationsLeagueStandings from "@/components/football/NationsLeagueStandings";
import { competitionPath } from "@/lib/competitionRoutes";
import { useHomeConfig } from "@/lib/homeSections";
import { useBelgiansAbroadConfig } from "@/lib/belgiansAbroad";
import { buildAbroadForm, loadAbroadFormData } from "@/lib/abroadForm";
import { computeStandings } from "@/lib/standings";
import { rankBelgianStandings } from "@/lib/belgianStandings";
import { supabase } from "@/lib/supabaseClient";
import { useVoteClock } from "@/lib/useVoteClock";
import { homeVoteSession } from "@/lib/voteWindow";
import { readAll } from "@/lib/readAll";
import { seasonScopedMatches, sortPublicSeasons } from "@/lib/publicSeasons";
import { mergeGroupStagePhases, phaseGroups } from "@/lib/groupedStandings";
import { isKnockoutPhase } from "@/lib/competitionType";
import { isMatchOver } from "@/lib/matchStatus";
import GroupStandings from "@/components/football/GroupStandings";
import { PUBLIC_MATCH_FIELDS, loadPlayerStatsForPlayers } from "@/lib/publicFootballData";
import { readFollowedPlayers, readOverviewCompetitions, readOverviewSeasons } from "@/lib/footballOverviewReads";
import { preferAssignedPlayerStats } from "@/lib/playerStats";
import { currentSeasonStart, seasonTotals } from "@/lib/belgiansRankings";
import { isBelgianFollowed } from "@/lib/playerIdentity";
import { clubNationalLeagues, resolvePlayerCountry, resolvePlayerLeague } from "@/lib/playerSnapshot";
import { isNationsLeagueCompetition, nationsLeagueGroups } from "@/lib/nationsLeague";
import { homeCompetitionTiles, rankHomeCompetitions } from "@/lib/homeCompetitionPriority";
import { homeCompetitionFormat, homeCurrentTournamentPhase } from "@/lib/homeCompetitionFormat";
import { homeBelgianMatches, homeBelgianRecentResults } from "@/lib/homeBelgianMatches";
import { phaseLabel } from "@/lib/phaseLabels";
import AdminHint from "@/components/AdminHint";

const normal = (value) => String(value || "").trim().toLocaleLowerCase("fr");
const year = (value) => Number((String(value || "").match(/\d{4}/) || [0])[0]);
const isBelgian = (value) => normal(value).startsWith("belg");
// Noms français depuis le 30/10/2026 (« Ligue Conférence » : avec accent).
const isEurope = (competition) => /(champions|europa|conf[ée]rence)/i.test(competition?.name || "");
const FOLLOWED_BELGIANS_SLIDE_ID = "followed-belgians";

// Saison en cours seulement, chiffres du balayage à défaut (lib/belgiansRankings.js),
// comme la page Belges : « En forme » affichait 83 matchs à A. Engels (toute la saison 2025).
function latestPlayerTotals(rows = [], leagueStats = null) {
  return seasonTotals(preferAssignedPlayerStats(rows), leagueStats);
}

async function loadHomeClubs(db, clubIds) {
  const ids = [...new Set(clubIds.filter(Boolean))];
  const clubs = {};
  for (let index = 0; index < ids.length; index += 400) {
    const { data, error } = await db.from("clubs")
      .select("id,name,logo_url,team_type,national_followed,national_category,ext").in("id", ids.slice(index, index + 400));
    if (error) throw error;
    for (const club of data || []) clubs[club.id] = club;
  }
  return clubs;
}

function loadHomeCompetitionMatches(db, competitionId, seasonId) {
  return readAll(() => {
    let query = db.from("matches").select(PUBLIC_MATCH_FIELDS).eq("competition_id", competitionId).order("kickoff", { ascending: false });
    if (seasonId) query = query.eq("season_id", seasonId);
    return query;
  });
}

function resolveHomePlayers(players, clubs, competitions, stats) {
  const competitionsById = Object.fromEntries(competitions.map((item) => [item.id, item]));
  const statsByPlayer = {};
  for (const row of stats) (statsByPlayer[row.player_id] ||= []).push(row);
  const clubLeagues = clubNationalLeagues(stats, competitionsById);
  return players.filter((player) => isBelgianFollowed(player, clubs[player.national_team_id])).map((player) => {
    const rows = statsByPlayer[player.id] || [];
    const club = clubs[player.club_id];
    const domesticBelgianClub = rows.some((row) => row.club_id === player.club_id && isBelgian(competitionsById[row.competition_id]?.ext?.country));
    const league = resolvePlayerLeague({ player, statRows: rows, competitionsById, clubLeagues });
    const country = resolvePlayerCountry({ player, club, league: league.competition }) || "";
    return { player, club, totals: latestPlayerTotals(rows, player.league_stats), country,
      competition: league.name || "Autres championnats", competitionData: league.competition, domesticBelgianClub };
  }).filter((item) => item.club && item.club.team_type !== "national" && !item.domesticBelgianClub
    && !isBelgian(item.club?.ext?.country || item.club?.ext?.team?.country) && !isBelgian(item.country));
}

function SectionTitle({ section, href, icon: Icon }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div className="flex min-w-0 items-start gap-2.5">
        {Icon && <Icon className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />}
        <div>
          <h2 className="text-xl font-black sm:text-2xl">{section.label}</h2>
          {section.subtitle && <p className="mt-0.5 max-w-2xl text-xs leading-5 text-muted sm:text-sm">{section.subtitle}</p>}
        </div>
      </div>
      {href && section.action && <Link href={href} className="hidden shrink-0 items-center gap-1 rounded-lg border border-line/15 px-3 py-2 text-xs font-bold transition hover:border-accent/50 sm:flex">{section.action}<ArrowRight className="h-3.5 w-3.5" /></Link>}
    </div>
  );
}

function EmptyBlock({ children }) {
  return <div className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-6 text-center text-sm text-muted">{children}</div>;
}

function PlayerPhoto({ player, className = "h-14 w-14" }) {
  return player?.photo_url
    ? <img src={player.photo_url} className={`${className} shrink-0 rounded-2xl object-cover`} alt="" />
    : <span className={`${className} flex shrink-0 items-center justify-center rounded-2xl bg-white/[0.06] font-black`}>{player?.name?.slice(0, 2)}</span>;
}

function HeroTitle({ value }) {
  const parts = String(value || "Les Belges. Partout dans le monde.").split(/(Partout)/i);
  return <>{parts.map((part, index) => /^partout$/i.test(part) ? <span key={index} className="text-amber-400">{part}</span> : part)}</>;
}

const mobileHomeLinks = [
  { href: "/", label: "Accueil" },
  { href: "/actus", label: "Actus" },
  { href: "/direct", label: "Directs" },
  { href: "/competitions", label: "Compétitions" },
  { href: "/diables-rouges", label: "Diables" },
  { href: "/belges-a-l-etranger", label: "Belges" },
  { href: "/forum", label: "Noyau" },
  { href: "/onze", label: "Le 11" },
];

function HomeBanner({ hero, players, playerCount, leagueCount }) {
  return (
    <section data-force-dark="" className="relative mb-5 overflow-hidden rounded-3xl border border-sky-400/15 bg-[linear-gradient(115deg,rgba(5,19,36,.98),rgba(8,28,49,.94),rgba(4,15,29,.98))] px-4 py-5 shadow-[0_30px_90px_-55px_rgba(56,189,248,.7)] sm:px-6 lg:px-7 lg:py-4">
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.05)_1px,transparent_1px)] [background-size:38px_38px]" />
      {hero.image_url ? (
        <img src={hero.image_url} className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[62%] object-cover object-right opacity-90 [mask-image:linear-gradient(to_right,transparent,black_45%)] sm:block lg:w-[82%] lg:object-[right_24%] lg:[mask-image:linear-gradient(to_right,transparent_42%,black_62%)]" alt="" />
      ) : (
        <div aria-hidden className="pointer-events-none absolute bottom-0 right-3 hidden h-[90%] w-[46%] sm:block">
          {players.filter(({ player }) => player.photo_url).map(({ player }, index) => (
            <img key={player.id} src={player.photo_url} alt="" className="absolute bottom-0 h-[72%] w-[42%] rounded-t-[5rem] object-cover object-top opacity-90 shadow-2xl"
              style={{ left: `${index * 28}%`, zIndex: 3 - index, transform: `translateY(${index === 1 ? 0 : 24}px)` }} />
          ))}
        </div>
      )}
      <div className="relative z-10 sm:max-w-[64%] lg:max-w-[55%]">
        <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.24em] text-sky-300"><Sparkles aria-hidden size={14} />{hero.kicker}</p>
        <h1 className="mt-2.5 max-w-xl whitespace-pre-line text-[clamp(1.45rem,6.7vw,2.15rem)] font-black uppercase leading-[1.02] lg:mt-2 lg:text-[clamp(1.95rem,3vw,2.5rem)]"><HeroTitle value={hero.title} /></h1>
        <p className="mt-2 max-w-xl text-xs leading-5 text-slate-300 lg:mt-1.5 lg:leading-4">{hero.subtitle}</p>
        <div className="mt-3 flex flex-wrap gap-2 lg:mt-2">
          {hero.primary_label && hero.primary_url && <Link href={hero.primary_url} prefetch={false} className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 transition hover:brightness-110 sm:px-4 lg:py-1.5">{hero.primary_label}<ArrowRight aria-hidden size={16} /></Link>}
          {hero.secondary_label && hero.secondary_url && <Link href={hero.secondary_url} prefetch={false} className="inline-flex items-center rounded-xl border border-white/20 bg-white/[0.035] px-3 py-2 text-xs font-bold transition hover:border-sky-300/50 sm:px-4 lg:py-1.5">{hero.secondary_label}</Link>}
        </div>
        <dl aria-label="Belfoot en chiffres" className="mt-4 grid max-w-md grid-cols-3 divide-x divide-white/10 lg:mt-2 lg:max-w-lg">
          <div className="flex flex-col pr-3 sm:pr-5"><dt className="text-xs leading-4 text-slate-300">Belges suivis</dt><dd className="order-first text-2xl font-black text-amber-300 lg:text-xl lg:leading-6">{playerCount ?? "—"}</dd></div>
          <div className="flex flex-col px-3 sm:px-5"><dt className="text-xs leading-4 text-slate-300">Championnats couverts</dt><dd className="order-first text-2xl font-black lg:text-xl lg:leading-6">{leagueCount ?? "—"}</dd></div>
          <div className="flex flex-col pl-3 sm:pl-5"><dt className="text-xs leading-4 text-slate-300">Passion commune 🇧🇪</dt><dd className="order-first text-2xl font-black lg:text-xl lg:leading-6">1</dd></div>
        </dl>
      </div>
    </section>
  );
}

export default function HomeClient({ news, newsError }) {
  const config = useHomeConfig();
  const [homeLiveNow, setHomeLiveNow] = useState(null);
  const abroadConfig = useBelgiansAbroadConfig();
  const [abroadForm, setAbroadForm] = useState({ loading: true, error: false, allForm: [], form: [] });
  const configuredCompetitionIds = (config.competition_carousel?.competition_ids || []).join(",");
  const featuredCompetitionId = config.competition_carousel?.featured_competition_id || "";
  const [data, setData] = useState({ loading: true, matches: [], clubs: {}, competitions: [], seasons: [], players: [], stats: [] });
  const [editorial, setEditorial] = useState({ communityLoading: true, communityError: false, votwSessions: [], topics: [] });
  const voteClock = useVoteClock(editorial.votwSessions);
  const [sportError, setSportError] = useState(false);
  const [bannerCounts, setBannerCounts] = useState(null);
  const [competitionsReady, setCompetitionsReady] = useState(false);
  const [activeCompetitionId, setActiveCompetitionId] = useState("");
  const [homeNationsDivision, setHomeNationsDivision] = useState("A");
  const [competitionPreviews, setCompetitionPreviews] = useState({});

  // Le classement est chargé indépendamment du reste de l'accueil.
  useEffect(() => {
    let active = true;
    loadAbroadFormData(supabase).then((data) => {
      if (active) setAbroadForm({ loading: false, error: data.performancesUnavailable, limited: data.performancesLimited, ...buildAbroadForm(data) });
    }).catch(() => { if (active) setAbroadForm({ loading: false, error: true, allForm: [], form: [] }); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const votes = supabase.from("votw_sessions").select("id,matchday,season_label,formation,status,opens_at,closes_at,kind").order("created_at", { ascending: false }).limit(5);
    const topics = supabase.from("forum_topics").select("id,title,author_name,last_activity").order("last_activity", { ascending: false }).limit(4);
    Promise.all([votes, topics]).then(([voteResult, topicResult]) => { if (active) setEditorial((current) => ({ ...current, communityLoading: false, communityError: Boolean(voteResult.error || topicResult.error), votwSessions: voteResult.data || [], topics: topicResult.data || [] })); }).catch(() => { if (active) setEditorial((current) => ({ ...current, communityLoading: false, communityError: true })); });
    return () => { active = false; };
  }, []);

  useEffect(() => { let active = true; (async () => {
    setSportError(false);
    const competitionPromise = readOverviewCompetitions(supabase);
    competitionPromise.then((result) => {
      if (active && !result.error) {
        setData((current) => ({ ...current, competitions: result.data || [] }));
        setCompetitionsReady(true);
      }
    }).catch(() => {});
    const now = Date.now();
    const from = new Date(now - 14 * 86400000).toISOString();
    const to = new Date(now + 14 * 86400000).toISOString();
    const recentMatchesPromise = competitionPromise.then((result) => {
      if (result.error) return { data: null, error: result.error };
      const requested = new Set(configuredCompetitionIds.split(",").filter(Boolean));
      if (featuredCompetitionId) requested.add(featuredCompetitionId);
      // Le bloc « Belges à suivre » utilise aussi les matchs proches : conserver
      // toutes les compétitions publiques même si le carrousel est restreint.
      const ids = (result.data || []).filter((competition) => competition.public_visible !== false || requested.has(competition.id)).map((competition) => competition.id);
      if (!ids.length) return { data: [], error: null };
      return readAll(() => supabase.from("matches").select(PUBLIC_MATCH_FIELDS).in("competition_id", ids).gte("kickoff", from).lte("kickoff", to).order("kickoff", { ascending: false }));
    });
    const playersPromise = readFollowedPlayers(supabase);
    const statsPromise = playersPromise.then((result) => {
      if (result.error) throw result.error;
      return loadPlayerStatsForPlayers(supabase, (result.data || []).map((player) => player.id), { sinceSeason: currentSeasonStart() });
    }).then((data) => ({ data }), (error) => ({ error }));
    const trackedClubsPromise = playersPromise.then(({ data, error }) => {
      if (error) throw error;
      return loadHomeClubs(supabase, (data || []).flatMap((player) => [player.club_id, player.national_team_id]));
    });
    Promise.all([playersPromise, competitionPromise, statsPromise, trackedClubsPromise]).then(([players, competitions, stats, clubs]) => {
      if (!active || players.error || competitions.error || stats.error) return;
      const followed = resolveHomePlayers(players.data || [], clubs, competitions.data || [], stats.data || []);
      setBannerCounts({
        players: followed.length,
        leagues: new Set(followed.filter((item) => item.competition !== "Autres championnats").map((item) => item.competition)).size,
      });
    }).catch(() => {});

    const [recentMatchResult, competitionResult, seasonResult, playerResult] = await Promise.all([
      recentMatchesPromise,
      competitionPromise,
      readOverviewSeasons(supabase),
      playersPromise,
    ]);
    const firstError = [recentMatchResult, competitionResult, seasonResult, playerResult].find((result) => result.error);
    if (firstError) throw firstError.error;
    // Les ligues étrangères peuvent être masquées du catalogue tout en ayant
    // des matchs publics de clubs suivis. Les charger par club, pas par visibilité.
    const watchClubIds = [...new Set((playerResult.data || []).map((player) => player.club_id).filter(Boolean))];
    const watchMatches = []; let watchError = false;
    for (let i = 0; i < watchClubIds.length; i += 50) {
      const ids = watchClubIds.slice(i, i + 50).join(",");
      const result = await readAll(() => supabase.from("matches").select(PUBLIC_MATCH_FIELDS)
        .or(`home_club_id.in.(${ids}),away_club_id.in.(${ids})`).gte("kickoff", new Date(now - 2 * 86400000).toISOString())
        .lte("kickoff", new Date(now + 2 * 86400000).toISOString()).order("kickoff"));
      if (result.error) { watchError = true; break; }
      watchMatches.push(...(result.data || []));
    }
    const competitionRows = competitionResult.data || [];
    const seasonRows = seasonResult.data || [];
    const requestedIds = new Set(configuredCompetitionIds.split(",").filter(Boolean));
    if (featuredCompetitionId) requestedIds.add(featuredCompetitionId);
    const carouselCompetitions = competitionRows.filter((competition) => competition.public_visible !== false || requestedIds.has(competition.id));
    const recentMatches = recentMatchResult.data || [];
    const activeCarousel = rankHomeCompetitions(carouselCompetitions.map((competition) => {
      const competitionSeasons = seasonRows.filter((season) => season.competition_id === competition.id);
      const activeSeason = sortPublicSeasons(competitionSeasons)[0];
      return { competition, matches: seasonScopedMatches(competitionSeasons, recentMatches.filter((match) => match.competition_id === competition.id), activeSeason?.id) };
    }), { now, featuredId: featuredCompetitionId, configuredIds: configuredCompetitionIds.split(",").filter(Boolean) });
    const [statsResult, ...carouselMatchResults] = await Promise.all([statsPromise, ...activeCarousel.map(({ competition }) => {
      const competitionSeasons = seasonRows.filter((season) => season.competition_id === competition.id);
      const activeSeason = sortPublicSeasons(competitionSeasons)[0];
      // Saisons existantes mais aucune publiée : aucun match (jamais de campagnes mélangées).
      if (!activeSeason && competitionSeasons.length) return Promise.resolve({ data: [] });
      return loadHomeCompetitionMatches(supabase, competition.id, activeSeason?.id);
    })]);
    if (statsResult.error) throw statsResult.error;
    const statsRows = statsResult.data;
    const matchesById = new Map((recentMatchResult.data || []).map((match) => [match.id, match]));
    watchMatches.forEach((match) => matchesById.set(match.id, match));
    if (carouselMatchResults.some((result) => result.error)) throw carouselMatchResults.find((result) => result.error).error;
    carouselMatchResults.forEach((result) => (result.data || []).forEach((match) => matchesById.set(match.id, match)));

    // Charger UNIQUEMENT les clubs référencés (matchs affichés + joueurs suivis), par
    // paquets. L'accueil reste rapide quel que soit le nombre total de clubs en base
    // (ligues + coupes + sélections + clubs étrangers des Belges) — pas besoin de limiter.
    const neededClubIds = new Set();
    for (const match of matchesById.values()) { if (match.home_club_id) neededClubIds.add(match.home_club_id); if (match.away_club_id) neededClubIds.add(match.away_club_id); }
    const trackedClubs = await trackedClubsPromise;
    const matchClubs = await loadHomeClubs(supabase, [...neededClubIds].filter((id) => !trackedClubs[id]));

    if (active) setData({
      loading: false,
      matches: [...matchesById.values()],
      clubs: { ...matchClubs, ...trackedClubs },
      competitions: competitionRows,
      seasons: seasonRows,
      prefetchedCompetitions: new Set(activeCarousel.map(({ competition }) => competition.id)),
      players: playerResult.data || [],
      stats: statsRows,
      watchError,
    });
  })().catch(() => { if (active) { setSportError(true); setData((current) => ({ ...current, loading: false })); } }); return () => { active = false; }; }, [configuredCompetitionIds, featuredCompetitionId]);

  const view = useMemo(() => {
    const now = new Date();
    const chronological = [...data.matches].filter((match) => match.kickoff).sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff));
    const players = resolveHomePlayers(data.players, data.clubs, data.competitions, data.stats)
      .sort((a, b) => (b.totals.goals + b.totals.assists) - (a.totals.goals + a.totals.assists) || (b.totals.rating || 0) - (a.totals.rating || 0));

    const watched = homeBelgianMatches(chronological, players, now);
    const watchedResults = homeBelgianRecentResults(chronological, players, now);

    // Pro League belge par son identifiant API : les homonymes étrangers s'appellent
    // aussi « Pro League (Arabie saoudite) » depuis le 30/10/2026.
    const league = data.competitions.find((competition) => String(competition.external_id || "") === "144")
      || data.competitions.find((competition) => /(jupiler|pro league)/i.test(competition.name || "") && !/challenger|\(/i.test(competition.name || "")) || data.competitions.find((competition) => !/cup|coupe/i.test(competition.name || ""));
    const leagueSeasons = sortPublicSeasons(data.seasons.filter((season) => season.competition_id === league?.id));
    const activeSeason = leagueSeasons[0];
    const leagueMatches = data.matches.filter((match) => match.competition_id === league?.id && (!activeSeason || !match.season_id || match.season_id === activeSeason.id));
    const phaseCounts = new Map();
    leagueMatches.forEach((match) => phaseCounts.set(match.phase || "—", (phaseCounts.get(match.phase || "—") || 0) + 1));
    const primaryPhase = [...phaseCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const primaryMatches = leagueMatches.filter((match) => (match.phase || "—") === primaryPhase);
    const standings = rankBelgianStandings(computeStandings(primaryMatches.filter((match) => match.status === "finished" && match.home_score != null && match.away_score != null)), primaryMatches.filter((match) => match.status === "finished" && match.home_score != null && match.away_score != null), league, activeSeason?.label, primaryPhase);
    const leagueRecent = primaryMatches.filter((match) => match.status === "finished").sort((a, b) => new Date(b.kickoff || 0) - new Date(a.kickoff || 0)).slice(0, 5);
    const leagueUpcoming = primaryMatches.filter((match) => match.status !== "finished" && new Date(match.kickoff || 0) >= now).sort((a, b) => new Date(a.kickoff || 0) - new Date(b.kickoff || 0)).slice(0, 5);

    const leagues = Object.values(players.reduce((groups, item) => {
      const key = item.competition || "Autres championnats";
      if (!groups[key]) groups[key] = { name: key, count: 0, logo: item.competitionData?.logo_url || "" };
      groups[key].count += 1;
      return groups;
    }, {})).sort((a, b) => b.count - a.count);

    const europeIds = new Set(data.competitions.filter(isEurope).map((competition) => competition.id));
    const europeMatches = chronological.filter((match) => europeIds.has(match.competition_id));
    const europe = [...europeMatches.filter((match) => match.status !== "finished" && new Date(match.kickoff) >= now), ...europeMatches.filter((match) => match.status === "finished").reverse()].slice(0, 5);
    return { players, watched, watchedResults, league, activeSeason, standings, leagueRecent, leagueUpcoming, leagues: leagues.slice(0, 7), europe };
  }, [data]);

  const sectionMap = Object.fromEntries(config.sections.map((section) => [section.key, section]));
  const asHomeFormItem = (item) => item && ({ ...item, totals: { ...item.totals, appearances: item.recentCount || item.totals.appearances, goals: item.goals, assists: item.assists, rating: item.rating } });
  const featured = asHomeFormItem(abroadForm.allForm.find((item) => item.player.id === (config.form_spotlight?.featured_player_id || abroadConfig.hero.featured_player_id)) || abroadForm.form[0] || abroadForm.allForm[0]);
  const secondaryFormPlayers = abroadForm.form.filter((item) => item.player.id !== featured?.player.id).slice(0, 4).map(asHomeFormItem);
  const followedClubIds = useMemo(() => [...new Set(data.players.map((player) => player.club_id).filter(Boolean))], [data.players]);
  const publicCompetitions = useMemo(() => data.competitions.filter((competition) => competition.public_visible !== false), [data.competitions]);
  const competitionTiles = useMemo(() => {
    const configuredIds = config.competition_carousel?.competition_ids || [];
    const featuredId = config.competition_carousel?.featured_competition_id || "";
    const allowedIds = new Set(configuredIds.length ? configuredIds : publicCompetitions.map((competition) => competition.id));
    if (featuredId) allowedIds.add(featuredId);
    const now = new Date();
    const candidates = data.competitions.filter((competition) => competition.public_visible !== false || allowedIds.has(competition.id)).map((competition) => {
      const competitionSeasons = data.seasons.filter((season) => season.competition_id === competition.id);
      const activeSeason = sortPublicSeasons(competitionSeasons)[0];
      const matches = seasonScopedMatches(competitionSeasons, data.matches.filter((match) => match.competition_id === competition.id), activeSeason?.id);
      return { competition, activeSeason, matches };
    });
    if (allowedIds.has(FOLLOWED_BELGIANS_SLIDE_ID)) candidates.push({
      competition: { id: FOLLOWED_BELGIANS_SLIDE_ID, name: "Matchs des Belges suivis", position: 998 },
      matches: view.watched.map(({ match }) => match), kind: "belgians",
    });
    return homeCompetitionTiles(candidates, { now: now.getTime(), featuredId, configuredIds });
  }, [config.competition_carousel, data.competitions, data.matches, data.seasons, publicCompetitions, view.watched]);
  const activeTile = competitionTiles.find((tile) => tile.competition.id === activeCompetitionId) || competitionTiles[0];
  const competitionId = activeTile?.competition.id;
  const seasonId = activeTile?.activeSeason?.id;
  const previewKey = seasonId && !data.prefetchedCompetitions?.has(competitionId) ? `${competitionId}:${seasonId}` : null;
  const loadedPreview = previewKey ? competitionPreviews[previewKey] : null;
  const previewClubs = useMemo(() => loadedPreview?.clubs ? { ...data.clubs, ...loadedPreview.clubs } : data.clubs, [data.clubs, loadedPreview]);

  useEffect(() => {
    if (!sectionMap.jpl?.enabled || data.loading || !previewKey || loadedPreview) return;
    let active = true;
    loadHomeCompetitionMatches(supabase, competitionId, seasonId).then(async ({ data: matches, error }) => {
      if (error) throw error;
      if (!active) return;
      const missingClubs = matches.flatMap((match) => [match.home_club_id, match.away_club_id]).filter((id) => !data.clubs[id]);
      const clubs = await loadHomeClubs(supabase, missingClubs);
      if (active) setCompetitionPreviews((current) => ({ ...current, [previewKey]: { matches, clubs } }));
    }).catch(() => {
      if (active) setCompetitionPreviews((current) => ({ ...current, [previewKey]: { error: true } }));
    });
    return () => { active = false; };
  }, [sectionMap.jpl?.enabled, data.loading, data.clubs, previewKey, loadedPreview, competitionId, seasonId]);

  useEffect(() => {
    setActiveCompetitionId((current) => competitionTiles.some((tile) => tile.competition.id === current) ? current : (competitionTiles[0]?.competition.id || ""));
  }, [competitionTiles]);
  useEffect(() => { setHomeNationsDivision("A"); }, [activeCompetitionId]);

  const activeCompetitionSlide = useMemo(() => {
    if (!activeTile) return null;
    const { competition, activeSeason, kind } = activeTile;
    const now = new Date();
    const matches = mergeGroupStagePhases(competition, activeSeason?.label, loadedPreview?.matches || activeTile.matches, { isKnockout: isKnockoutPhase });
    if (kind === "belgians") return {
      competition, href: "/matchs", kind, activeSeason: null, standings: [], recent: [],
      upcoming: view.watched.map(({ match }) => match).slice(0, 5),
      players: view.watched.map(({ item }) => item).filter((item, index, rows) => rows.findIndex((candidate) => candidate.player.id === item.player.id) === index).slice(0, 5),
    };
    const phaseCounts = new Map();
    matches.forEach((match) => { const phase = match.phase || match.round_raw || "—"; phaseCounts.set(phase, (phaseCounts.get(phase) || 0) + 1); });
    const { cup, groupPhase, leaguePhase, knockout: knockoutOnly } = homeCompetitionFormat(competition, matches);
    const currentKnockoutPhase = homeCurrentTournamentPhase(competition, matches, now.getTime());
    const knockout = knockoutOnly || Boolean(currentKnockoutPhase);
    const primaryPhase = currentKnockoutPhase || groupPhase || leaguePhase || [...phaseCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const nationsLeague = isNationsLeagueCompetition(competition);
    const displayMatches = knockout || nationsLeague ? matches : (primaryPhase ? matches.filter((match) => (match.phase || match.round_raw || "—") === primaryPhase) : matches);
    const scheduleMatches = cup ? matches : displayMatches;
    const finished = scheduleMatches.filter((match) => isMatchOver(match, now) && match.away_score != null);
    return {
      competition,
      href: competitionPath(competition),
      knockout,
      currentKnockoutPhase,
      currentKnockoutMatches: currentKnockoutPhase ? matches.filter((match) => match.phase === currentKnockoutPhase).sort((a, b) => new Date(a.kickoff || 0) - new Date(b.kickoff || 0)).slice(0, 5) : [],
      groupPhase,
      nationsLeague,
      nationsGroups: nationsLeague ? nationsLeagueGroups(competition, activeSeason?.label, matches, previewClubs) : [],
      groups: knockout || nationsLeague ? [] : phaseGroups(competition, activeSeason?.label, displayMatches, previewClubs),
      activeSeason,
      standings: knockout || groupPhase ? [] : rankBelgianStandings(computeStandings(displayMatches.filter((match) => isMatchOver(match, now) && match.away_score != null)), displayMatches.filter((match) => isMatchOver(match, now) && match.away_score != null), competition, activeSeason?.label, primaryPhase),
      recent: finished.sort((a, b) => new Date(b.kickoff || 0) - new Date(a.kickoff || 0)).slice(0, 5),
      upcoming: scheduleMatches.filter((match) => match.status !== "finished" && new Date(match.kickoff || 0) >= now).sort((a, b) => new Date(a.kickoff || 0) - new Date(b.kickoff || 0)).slice(0, 5),
    };
  }, [activeTile, loadedPreview, previewClubs, view.watched]);

  const content = {
    live: <LiveScoreRibbon config={sectionMap.live} competitions={publicCompetitions} clubs={data.clubs} followedClubIds={followedClubIds} onLiveChange={setHomeLiveNow} />,
    jpl: activeCompetitionSlide ? (
      <div data-force-dark="" className="overflow-hidden rounded-2xl border border-sky-400/20 text-content bg-[linear-gradient(145deg,rgba(12,31,52,.96),rgba(5,18,34,.96))] shadow-[0_22px_60px_-45px_rgba(56,189,248,.65)]">
        <div className="border-b border-line/10 px-4 py-4 sm:px-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-black text-sky-100 sm:text-lg">Aperçu des compétitions</h2>
          </div>
          {competitionTiles.length > 1 && <div role="group" aria-label="Choisir la compétition à afficher" className="mb-4 flex gap-2 overflow-x-auto pb-2 lg:overflow-visible lg:pb-0">
            {competitionTiles.map((slide) => {
              const selected = slide.competition.id === activeCompetitionSlide.competition.id;
              return <button key={slide.competition.id} type="button" aria-pressed={selected} aria-controls="home-competition-preview"
                onClick={() => setActiveCompetitionId(slide.competition.id)}
                className={`flex w-[5.7rem] shrink-0 flex-col items-center justify-start gap-1.5 rounded-xl border px-1.5 py-2 text-center transition sm:w-24 lg:w-auto lg:min-w-0 lg:flex-1 lg:px-2 ${selected ? "border-sky-300/70 bg-sky-400/15 text-sky-100" : "border-white/15 bg-white/[0.025] text-slate-300 hover:border-sky-300/40 hover:text-white"}`}>
                {slide.competition.logo_url ? <img src={slide.competition.logo_url} alt="" width="32" height="32" loading="lazy" className="h-8 w-8 object-contain" />
                  : slide.kind === "belgians" ? <Globe2 aria-hidden className="m-0.5 h-7 w-7" /> : <Trophy aria-hidden className="m-0.5 h-7 w-7" />}
                <span className="line-clamp-2 text-[10px] font-bold leading-tight lg:text-xs">{slide.competition.name}</span>
              </button>;
            })}
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 id="home-competition-current" className="text-lg font-black sm:text-2xl">{activeCompetitionSlide.competition.name}</h3>
              <p className="text-xs text-muted">{activeCompetitionSlide.kind === "belgians" ? "Les prochains rendez-vous de nos joueurs à l’étranger" : (activeCompetitionSlide.activeSeason?.label || sectionMap.jpl?.subtitle)}</p>
            </div>
            <Link href={activeCompetitionSlide.href} prefetch={false} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-300/30 bg-sky-300/[0.07] px-3 py-2 text-xs font-bold text-sky-100 transition hover:border-sky-300/60">
              {activeCompetitionSlide.kind === "belgians" ? "Voir les matchs" : (sectionMap.jpl?.action || "Voir la compétition")}<ArrowRight aria-hidden size={14} />
            </Link>
          </div>
        </div>
        <div id="home-competition-preview" role="region" aria-labelledby="home-competition-current">
          {previewKey && !loadedPreview ? <p role="status" className="p-4 text-sm text-muted">Chargement de l’aperçu…</p>
            : loadedPreview?.error ? <p className="p-4 text-sm text-muted">Aperçu momentanément indisponible.</p>
            : <div className="grid lg:grid-cols-3">
          {activeCompetitionSlide.kind === "belgians" ? <div className="p-4"><div className="mb-3 text-sm font-black">À suivre cette semaine</div><p className="text-xs leading-5 text-muted">Une vue rapide des rencontres des clubs où évoluent les Belges suivis par Belfoot.</p><Link href="/belges-a-l-etranger" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-amber-300">Voir les joueurs<ArrowRight className="h-3.5 w-3.5" /></Link></div> : activeCompetitionSlide.knockout ? <div className="p-4"><div className="mb-3 flex items-center gap-2 text-sm font-black"><Trophy className="h-4 w-4 text-amber-300" />{activeCompetitionSlide.currentKnockoutPhase ? phaseLabel(activeCompetitionSlide.currentKnockoutPhase) : "Élimination directe"}</div>{activeCompetitionSlide.currentKnockoutMatches?.length ? <div className="space-y-1.5">{activeCompetitionSlide.currentKnockoutMatches.map((match) => <MatchRow key={match.id} m={match} clubs={previewClubs} href={`/matchs/${match.id}`} compact />)}</div> : <p className="text-xs leading-5 text-muted">Les rencontres sont présentées tour par tour.</p>}<Link href={activeCompetitionSlide.href} className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-amber-300">Voir tous les tours<ArrowRight className="h-3.5 w-3.5" /></Link></div> : activeCompetitionSlide.nationsLeague ? <div className="p-4"><div className="mb-3 text-sm font-black">Classement par groupe</div><NationsLeagueStandings groups={activeCompetitionSlide.nationsGroups} clubs={previewClubs} division={homeNationsDivision} onDivisionChange={setHomeNationsDivision} compact /></div> : activeCompetitionSlide.groups?.length ? <div className="p-4"><div className="mb-3 text-sm font-black">Classement par groupe</div><GroupStandings groups={activeCompetitionSlide.groups} clubs={previewClubs} entityLabel={activeCompetitionSlide.competition.competition_scope === "international" ? "Sélection" : null} compact /></div> : <Link href={`${activeCompetitionSlide.href}?tab=classement`} className="p-4 transition hover:bg-white/[0.025]"><div className="mb-3 text-sm font-black">Classement <span className="text-muted">(Top 5)</span></div><div className="divide-y divide-line/10">{activeCompetitionSlide.standings.slice(0, 5).map((row, index) => <div key={row.club} className="flex items-center gap-2 py-2"><span className="w-5 text-center text-xs text-muted">{index + 1}</span>{previewClubs[row.club]?.logo_url && <img src={previewClubs[row.club].logo_url} className="h-5 w-5 object-contain" alt="" />}<span className="min-w-0 flex-1 truncate text-xs font-semibold">{previewClubs[row.club]?.name || "—"}</span><b className="text-xs">{row.pts}</b></div>)}{!activeCompetitionSlide.standings.length && <p className="py-2 text-xs text-muted">Classement non disponible pour ce format.</p>}</div></Link>}
          <div className="border-t border-line/10 p-4 lg:border-l lg:border-t-0">{activeCompetitionSlide.kind === "belgians" ? <><div className="mb-3 text-sm font-black">Belges concernés</div><div className="space-y-2">{activeCompetitionSlide.players.map((item) => <Link key={item.player.id} href={`/players/${item.player.id}`} className="flex items-center gap-2 rounded-lg p-1 transition hover:bg-white/[0.03]"><PlayerPhoto player={item.player} className="h-8 w-8 rounded-lg" /><span className="min-w-0"><span className="block truncate text-xs font-bold">{item.player.name}</span><span className="block truncate text-[10px] text-muted">{item.club?.name}</span></span></Link>)}{!activeCompetitionSlide.players.length && <p className="text-xs text-muted">Aucun joueur concerné pour le moment.</p>}</div></> : <><div className="mb-3 text-sm font-black">Derniers résultats</div><div className="space-y-1.5">{activeCompetitionSlide.recent.map((match) => <MatchRow key={match.id} m={match} clubs={previewClubs} href={`/matchs/${match.id}`} compact />)}{!activeCompetitionSlide.recent.length && <p className="text-xs text-muted">Aucun résultat disponible.</p>}</div></>}</div>
          <div className="border-t border-line/10 p-4 lg:border-l lg:border-t-0"><div className="mb-3 text-sm font-black">Prochains matchs</div><div className="space-y-1.5">{activeCompetitionSlide.upcoming.map((match) => <MatchRow key={match.id} m={match} clubs={previewClubs} href={`/matchs/${match.id}`} compact />)}{!activeCompetitionSlide.upcoming.length && <p className="text-xs text-muted">Aucun match programmé.</p>}</div></div>
        </div>}
        </div>
      </div>
    ) : <EmptyBlock>Les compétitions à la une apparaîtront ici.<AdminHint>à choisir dans l’administration (page d’accueil).</AdminHint></EmptyBlock>,

    watch: <>{view.watched.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{view.watched.map(({ match, item }) => { const home = data.clubs[match.home_club_id]; const away = data.clubs[match.away_club_id]; return <Link key={match.id} href={`/matchs/${match.id}`} className="group overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/60 p-3 transition hover:-translate-y-0.5 hover:border-amber-400/40"><div className="flex items-center justify-between text-[10px] text-muted"><b className="text-content">{new Date(match.kickoff).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" })}</b><span className="truncate pl-2">{item.competition}</span></div><div className="my-4 flex items-center justify-center gap-3">{home?.logo_url && <img src={home.logo_url} className="h-8 w-8 object-contain" alt="" />}<span className="text-xs text-muted">—</span>{away?.logo_url && <img src={away.logo_url} className="h-8 w-8 object-contain" alt="" />}</div><div className="flex items-center gap-2 border-t border-line/10 pt-3"><PlayerPhoto player={item.player} className="h-10 w-10" /><div className="min-w-0"><div className="truncate text-xs font-black group-hover:text-amber-300">{item.player.name}</div><div className="truncate text-[10px] text-muted">{item.club?.name}</div><div className="text-[10px] text-muted">Présence à confirmer</div></div></div></Link>; })}</div> : <EmptyBlock>{data.loading ? "Chargement des matchs…" : data.watchError ? "Les matchs des Belges sont momentanément indisponibles." : "Aucun match de club suivi à venir ou en direct aujourd’hui."}</EmptyBlock>}{view.watchedResults.length > 0 && <div className="mt-5"><h3 className="mb-2 text-sm font-bold">Derniers résultats des clubs suivis</h3><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{view.watchedResults.map(({ match, item }) => <div key={match.id} className="rounded-xl border border-line/10 bg-surface/40 p-2"><MatchRow m={match} clubs={data.clubs} href={`/matchs/${match.id}`} compact /><p className="px-2 pt-1 text-[10px] text-muted">Club de {item.player.name} · participation à vérifier</p></div>)}</div></div>}</>,

    form: abroadForm.loading ? <EmptyBlock>Chargement des performances récentes…</EmptyBlock> : abroadForm.error ? <EmptyBlock>Les performances sont momentanément indisponibles.</EmptyBlock> : (featured || secondaryFormPlayers.length) ? <div className="space-y-3"><p className="text-xs text-muted">Forme calculée à partir des performances disponibles sur les 45 derniers jours.{abroadForm.limited ? " Données momentanément incomplètes." : ""}{featured && !featured.recentCount ? " Le joueur mis en avant affiche ses statistiques de saison faute de match récent." : ""}</p>{featured && <Link href={`/players/${featured.player.id}`} className="flex items-center gap-3 overflow-hidden rounded-2xl border border-violet-400/30 bg-gradient-to-r from-violet-950/80 via-surface to-bg p-3 transition hover:border-violet-300/50 sm:gap-4 sm:p-4"><PlayerPhoto player={featured.player} className="h-16 w-16 sm:h-20 sm:w-20" /><div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[.14em] text-amber-300"><Crown className="h-4 w-4" />Le Belge du moment</div><div className="mt-1 truncate text-base font-black sm:text-lg">{featured.player.name}</div><div className="truncate text-xs text-muted">{featured.club?.name}</div>{config.form_spotlight?.note && <div className="mt-1 line-clamp-2 text-[10px] leading-4 text-violet-200/80 sm:text-xs">{config.form_spotlight.note}</div>}</div><div className="shrink-0 text-right text-xs text-muted sm:hidden"><div><b className="text-lg text-content">{featured.totals.goals}</b> buts</div><div><b className="text-content">{featured.totals.assists}</b> passes</div></div><div className="hidden shrink-0 grid-cols-4 gap-5 border-l border-white/10 pl-5 text-center sm:grid"><div><b className="block text-lg text-content">{featured.totals.appearances}</b><span className="text-[9px] uppercase tracking-wider text-muted">Matchs</span></div><div><b className="block text-lg text-content">{featured.totals.goals}</b><span className="text-[9px] uppercase tracking-wider text-muted">Buts</span></div><div><b className="block text-lg text-content">{featured.totals.assists}</b><span className="text-[9px] uppercase tracking-wider text-muted">Passes</span></div><div><b className="block text-lg text-content">{featured.totals.rating?.toFixed(1) || "—"}</b><span className="text-[9px] uppercase tracking-wider text-muted">Note</span></div></div></Link>}<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{secondaryFormPlayers.map((item) => <Link key={item.player.id} href={`/players/${item.player.id}`} className="flex min-w-0 items-center gap-2 rounded-xl border border-line/10 bg-gradient-to-b from-surface to-bg/50 p-2.5 transition hover:border-orange-400/40 sm:p-3"><PlayerPhoto player={item.player} className="h-11 w-11 rounded-xl sm:h-14 sm:w-14" /><div className="min-w-0 flex-1"><div className="truncate text-xs font-black sm:text-sm">{item.player.name}</div><div className="truncate text-[10px] text-muted">{item.club?.name}</div><div className="mt-1 text-[10px] text-muted"><b className="text-sm text-content">{item.totals.goals}</b> buts{item.totals.assists > 0 ? ` · ${item.totals.assists} pd` : ""}</div></div></Link>)}</div></div> : <EmptyBlock>Aucune performance récente disponible pour établir ce classement.</EmptyBlock>,

    leagues: view.leagues.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">{view.leagues.map((league, index) => <Link key={league.name} href="/belges-a-l-etranger" className="rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/50 p-3 transition hover:-translate-y-0.5 hover:border-sky-400/40">{league.logo ? <img src={league.logo} className="h-8 w-8 object-contain" alt="" /> : <Globe2 className={`h-7 w-7 ${index % 2 ? "text-violet-400" : "text-sky-400"}`} />}<div className="mt-3 truncate text-xs font-black">{league.name}</div><div className="mt-1 text-xl font-black">{league.count}</div><div className="text-[10px] text-muted">Belge{league.count > 1 ? "s" : ""} suivi{league.count > 1 ? "s" : ""}</div></Link>)}</div> : <EmptyBlock>Les championnats étrangers suivis apparaîtront automatiquement ici.</EmptyBlock>,





    europe: view.europe.length ? <div className="space-y-2">{view.europe.map((match) => <MatchRow key={match.id} m={match} clubs={data.clubs} href={`/matchs/${match.id}`} />)}</div> : <EmptyBlock>Ce bloc peut rester masqué tant que les compétitions européennes ne sont pas alimentées.</EmptyBlock>,

    noyau: (() => {
      const { session: votw, status } = homeVoteSession(editorial.votwSessions, voteClock);
      const topics = editorial.topics || [];
      if (!votw && !topics.length) return <EmptyBlock>Le vote du 11 de la semaine et les discussions du Noyau apparaîtront ici.</EmptyBlock>;
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          {votw && (
            <Link href={`/onze?session=${encodeURIComponent(votw.id)}`} className="flex items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 transition hover:border-amber-400/50">
              <Star className="h-8 w-8 flex-shrink-0 text-amber-300" />
              <div className="min-w-0">
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">{{ open: "Vote en cours", published: "Onze des lecteurs", upcoming: "Vote à venir", closed: "Vote fermé" }[status]}</div>
                <div className="truncate text-sm font-bold">11 de la semaine — Journée {votw.matchday}</div>
                <div className="text-xs text-muted">{{ open: "Compose ton XI →", published: "Découvre le XI élu →", upcoming: "Voir la journée →", closed: "Résultat à venir →" }[status]}</div>
              </div>
            </Link>
          )}
          <div className="rounded-2xl border border-line/10 bg-surface p-4">
            <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-muted">Discussions récentes</div>
            <div className="space-y-1.5">
              {topics.slice(0, 3).map((t) => (
                <Link key={t.id} href={`/forum/${t.id}`} className="block truncate text-sm hover:text-accent"><span className="font-semibold">{t.title}</span> <span className="text-xs text-muted">· {t.author_name || "Membre"}</span></Link>
              ))}
              {topics.length === 0 && <p className="text-xs text-muted">Lance la première discussion dans Le Noyau.</p>}
            </div>
          </div>
        </div>
      );
    })(),
  };

  const meta = {
    jpl: { href: view.league ? competitionPath(view.league) : "/competitions", icon: Trophy },
    noyau: { href: "/forum", icon: Star },
    // Les matchs des Belges suivis sont une vue transversale : le calendrier
    // classique impose une compétition et ne peut pas les afficher ensemble.
    watch: { href: "/direct", icon: CalendarDays },
    form: { href: "/belges-a-l-etranger", icon: Flame },
    leagues: { href: "/belges-a-l-etranger", icon: Globe2 },
    europe: { href: "/matchs", icon: Trophy },
  };

  const liveEnabled = sectionMap.live?.enabled;
  const newsFallback = sectionMap.news?.enabled
    ? <EmptyBlock>{newsError ? "Les actualités sont momentanément indisponibles." : "Les prochains articles apparaîtront ici."}</EmptyBlock>
    : null;
  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-8 -z-10 h-[480px] bg-[radial-gradient(circle_at_70%_0%,rgba(30,64,175,.22),transparent_60%)]" />
      <nav aria-label="Rubriques Belfoot" className="mb-3 grid grid-cols-4 gap-y-1 text-center text-xs lg:hidden">
        {mobileHomeLinks.map(({ href, label }) => <Link key={href} href={href} prefetch={false}
          aria-current={href === "/" ? "page" : undefined} aria-label={href === "/onze" ? "Le 11 de la semaine" : undefined}
          className={`px-0.5 py-1.5 ${href === "/" ? "font-black" : "font-semibold text-muted hover:text-content"}`}>{label}</Link>)}
      </nav>
      <HomeBanner hero={config.hero} players={view.players.slice(0, 3)}
        playerCount={bannerCounts?.players} leagueCount={bannerCounts?.leagues} />
      <div className={`grid min-w-0 gap-4 lg:items-start lg:gap-6 ${liveEnabled ? "lg:grid-cols-[minmax(0,1.8fr)_minmax(20rem,1fr)]" : ""}`}>
        {liveEnabled && <aside aria-label="Scores" className="contents lg:order-2 lg:block lg:min-w-0">
          <div className={`min-w-0 ${homeLiveNow === false ? "order-2" : "order-1"}`}>
            {competitionsReady ? content.live : sportError ? <Link href="/direct" className="block rounded-xl border border-line/15 bg-surface p-3 text-sm font-bold">Voir le direct</Link> : <div className="h-24 animate-pulse rounded-2xl bg-surface" aria-label="Chargement des matchs" />}
          </div>
        </aside>}
        <div className={`min-w-0 lg:order-1 ${homeLiveNow === false ? "order-1" : "order-2"}`}>
          <HomeEditorial entries={news} showNews={sectionMap.news?.enabled} showBrief={sectionMap.brief?.enabled} error={newsError} fallback={newsFallback} />
        </div>
      </div>

      <div className="mt-8 space-y-9">{config.sections.filter((section) => section.enabled && !["live", "news", "brief"].includes(section.key)).map((section) => {
        const community = section.key === "noyau";
        const loading = community ? editorial.communityLoading : section.key !== "form" && data.loading;
        const error = community ? editorial.communityError : section.key !== "form" && sportError;
        const body = loading ? <div className="h-32 animate-pulse rounded-2xl bg-surface" /> : error ? <EmptyBlock>Ces informations sont momentanément indisponibles.</EmptyBlock> : content[section.key];
        return <section key={section.key} id={section.key === "watch" ? "belges-a-suivre" : undefined} className="scroll-mt-24">
          {section.key !== "jpl" && <SectionTitle section={section} href={meta[section.key]?.href} icon={meta[section.key]?.icon} />}
          {body}
        </section>;
      })}</div>
    </div>
  );
}
