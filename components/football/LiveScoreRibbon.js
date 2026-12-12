"use client";

import Link from "next/link";
import { ArrowRight, Radio } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isMatchFinished, isMatchLive } from "@/lib/matchStatus";
import { supabase } from "@/lib/supabaseClient";
import { dayWindow, homeDefaultDay, localDayKey, matchesByDay, ribbonViewLabel } from "@/lib/liveDays";
import { createRealtimeRefresh } from "@/lib/realtimeRefresh";
import { ScoreRow, isBelgiumTeam } from "./ScoreLine";

// Bloc « Scores en direct » de l'accueil, refait le 30/10/2026 dans l'esprit de la
// page Direct (avant : une grande carte vedette, une grille de 4 cartes et « +4
// autres matchs », sans notion de jour). Vue par défaut : lib/liveDays.js (homeDefaultDay).
const DAYS_BACK = 2;
const DAYS_AHEAD = 7;
const MATCH_FIELDS = "id,competition_id,home_club_id,away_club_id,kickoff,status,minute,home_score,away_score,ext";
const weekday = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "Europe/Brussels" });

function matchStatusIsUpcoming(match, now) {
  return match.status === "scheduled" && Date.parse(match.kickoff) > now.getTime();
}

export default function LiveScoreRibbon({ config = {}, competitions = [], clubs: knownClubs = {}, followedClubIds = [], onMatchContext }) {
  const [matches, setMatches] = useState([]);
  const [extraClubs, setExtraClubs] = useState({});
  const [latestEvents, setLatestEvents] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedCompetition, setSelectedCompetition] = useState("all");
  const loadedIds = useRef(new Set());
  const knownClubsRef = useRef(knownClubs);
  useEffect(() => { knownClubsRef.current = knownClubs; }, [knownClubs]);
  const maxMatches = Math.min(20, Math.max(1, Number(config.max_matches) || 8));
  const competitionMap = useMemo(() => Object.fromEntries(competitions.map((competition) => [competition.id, competition])), [competitions]);
  const followed = useMemo(() => new Set(followedClubIds), [followedClubIds]);
  const clubs = useMemo(() => ({ ...extraClubs, ...knownClubs }), [extraClubs, knownClubs]);

  const load = useCallback(async () => {
    const ids = competitions.map((competition) => competition.id);
    if (!ids.length) { setLoading(false); return; }
    const { start, end } = dayWindow(new Date(), DAYS_BACK, DAYS_AHEAD);
    const [windowResult, liveResult] = await Promise.all([
      supabase.from("matches").select(MATCH_FIELDS).in("competition_id", ids).gte("kickoff", start.toISOString()).lt("kickoff", end.toISOString()).order("kickoff", { ascending: true }),
      supabase.from("matches").select(MATCH_FIELDS).in("competition_id", ids).eq("status", "live"),
    ]);
    const merged = [...new Map([...(windowResult.data || []), ...(liveResult.data || [])].map((match) => [match.id, match])).values()];
    loadedIds.current = new Set(merged.map((match) => match.id));
    setMatches(merged);
    // Clubs absents des données de l'accueil (matchs hors de ses listes) : lus ici.
    const missing = [...new Set(merged.flatMap((match) => [match.home_club_id, match.away_club_id]).filter((id) => id && !knownClubsRef.current[id]))];
    if (missing.length) {
      const { data } = await supabase.from("clubs").select("id,name,short_name,logo_url,team_type,national_followed,national_category").in("id", missing);
      setExtraClubs(Object.fromEntries((data || []).map((club) => [club.id, club])));
    }
    const liveIds = merged.filter(isMatchLive).map((match) => match.id);
    if (liveIds.length) {
      const { data } = await supabase.from("match_events").select("id,match_id,minute,type,player_name,detail").in("match_id", liveIds).order("minute", { ascending: false });
      const next = {};
      for (const event of data || []) if (!next[event.match_id]) next[event.match_id] = event;
      setLatestEvents(next);
    } else setLatestEvents({});
    setLoading(false);
  }, [competitions]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!competitions.length) return undefined;
    const ids = new Set(competitions.map((competition) => competition.id));
    const refresh = createRealtimeRefresh(() => document.visibilityState === "visible" ? load() : undefined);
    const visible = () => { if (document.visibilityState === "visible") refresh.schedule(); };
    document.addEventListener("visibilitychange", visible);
    const channel = supabase.channel("home-live-score-ribbon")
      .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, (payload) => { if (ids.has(payload.new?.competition_id || payload.old?.competition_id)) refresh.schedule(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "match_events" }, (payload) => { if (loadedIds.current.has(payload.new?.match_id || payload.old?.match_id)) refresh.schedule(); })
      .subscribe();
    return () => { refresh.stop(); document.removeEventListener("visibilitychange", visible); supabase.removeChannel(channel); };
  }, [competitions, load]);

  // Camp suivi : la Belgique, sinon le club d'un Belge suivi hors des compétitions belges.
  const followedSide = useCallback((match) => {
    if (isBelgiumTeam(clubs[match.home_club_id])) return "home";
    if (isBelgiumTeam(clubs[match.away_club_id])) return "away";
    if (competitionMap[match.competition_id]?.competition_scope === "belgique") return null;
    if (followed.has(match.home_club_id)) return "home";
    if (followed.has(match.away_club_id)) return "away";
    return null;
  }, [clubs, competitionMap, followed]);

  const view = loading ? null : homeDefaultDay(matches, new Date());
  const days = matchesByDay(matches);
  const now = new Date();
  const today = days[localDayKey(now)] || [];
  const pool = view === "live" ? matches.filter(isMatchLive) : (days[view] || []);
  const live = view === "live";
  const results = today.some(isMatchFinished) && !today.some((match) => matchStatusIsUpcoming(match, now));
  const quiet = today.length === 0;
  const international = today.length > 0 && today.every((match) => competitionMap[match.competition_id]?.competition_scope === "international");
  const monday = weekday.format(now) === "Mon";
  useEffect(() => {
    if (!loading) onMatchContext?.({ live, results, quiet, international, monday, now: Date.now() });
  }, [loading, live, results, quiet, international, monday, onMatchContext]);
  const competitionIds = [...new Set(pool.map((match) => match.competition_id))];
  const selection = selectedCompetition === "all" || competitionIds.includes(selectedCompetition) ? selectedCompetition : "all";
  const filtered = selection === "all" ? pool : pool.filter((match) => match.competition_id === selection);
  const shown = [...filtered].sort((a, b) => Number(Boolean(followedSide(b))) - Number(Boolean(followedSide(a))) || new Date(a.kickoff || 0) - new Date(b.kickoff || 0)).slice(0, maxMatches);
  const liveCount = live ? pool.length : 0;
  if (!loading && !shown.length && config.empty_mode === "hide") return null;
  const heading = config.label && config.label !== "Scores en direct" ? config.label : "Les matchs du jour";
  const label = view === localDayKey(now) && today.length
    ? results ? "Résultats" : today.some(isMatchFinished) ? "Aujourd’hui" : "Programme"
    : view ? ribbonViewLabel(view, now) : null;

  return <section data-force-dark={live ? "" : undefined} className={`min-w-0 overflow-hidden rounded-2xl border text-content ${live ? "border-red-400/55 bg-[#181421]" : "border-line/15 bg-surface"}`}
    style={live ? { backgroundColor: config.background_color, borderColor: config.border_color } : undefined}>
    <div className="flex items-center gap-2.5 border-b border-line/15 px-3 py-2.5">
      <Radio aria-hidden size={16} className={liveCount ? "shrink-0 text-red-400" : "shrink-0 text-muted"} />
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        <h2 className="text-sm font-black">{heading}</h2>
        {label && <span className={`text-[10px] font-bold ${live ? "text-red-300" : "text-muted"}`}>{label}</span>}
      </div>
      <Link href="/direct" prefetch={false} aria-label={config.action || "Voir tout le direct"} className="flex shrink-0 items-center gap-1 text-[11px] font-bold text-muted hover:text-content">Tout voir<ArrowRight size={13} /></Link>
    </div>
    {loading ? <div className="h-20 animate-pulse bg-white/5" />
      : shown.length ? <div className="p-2.5">
        {competitionIds.length > 1 && <div role="group" aria-label="Filtrer les matchs par compétition" className="mb-1.5 flex gap-1.5 overflow-x-auto pb-1.5">
          {[{ id: "all", name: "Tous", count: pool.length }, ...competitionIds.map((id) => ({ id, name: competitionMap[id]?.name || "Compétition", count: pool.filter((match) => match.competition_id === id).length }))].map((item) => <button key={item.id} type="button" aria-pressed={selection === item.id} onClick={() => setSelectedCompetition(item.id)} className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${selection === item.id ? "border-accent/70 bg-accent/15 text-content" : "border-line/15 text-muted hover:text-content"}`}>{item.name} <span className="opacity-70">{item.count}</span></button>)}
        </div>}
        <div tabIndex={0} aria-label="Liste des matchs, défilable" className="flex snap-x gap-2 overflow-x-auto overscroll-x-contain pb-2 lg:grid lg:max-h-80 lg:snap-none lg:overflow-x-hidden lg:overflow-y-auto lg:pb-0">
          {shown.map((match) => <div key={match.id} className="w-[10.75rem] shrink-0 snap-start overflow-hidden rounded-xl border border-line/15 bg-bg/45 lg:w-auto">
            <ScoreRow match={match} clubs={clubs} competition={competitionMap[match.competition_id] || { name: "Match" }} highlighted={Boolean(followedSide(match))} latestEvent={latestEvents[match.id]} ribbon />
          </div>)}
        </div>
      </div>
        : <p className="p-3 text-xs text-muted">Aucun match programmé pour le moment.</p>}
  </section>;
}
