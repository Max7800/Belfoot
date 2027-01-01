"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  Flame,
  Globe2,
  MapPin,
  MessagesSquare,
  Shirt,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import MatchRow from "@/components/football/MatchRow";
import LiveScoreRibbon from "@/components/football/LiveScoreRibbon";
import { BelgianMatchTile, FormTile, HomeProspects, MomentCard, SwipeRow, momentCells } from "@/components/HomeTiles";
import { focus, tile } from "@/components/football/BelgianTiles";
import { HomeDossier, HomeFeed, HomeLead, HomePortraits } from "@/components/HomeEditorial";
import NationsLeagueStandings from "@/components/football/NationsLeagueStandings";
import { competitionPath } from "@/lib/competitionRoutes";
import { useHomeConfig } from "@/lib/homeSections";
import { useBelgiansAbroadConfig } from "@/lib/belgiansAbroad";
import { ABROAD_FORM_DAYS } from "@/lib/abroadForm";
import { followSharedJson } from "@/lib/sharedPublicJson";
import { loadHomeClubs } from "@/lib/homeClubs";
import { computeStandings } from "@/lib/standings";
import { rankBelgianStandings } from "@/lib/belgianStandings";
import { supabase } from "@/lib/supabaseClient";
import { forumWelcomeExcerpt, forumWelcomeTopic, visibleForumTopics } from "@/lib/forum";
import { readAll } from "@/lib/readAll";
import { seasonScopedMatches, sortPublicSeasons } from "@/lib/publicSeasons";
import { mergeGroupStagePhases, phaseGroups } from "@/lib/groupedStandings";
import { isKnockoutPhase } from "@/lib/competitionType";
import { isMatchLive, isMatchOver, sameLocalDay } from "@/lib/matchStatus";
import GroupStandings from "@/components/football/GroupStandings";
import { PUBLIC_MATCH_FIELDS } from "@/lib/publicFootballData";
import { readCompetitionSeasons, readHomeCompetitions } from "@/lib/footballOverviewReads";
import { isNationsLeagueCompetition, nationsLeagueGroups } from "@/lib/nationsLeague";
import { homeCompetitionTiles, rankHomeCompetitions } from "@/lib/homeCompetitionPriority";
import { homeCompetitionFormat, homeCurrentTournamentPhase } from "@/lib/homeCompetitionFormat";
import { homeBelgianMatches, homeBelgianUpcoming } from "@/lib/homeBelgianMatches";
import { phaseLabel } from "@/lib/phaseLabels";
import AdminHint from "@/components/AdminHint";

// Noms français depuis le 30/10/2026 (« Ligue Conférence » : avec accent).
const isEurope = (competition) => /(champions|europa|conf[ée]rence)/i.test(competition?.name || "");
const FOLLOWED_BELGIANS_SLIDE_ID = "followed-belgians";

function loadHomeCompetitionMatches(db, competitionId, seasonId) {
  return readAll(() => {
    let query = db.from("matches").select(PUBLIC_MATCH_FIELDS).eq("competition_id", competitionId).order("kickoff", { ascending: false });
    if (seasonId) query = query.eq("season_id", seasonId);
    return query;
  });
}

function SectionTitle({ section, label = section.label, subtitle = section.subtitle, action = section.action, href, icon: Icon, color = "text-amber-400" }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div className="flex min-w-0 items-start gap-2.5">
        {Icon && <Icon aria-hidden className={`mt-1 h-5 w-5 shrink-0 ${color}`} />}
        <div>
          <h2 className="text-xl font-black sm:text-2xl">{label}</h2>
          {subtitle && <p className="mt-0.5 max-w-2xl text-xs leading-5 text-muted sm:text-sm">{subtitle}</p>}
        </div>
      </div>
      {href && action && <Link href={href} prefetch={false} aria-label={action} className={`flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-line/10 bg-surface px-3 py-2 text-xs font-bold transition hover:border-accent/50 ${focus}`}><span className="hidden sm:inline">{action}</span><span className="sm:hidden">Tout voir</span><ArrowRight aria-hidden className="h-3.5 w-3.5" /></Link>}
    </div>
  );
}

function EmptyBlock({ children }) {
  return <div className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-6 text-center text-sm text-muted">{children}</div>;
}

function PlayerPhoto({ player, className = "h-14 w-14" }) {
  return player?.photo_url
    ? <img src={player.photo_url} className={`${className} shrink-0 rounded-2xl object-cover`} alt="" />
    : <span className={`${className} flex shrink-0 items-center justify-center rounded-2xl bg-line/[0.08] font-black`}>{player?.name?.slice(0, 2)}</span>;
}

function HeroTitle({ value }) {
  const parts = String(value || "Les Belges. Partout dans le monde.").split(/(Partout)/i);
  return <>{parts.map((part, index) => /^partout$/i.test(part) ? <span key={index} className="text-amber-400">{part}</span> : part)}</>;
}

// Même panneau que les pages Belges à l'étranger et Espoirs. Reste sombre : le visuel
// choisi dans l'administration est fait pour un fond sombre. Hauteur de « Belges à
// l'étranger » sur ordinateur ; visuel conseillé : 1920 × 820.
function HomeBanner({ hero, stats }) {
  return (
    <header data-force-dark="" className="relative mb-6 overflow-hidden rounded-3xl border border-line/10 bg-gradient-to-br from-surface via-surface2/80 to-bg px-4 py-5 text-content shadow-[0_24px_70px_-45px_rgba(0,0,0,0.95)] sm:px-7 lg:flex lg:min-h-[390px] lg:items-center lg:px-8">
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] [background-size:38px_38px]" />
      {hero.image_url && <img src={hero.image_url} className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[62%] object-cover object-right opacity-90 [mask-image:linear-gradient(to_right,transparent,black_45%)] sm:block lg:w-[82%] lg:object-[right_14%] lg:[mask-image:linear-gradient(to_right,transparent_42%,black_62%)]" alt="" />}
      <div className="relative sm:max-w-[64%] lg:max-w-[55%]">
        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-rose-400">{hero.kicker}</p>
        <h1 className="mt-1.5 max-w-xl whitespace-pre-line text-[clamp(1.5rem,6.6vw,2.25rem)] font-black leading-[1.05] lg:text-5xl"><HeroTitle value={hero.title} /></h1>
        <p className="mt-2 max-w-xl text-sm leading-5 text-muted lg:mt-3 lg:text-base lg:leading-6">{hero.subtitle}</p>
        <div className="mt-3 flex flex-wrap gap-2 lg:mt-5">
          {hero.primary_label && hero.primary_url && <Link href={hero.primary_url} prefetch={false} className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs sm:px-4 sm:text-sm font-bold text-white hover:opacity-90 ${focus}`}>{hero.primary_label}<ArrowRight aria-hidden size={16} /></Link>}
          {hero.secondary_label && hero.secondary_url && <Link href={hero.secondary_url} prefetch={false} className={`inline-flex min-h-10 items-center rounded-xl border border-line/15 bg-bg/50 px-3 py-2 text-xs font-bold transition hover:border-accent/50 sm:px-4 sm:text-sm ${focus}`}>{hero.secondary_label}</Link>}
        </div>
        <ul aria-label="Belfoot en chiffres" className="mt-3 grid max-w-md grid-cols-3 lg:mt-5 gap-2">{stats.map(({ label, value, href, icon: Icon }) => <li key={label}><Link href={href} prefetch={false} className={`flex h-full flex-col rounded-2xl border border-line/10 bg-bg/60 px-3 py-2.5 transition hover:border-accent/40 ${focus}`}>
          <span className="flex items-center gap-2"><Icon aria-hidden className="h-4 w-4 text-accent" /><b className="text-lg font-black leading-6 tabular-nums">{value || "–"}</b></span><span className="text-[11px] leading-4 text-muted">{label}</span></Link></li>)}</ul>
      </div>
    </header>
  );
}

export default function HomeClient({ news, dossier, portraits = [], newsError, editorialSettings }) {
  const config = useHomeConfig();
  // Sur mobile, les scores passent avant la une uniquement pendant un direct.
  // Tant que rien n'est chargé, la une garde sa place : le contenu ne saute pas.
  const [homeLiveNow, setHomeLiveNow] = useState(false);
  const abroadConfig = useBelgiansAbroadConfig();
  // Joueurs belges et classement de forme : calculés une fois pour tous les visiteurs.
  const [belgians, setBelgians] = useState({ loading: true, error: false, players: [], followedClubIds: [], leagues: [], form: [], counts: null });
  const configuredCompetitionIds = (config.competition_carousel?.competition_ids || []).join(",");
  const featuredCompetitionId = config.competition_carousel?.featured_competition_id || "";
  const [data, setData] = useState({ loading: true, matches: [], clubs: {}, competitions: [], seasons: [] });
  const [watch, setWatch] = useState({ loading: true, error: false, matches: [], clubs: {} });
  const [community, setCommunity] = useState({ loading: true, error: false, welcome: null, topics: [] });
  const [sportError, setSportError] = useState(false);
  const [competitionsReady, setCompetitionsReady] = useState(false);
  const [activeCompetitionId, setActiveCompetitionId] = useState("");
  const [homeNationsDivision, setHomeNationsDivision] = useState("A");
  const [competitionPreviews, setCompetitionPreviews] = useState({});

  // Espoirs : quelques lignes du calcul de leur page, jamais bloquantes pour le reste.
  const [prospects, setProspects] = useState({ loading: true, count: 0, moment: [], eleven: null, latest: [] });
  useEffect(() => followSharedJson("/api/public/releve-accueil", {
    onData: (payload) => setProspects({ ...payload, loading: false }),
    onError: () => setProspects((current) => ({ ...current, loading: false })),
  }), []);
  useEffect(() => followSharedJson("/api/public/belges-accueil", {
    onData: (payload) => setBelgians({ ...payload, loading: false, error: false }),
    onError: () => setBelgians((current) => ({ ...current, loading: false, error: true })),
  }), []);

  // Les ligues étrangères peuvent être masquées du catalogue tout en ayant des matchs
  // publics de clubs suivis. Lus en direct, pas dans le calcul partagé : les scores bougent.
  useEffect(() => { let active = true; (async () => {
    const now = Date.now();
    const result = await readAll(() => supabase.from("matches").select(PUBLIC_MATCH_FIELDS)
      .gte("kickoff", new Date(now - 4 * 3600000).toISOString()).lte("kickoff", new Date(now + 5 * 86400000).toISOString()).order("kickoff"));
    if (result.error) throw result.error;
    const clubs = await loadHomeClubs(supabase, result.data.flatMap((match) => [match.home_club_id, match.away_club_id]));
    if (active) setWatch({ loading: false, error: false, matches: result.data, clubs });
  })().catch(() => { if (active) setWatch({ loading: false, error: true, matches: [], clubs: {} }); }); return () => { active = false; }; }, []);

  useEffect(() => {
    let active = true;
    const topics = visibleForumTopics("id,title,author_name,last_activity").order("last_activity", { ascending: false }).limit(4);
    Promise.all([forumWelcomeTopic(), topics]).then(([welcome, recent]) => {
      if (active) setCommunity({ loading: false, error: Boolean(welcome.error && recent.error), welcome: welcome.data, topics: recent.data || [] });
    }).catch(() => { if (active) setCommunity({ loading: false, error: true, welcome: null, topics: [] }); });
    return () => { active = false; };
  }, []);

  useEffect(() => { if (!config.ready) return undefined; let active = true; (async () => {
    setSportError(false);
    const requestedIds = new Set(configuredCompetitionIds.split(",").filter(Boolean));
    if (featuredCompetitionId) requestedIds.add(featuredCompetitionId);
    const competitionPromise = readHomeCompetitions(supabase, [...requestedIds]);
    competitionPromise.then((result) => {
      if (active && !result.error) {
        setData((current) => ({ ...current, competitions: result.data || [] }));
        setCompetitionsReady(true);
      }
    }).catch(() => {});
    const now = Date.now();
    const from = new Date(now - 14 * 86400000).toISOString();
    const to = new Date(now + 14 * 86400000).toISOString();
    // Les compétitions lues sont celles que l'accueil peut montrer (publiques ou choisies
    // dans l'admin). Le bloc « Belges à suivre » utilise aussi leurs matchs proches.
    const forCompetitions = (read) => competitionPromise.then((result) => {
      if (result.error) return { data: null, error: result.error };
      const ids = (result.data || []).map((competition) => competition.id);
      return ids.length ? read(ids) : { data: [], error: null };
    });
    const recentMatchesPromise = forCompetitions((ids) => readAll(() => supabase.from("matches").select(PUBLIC_MATCH_FIELDS).in("competition_id", ids).gte("kickoff", from).lte("kickoff", to).order("kickoff", { ascending: false })));
    const [recentMatchResult, competitionResult, seasonResult] = await Promise.all([
      recentMatchesPromise,
      competitionPromise,
      forCompetitions((ids) => readCompetitionSeasons(supabase, ids)),
    ]);
    const firstError = [recentMatchResult, competitionResult, seasonResult].find((result) => result.error);
    if (firstError) throw firstError.error;
    const competitionRows = competitionResult.data || [];
    const seasonRows = seasonResult.data || [];
    const recentMatches = recentMatchResult.data || [];
    const activeCarousel = rankHomeCompetitions(competitionRows.map((competition) => {
      const competitionSeasons = seasonRows.filter((season) => season.competition_id === competition.id);
      const activeSeason = sortPublicSeasons(competitionSeasons)[0];
      return { competition, matches: seasonScopedMatches(competitionSeasons, recentMatches.filter((match) => match.competition_id === competition.id), activeSeason?.id) };
    }), { now, featuredId: featuredCompetitionId, configuredIds: configuredCompetitionIds.split(",").filter(Boolean) });
    const carouselMatchResults = await Promise.all(activeCarousel.map(({ competition }) => {
      const competitionSeasons = seasonRows.filter((season) => season.competition_id === competition.id);
      const activeSeason = sortPublicSeasons(competitionSeasons)[0];
      // Saisons existantes mais aucune publiée : aucun match (jamais de campagnes mélangées).
      if (!activeSeason && competitionSeasons.length) return Promise.resolve({ data: [] });
      return loadHomeCompetitionMatches(supabase, competition.id, activeSeason?.id);
    }));
    const matchesById = new Map((recentMatchResult.data || []).map((match) => [match.id, match]));
    if (carouselMatchResults.some((result) => result.error)) throw carouselMatchResults.find((result) => result.error).error;
    carouselMatchResults.forEach((result) => (result.data || []).forEach((match) => matchesById.set(match.id, match)));

    // Charger UNIQUEMENT les clubs référencés par les matchs affichés, par
    // paquets. L'accueil reste rapide quel que soit le nombre total de clubs en base
    // (ligues + coupes + sélections + clubs étrangers des Belges) — pas besoin de limiter.
    const neededClubIds = new Set();
    for (const match of matchesById.values()) { if (match.home_club_id) neededClubIds.add(match.home_club_id); if (match.away_club_id) neededClubIds.add(match.away_club_id); }
    const clubs = await loadHomeClubs(supabase, [...neededClubIds]);

    if (active) setData({
      loading: false,
      matches: [...matchesById.values()],
      clubs,
      competitions: competitionRows,
      seasons: seasonRows,
      prefetchedCompetitions: new Set(activeCarousel.map(({ competition }) => competition.id)),
    });
  })().catch(() => { if (active) { setSportError(true); setData((current) => ({ ...current, loading: false })); } }); return () => { active = false; }; }, [config.ready, configuredCompetitionIds, featuredCompetitionId]);

  const sportMatches = useMemo(() => {
    const followed = new Set(belgians.followedClubIds);
    const watched = watch.matches.filter((match) => followed.has(match.home_club_id) || followed.has(match.away_club_id));
    return [...new Map([...data.matches, ...watched].map((match) => [match.id, match])).values()];
  }, [data.matches, watch.matches, belgians.followedClubIds]);
  const sportClubs = useMemo(() => ({ ...watch.clubs, ...data.clubs }), [data.clubs, watch.clubs]);
  const view = useMemo(() => {
    const now = new Date();
    const chronological = [...sportMatches].filter((match) => match.kickoff).sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff));
    const players = belgians.players;

    const watched = homeBelgianMatches(chronological, players, now);
    const upcoming = homeBelgianUpcoming(chronological, players, now);

    const europeIds = new Set(data.competitions.filter(isEurope).map((competition) => competition.id));
    const europeMatches = chronological.filter((match) => europeIds.has(match.competition_id));
    const europe = [...europeMatches.filter((match) => match.status !== "finished" && new Date(match.kickoff) >= now), ...europeMatches.filter((match) => match.status === "finished").reverse()].slice(0, 5);
    return { watched, upcoming, europe };
  }, [data, sportMatches, belgians.players]);

  const sectionMap = Object.fromEntries(config.sections.map((section) => [section.key, section]));
  const featured = belgians.form.find((item) => item.player.id === (config.form_spotlight?.featured_player_id || abroadConfig.hero.featured_player_id)) || belgians.form[0];
  const prospect = prospects.moment.find((item) => item.player.id !== featured?.player.id);
  const secondaryFormPlayers = belgians.form.filter((item) => item.player.id !== featured?.player.id && item.player.id !== prospect?.player.id).slice(0, 4);
  const followedClubIds = belgians.followedClubIds;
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
    live: <LiveScoreRibbon config={sectionMap.live} competitions={publicCompetitions} clubs={sportClubs} followedClubIds={followedClubIds} onLiveChange={setHomeLiveNow} />,
    jpl: activeCompetitionSlide ? (
      <div className="overflow-hidden rounded-2xl border border-line/10 bg-surface/60 text-content">
        <div className="border-b border-line/10 px-4 py-4 sm:px-5">
          {competitionTiles.length > 1 && <div role="group" aria-label="Choisir la compétition à afficher" className="mb-4 flex gap-2 overflow-x-auto pb-2 lg:overflow-visible lg:pb-0">
            {competitionTiles.map((slide) => {
              const selected = slide.competition.id === activeCompetitionSlide.competition.id;
              return <button key={slide.competition.id} type="button" aria-pressed={selected} aria-controls="home-competition-preview"
                onClick={() => setActiveCompetitionId(slide.competition.id)}
                className={`flex w-[5.7rem] shrink-0 flex-col items-center justify-start gap-1.5 rounded-xl border px-1.5 py-2 text-center transition sm:w-24 lg:w-auto lg:min-w-0 lg:flex-1 lg:px-2 ${selected ? "border-accent/50 bg-accent/10 text-content" : "border-line/10 bg-gradient-to-br from-surface to-bg/60 text-muted hover:border-accent/40 hover:text-content"}`}>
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
            <Link href={activeCompetitionSlide.href} prefetch={false} className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-line/10 bg-surface px-3 py-2 text-xs font-bold transition hover:border-accent/50">
              {activeCompetitionSlide.kind === "belgians" ? "Voir les matchs" : (sectionMap.jpl?.action || "Voir la compétition")}<ArrowRight aria-hidden size={14} />
            </Link>
          </div>
        </div>
        <div id="home-competition-preview" role="region" aria-labelledby="home-competition-current">
          {previewKey && !loadedPreview ? <p role="status" className="p-4 text-sm text-muted">Chargement de l’aperçu…</p>
            : loadedPreview?.error ? <p className="p-4 text-sm text-muted">Aperçu momentanément indisponible.</p>
            : <div className="grid grid-cols-1 lg:grid-cols-3 [&>*]:min-w-0">
          {activeCompetitionSlide.kind === "belgians" ? <div className="p-4"><div className="mb-3 text-sm font-black">À suivre cette semaine</div><p className="text-xs leading-5 text-muted">Une vue rapide des rencontres des clubs où évoluent les Belges suivis par Belfoot.</p><Link href="/belges-a-l-etranger" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-amber-500">Voir les joueurs<ArrowRight className="h-3.5 w-3.5" /></Link></div> : activeCompetitionSlide.knockout ? <div className="p-4"><div className="mb-3 flex items-center gap-2 text-sm font-black"><Trophy className="h-4 w-4 text-amber-500" />{activeCompetitionSlide.currentKnockoutPhase ? phaseLabel(activeCompetitionSlide.currentKnockoutPhase) : "Élimination directe"}</div>{activeCompetitionSlide.currentKnockoutMatches?.length ? <div className="space-y-1.5">{activeCompetitionSlide.currentKnockoutMatches.map((match) => <MatchRow key={match.id} m={match} clubs={previewClubs} href={`/matchs/${match.id}`} compact />)}</div> : <p className="text-xs leading-5 text-muted">Les rencontres sont présentées tour par tour.</p>}<Link prefetch={false} href={activeCompetitionSlide.href} className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-amber-500">Voir tous les tours<ArrowRight className="h-3.5 w-3.5" /></Link></div> : activeCompetitionSlide.nationsLeague ? <div className="p-4"><div className="mb-3 text-sm font-black">Classement par groupe</div><NationsLeagueStandings groups={activeCompetitionSlide.nationsGroups} clubs={previewClubs} division={homeNationsDivision} onDivisionChange={setHomeNationsDivision} compact /></div> : activeCompetitionSlide.groups?.length ? <div className="p-4"><div className="mb-3 text-sm font-black">Classement par groupe</div><GroupStandings groups={activeCompetitionSlide.groups} clubs={previewClubs} entityLabel={activeCompetitionSlide.competition.competition_scope === "international" ? "Sélection" : null} compact /></div> : <Link prefetch={false} href={`${activeCompetitionSlide.href}?tab=classement`} className="p-4 transition hover:bg-line/[0.04]"><div className="mb-3 text-sm font-black">Classement <span className="text-muted">(Top 5)</span></div><div className="divide-y divide-line/10">{activeCompetitionSlide.standings.slice(0, 5).map((row, index) => <div key={row.club} className="flex items-center gap-2 py-2"><span className="w-5 text-center text-xs text-muted">{index + 1}</span>{previewClubs[row.club]?.logo_url && <img src={previewClubs[row.club].logo_url} className="h-5 w-5 object-contain" alt="" />}<span className="min-w-0 flex-1 truncate text-xs font-semibold">{previewClubs[row.club]?.name || "—"}</span><b className="text-xs">{row.pts}</b></div>)}{!activeCompetitionSlide.standings.length && <p className="py-2 text-xs text-muted">Classement non disponible pour ce format.</p>}</div></Link>}
          <div className="border-t border-line/10 p-4 lg:border-l lg:border-t-0">{activeCompetitionSlide.kind === "belgians" ? <><div className="mb-3 text-sm font-black">Belges concernés</div><div className="space-y-2">{activeCompetitionSlide.players.map((item) => <Link prefetch={false} key={item.player.id} href={`/players/${item.player.id}`} className="flex items-center gap-2 rounded-lg p-1 transition hover:bg-line/[0.06]"><PlayerPhoto player={item.player} className="h-8 w-8 rounded-lg" /><span className="min-w-0"><span className="block truncate text-xs font-bold">{item.player.name}</span><span className="block truncate text-[10px] text-muted">{item.club?.name}</span></span></Link>)}{!activeCompetitionSlide.players.length && <p className="text-xs text-muted">Aucun joueur concerné pour le moment.</p>}</div></> : <><div className="mb-3 text-sm font-black">Derniers résultats</div><div className="space-y-1.5 max-sm:[&>*:nth-child(n+4)]:hidden">{activeCompetitionSlide.recent.map((match) => <MatchRow key={match.id} m={match} clubs={previewClubs} href={`/matchs/${match.id}`} compact />)}{!activeCompetitionSlide.recent.length && <p className="text-xs text-muted">Aucun résultat disponible.</p>}</div></>}</div>
          <div className="border-t border-line/10 p-4 lg:border-l lg:border-t-0"><div className="mb-3 text-sm font-black">Prochains matchs</div><div className="space-y-1.5 max-sm:[&>*:nth-child(n+4)]:hidden">{activeCompetitionSlide.upcoming.map((match) => <MatchRow key={match.id} m={match} clubs={previewClubs} href={`/matchs/${match.id}`} compact />)}{!activeCompetitionSlide.upcoming.length && <p className="text-xs text-muted">Aucun match programmé.</p>}</div></div>
        </div>}
        </div>
      </div>
    ) : <EmptyBlock>Les compétitions à la une apparaîtront ici.<AdminHint>à choisir dans l’administration (page d’accueil).</AdminHint></EmptyBlock>,

    watch: view.upcoming.length ? <SwipeRow label="Prochains matchs des Belges" width="[&>li]:w-[72%]" className="sm:grid-cols-2 lg:grid-cols-4">{view.upcoming.map(({ match, players }) => <li key={match.id}><BelgianMatchTile match={match} players={players} clubs={sportClubs} live={isMatchLive(match)} /></li>)}</SwipeRow>
      : watch.error || belgians.error ? <EmptyBlock>Les matchs des Belges sont momentanément indisponibles.</EmptyBlock> : null,

    form: featured || prospect ? <div className="space-y-3">
      <SwipeRow label="Joueurs du moment" width={featured && prospect ? "[&>li]:w-[86%]" : "[&>li]:w-full"} className={featured && prospect ? "lg:grid-cols-2" : ""}>
        {featured && <li><MomentCard days={ABROAD_FORM_DAYS} title="Belge du moment" item={featured} cells={momentCells({ ...featured, appearances: featured.recentCount })} note={featured.player.id === config.form_spotlight?.featured_player_id ? config.form_spotlight?.note : ""} /></li>}
        {prospect && <li><MomentCard days={30} title="Espoir du moment" item={prospect} cells={momentCells(prospect)} /></li>}
      </SwipeRow>
      {secondaryFormPlayers.length > 0 && <SwipeRow label="Autres Belges en forme" width="[&>li]:w-[38%]" className="sm:grid-cols-4">{secondaryFormPlayers.map((item) => <li key={item.player.id}><FormTile item={item} /></li>)}</SwipeRow>}
      <p className="text-xs text-muted">À l’étranger : jusqu’à cinq matchs sur {ABROAD_FORM_DAYS} jours, les plus récents pèsent davantage. Espoirs : buts et passes en club sur 30 jours.</p>
    </div> : belgians.error ? <EmptyBlock>Les performances sont momentanément indisponibles.</EmptyBlock> : null,

    releve: prospects.eleven ? <HomeProspects eleven={prospects.eleven} latest={prospects.latest} minutes={prospects.minutes} /> : null,

    leagues: belgians.leagues.length ? <SwipeRow label="Championnats des Belges" width="[&>li]:w-[38%]" className="sm:grid-cols-4 lg:grid-cols-7">{belgians.leagues.map((league, index) => <li key={league.name}><Link href="/belges-a-l-etranger" prefetch={false} className={`block h-full p-3 ${tile} ${focus}`}>{league.logo ? <img src={league.logo} className="h-8 w-8 object-contain" alt="" /> : <Globe2 aria-hidden className={`h-8 w-8 ${index % 2 ? "text-violet-400" : "text-sky-400"}`} />}<div className="mt-3 truncate text-xs font-black">{league.name}</div><div className="mt-1 text-xl font-black">{league.count}</div><div className="text-[10px] text-muted">Belge{league.count > 1 ? "s" : ""} suivi{league.count > 1 ? "s" : ""}</div></Link></li>)}</SwipeRow> : <EmptyBlock>Les championnats étrangers suivis apparaîtront automatiquement ici.</EmptyBlock>,

    europe: view.europe.length ? <div className="space-y-2">{view.europe.map((match) => <MatchRow key={match.id} m={match} clubs={sportClubs} href={`/matchs/${match.id}`} />)}</div> : <EmptyBlock>Ce bloc peut rester masqué tant que les compétitions européennes ne sont pas alimentées.</EmptyBlock>,

    noyau: (() => {
      const welcome = community.welcome;
      const intro = forumWelcomeExcerpt(welcome?.forum_posts?.[0]?.body);
      const topics = community.topics.filter((topic) => topic.id !== welcome?.id);
      return (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Link prefetch={false} href={welcome ? `/forum/${welcome.id}` : "/forum"} className="group flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/[0.12] via-surface to-surface p-4 transition hover:border-amber-500/60 focus-visible:ring-2 focus-visible:ring-amber-500 sm:p-5">
            <span className="rounded-xl bg-amber-500/15 p-2.5 text-amber-500"><MessagesSquare size={20} aria-hidden /></span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-content">Bienvenue dans Le Noyau</h3>
              <p className="mt-1 break-words text-base font-black text-content">{welcome?.title || "Découvre la communauté de Belfoot"}</p>
              {intro && <p className="mt-1 line-clamp-2 text-sm leading-5 text-muted">{intro}</p>}
              <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-content">{welcome ? "Lire le message" : "Ouvrir Le Noyau"}<ArrowRight size={14} aria-hidden /></span>
            </div>
          </Link>
          <div className="rounded-2xl border border-line/10 bg-surface p-4">
            <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-muted">Discussions récentes</div>
            <div className="space-y-1.5">
              {topics.slice(0, 3).map((t) => (
                <Link prefetch={false} key={t.id} href={`/forum/${t.id}`} className="block truncate text-sm hover:text-accent"><span className="font-semibold">{t.title}</span> <span className="text-xs text-muted">· {t.author_name || "Membre"}</span></Link>
              ))}
              {topics.length === 0 && <p className="text-xs text-muted">Aucune autre discussion récente.</p>}
            </div>
          </div>
        </div>
      );
    })(),
  };

  const belgiansToday = view.upcoming.every(({ match }) => sameLocalDay(match.kickoff, new Date()));
  const meta = {
    jpl: { href: "/competitions", action: "Toutes les compétitions", icon: Trophy, color: "text-amber-400", label: "Les compétitions", subtitle: "Classements, résultats et prochains matchs." },
    noyau: { href: "/forum", icon: MessagesSquare, color: "text-cyan-400" },
    // Les matchs des Belges suivis sont une vue transversale : le calendrier
    // classique impose une compétition et ne peut pas les afficher ensemble.
    watch: { href: "/direct", icon: CalendarDays, label: belgiansToday ? undefined : sectionMap.watch?.label.replace(/ aujourd[’']hui$/i, "") },
    form: { href: "/belges-a-l-etranger", icon: Flame, color: "text-orange-400" },
    releve: { href: "/espoirs-belges", icon: Shirt, color: "text-emerald-500" },
    leagues: { href: "/belges-a-l-etranger", icon: Globe2, color: "text-sky-400" },
    europe: { href: "/matchs", icon: Trophy },
  };

  const liveEnabled = sectionMap.live?.enabled;
  const showNews = sectionMap.news?.enabled;
  const showBrief = sectionMap.brief?.enabled;
  const homeDossier = showNews ? dossier : null;
  const homePortraits = showNews ? portraits : [];
  const twoColumns = showNews && (liveEnabled || homeDossier);
  const newsFallback = showNews
    ? <p className="border-t border-line/15 p-4 text-sm text-muted">{newsError ? "Les actualités sont momentanément indisponibles." : "Les prochains articles apparaîtront ici."}</p>
    : null;
  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-8 -z-10 h-72 bg-[radial-gradient(circle_at_top,rgba(227,6,19,0.14),transparent_68%)]" />
      <HomeBanner hero={config.hero} stats={[
        { label: "Belges à l’étranger", value: belgians.counts?.players, href: "/belges-a-l-etranger", icon: MapPin },
        { label: "championnats couverts", value: belgians.counts?.leagues, href: "/competitions", icon: Trophy },
        { label: "espoirs de 23 ans et moins", value: prospects.count, href: "/espoirs-belges", icon: Sparkles },
      ]} />
      {/* Téléphone : la une, les matchs, le fil et les portraits, le dossier. Ordinateur : deux rangées de deux
          blocs de hauteur voisine ; sans dossier, le fil prend toute la largeur. */}
      <div className={`grid min-w-0 grid-cols-1 gap-6 lg:items-start ${twoColumns ? "lg:grid-cols-[minmax(0,1.8fr)_minmax(20rem,1fr)]" : ""}`}>
        {showNews && <div className={`min-w-0 lg:order-1 ${homeLiveNow ? "order-2" : "order-1"}`}>
          <HomeLead entries={news} settings={editorialSettings} fallback={newsFallback} />
        </div>}
        {liveEnabled && <div className={`min-w-0 empty:hidden lg:order-2 ${homeLiveNow ? "order-1" : "order-2"}`}>
          {competitionsReady ? content.live : sportError ? <Link href="/direct" className="mt-11 block rounded-2xl border border-line/10 bg-surface p-3 text-sm font-bold">Voir le direct</Link> : <div className="mt-11 h-24 animate-pulse rounded-2xl bg-surface" aria-label="Chargement des matchs" />}
        </div>}
        {(showBrief || homePortraits.length > 0) && <div className={`order-3 min-w-0 space-y-6 empty:hidden ${homeDossier ? "" : "lg:col-span-full"}`}>
          {showBrief && <HomeFeed entries={news} settings={editorialSettings} showNews={showNews} error={newsError} wide={!homeDossier || !twoColumns} />}
          {homePortraits.length > 0 && <HomePortraits entries={homePortraits} settings={editorialSettings} />}
        </div>}
        {homeDossier && <div className="order-4 min-w-0">
          <HomeDossier entry={homeDossier} settings={editorialSettings} />
        </div>}
      </div>

      <div className="mt-8 space-y-9">{config.sections.filter((section) => section.enabled && !["live", "news", "brief"].includes(section.key)).map((section) => {
        // Chaque bloc attend seulement ses propres données.
        const state = { noyau: community, watch: { loading: watch.loading || belgians.loading, error: false }, leagues: belgians, form: { loading: belgians.loading, error: false }, releve: { loading: prospects.loading, error: false } }[section.key]
          || { loading: data.loading, error: sportError };
        const { loading, error } = state;
        const body = loading ? <div className="h-32 animate-pulse rounded-2xl bg-surface" /> : error ? <EmptyBlock>Ces informations sont momentanément indisponibles.</EmptyBlock> : content[section.key];
        // Rien à montrer : pas de cadre vide.
        if (!body) return null;
        return <section key={section.key} id={section.key === "watch" ? "belges-a-suivre" : undefined} className="scroll-mt-24">
          <SectionTitle section={section} {...meta[section.key]} />
          {body}
        </section>;
      })}</div>
    </div>
  );
}
