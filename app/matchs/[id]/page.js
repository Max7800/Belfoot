"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { BarChart3, Clock3, LayoutList, MapPin, Radio, RefreshCw, Shirt, UserRound, Users } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useLabels } from "@/lib/labels";
import MatchLineups from "@/components/football/MatchLineups";
import MatchSubstitutions, { SubstitutionPair } from "@/components/football/MatchSubstitutions";
import MatchPlayerRatings from "@/components/football/MatchPlayerRatings";
import MatchTeamStats from "@/components/football/MatchTeamStats";
import DiableRatings from "@/components/football/DiableRatings";
import { isMatchLive, matchStatusMeta } from "@/lib/matchStatus";
import { competitionMatchPath } from "@/lib/competitionRoutes";
import FirstPaint from "@/components/FirstPaint";
import DiscussButton from "@/components/forum/DiscussButton";
import { eventDetailLabel, findMatchPlayer, matchEventMinute, matchSubstitution } from "@/lib/matchLineup";
import { phaseLabel } from "@/lib/phaseLabels";
import { repairMojibake } from "@/lib/mojibake";
import { matchEventSide } from "@/lib/matchComparison";
import { createRealtimeRefresh } from "@/lib/realtimeRefresh";

const eventIcon = (type) => ({ goal: "⚽", yellow: "🟨", red: "🟥", sub: "🔁" }[type] || "•");

// Frise des faits du match (esprit widget API-Sports) : minute au centre,
// faits de l’équipe à domicile à gauche, de l’extérieur à droite.
// Nom de joueur cliquable quand la fiche est connue (identifiant de l'événement,
// sinon retrouvé parmi les joueurs du match : passeur, joueur entrant).
function PlayerName({ name, playerId, rows, className = "" }) {
  const id = playerId || findMatchPlayer(name, rows);
  return id ? <Link prefetch={false} href={`/players/${id}`} className={`${className} hover:text-accent hover:underline`}>{name}</Link> : <span className={className}>{name}</span>;
}

function EventList({ events, players, clubs, homeId, awayId, rows = [], empty, limit }) {
  const shown = limit ? events.slice(-limit).reverse() : events;
  if (!shown.length) return <p className="rounded-2xl border border-dashed border-line/15 p-5 text-center text-sm text-muted">{empty}</p>;
  return <div className="divide-y divide-line/10 overflow-hidden rounded-2xl border border-line/10 bg-surface/45">{shown.map((event, index) => {
    const name = repairMojibake(event.player_name || players[event.player_id]?.name) || "—";
    const assist = repairMojibake(event.assist_name);
    const detail = eventDetailLabel(event.detail);
    const player = <PlayerName name={name} playerId={event.player_id} rows={rows} />;
    const assistLink = assist ? <PlayerName name={assist} rows={rows} /> : null;
    let line = player;
    let sub = null;
    if (event.type === "goal") {
      line = <>{player}{detail ? ` (${detail})` : ""}</>;
      if (assistLink) sub = <>Passe : {assistLink}</>;
    } else if (event.type === "yellow" || event.type === "red") sub = detail;
    else if (event.type === "sub") {
      line = <SubstitutionPair change={matchSubstitution(event, rows, players)} />;
    }
    const side = matchEventSide(event, homeId, awayId);
    const home = side === "home";
    const minute = matchEventMinute(event);
    const fact = <span className={`flex min-w-0 items-start gap-2 ${home ? "sm:flex-row-reverse sm:text-right" : ""}`}>
      <span className="shrink-0">{/missed penalty/i.test(event.detail || "") ? "❌" : eventIcon(event.type)}</span>
      <span className="min-w-0 break-words"><span className={event.type === "sub" ? "block text-xs" : "block font-medium"}>{line}</span>{sub && <span className="block text-xs text-muted">{sub}</span>}</span>
      {clubs[event.club_id]?.logo_url && <img src={clubs[event.club_id].logo_url} className="ml-auto mt-0.5 h-5 w-5 shrink-0 object-contain sm:hidden" alt={clubs[event.club_id].name || ""} />}
    </span>;
    if (!side) return <div key={event.id || index} className="flex items-center justify-center gap-2 px-3 py-2 text-sm"><span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-muted">{minute}</span>{fact}<span className="text-xs text-muted">Équipe non précisée</span></div>;
    return <div key={event.id || index} className="grid grid-cols-[2.4rem_minmax(0,1fr)] items-center gap-2 px-3 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)]">
      <span className="col-start-1 row-start-1 justify-self-center rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted sm:col-start-2">{minute}</span>
      <div className={`col-start-2 row-start-1 min-w-0 ${home ? "sm:col-start-1" : "sm:col-start-3"}`}>{fact}</div>
    </div>;
  })}</div>;
}

export default function MatchPage() {
  const { id } = useParams();
  const [m, setM] = useState(undefined);
  const [clubs, setClubs] = useState({});
  const [events, setEvents] = useState([]);
  const [players, setPlayers] = useState({});
  const [comp, setComp] = useState(null);
  const [lineups, setLineups] = useState([]);
  const [matchPlayerStats, setMatchPlayerStats] = useState([]);
  const [teamStats, setTeamStats] = useState([]);
  const [callups, setCallups] = useState([]);
  const [activeTab, setActiveTab] = useState("summary");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [realtime, setRealtime] = useState("connecting");
  const lastDetailRefresh = useRef(0);
  const L = useLabels();

  const refreshScore = useCallback(async () => {
    const { data } = await supabase.from("matches").select("*").eq("id", id).maybeSingle();
    if (data) { setM(data); setLastUpdated(new Date()); }
  }, [id]);
  const refreshEvents = useCallback(async () => {
    const { data, error } = await supabase.from("match_events").select("*").eq("match_id", id).order("minute", { ascending: true });
    if (!error) setEvents(data || []);
  }, [id]);
  const refreshDetails = useCallback(async () => {
    lastDetailRefresh.current = Date.now();
    const [li, ps, ts, ca] = await Promise.all([
      supabase.from("match_lineups").select("*").eq("match_id", id),
      supabase.from("match_player_stats").select("*").eq("match_id", id),
      supabase.from("match_team_stats").select("*").eq("match_id", id),
      supabase.from("national_match_callups").select("*").eq("match_id", id),
    ]);
    if (!li.error) setLineups(li.data || []);
    if (!ps.error) setMatchPlayerStats(ps.data || []);
    if (!ts.error) setTeamStats(ts.data || []);
    if (!ca.error) setCallups(ca.data || []);
    const playerIds = [...new Set([...(ps.data || []).map((row) => row.player_id), ...(ca.data || []).map((row) => row.player_id)].filter(Boolean))];
    if (playerIds.length) {
      const { data, error } = await supabase.from("players").select("id,name,photo_url").in("id", playerIds);
      if (!error) setPlayers((current) => ({ ...current, ...Object.fromEntries((data || []).map((player) => [player.id, player])) }));
    }
  }, [id]);
  useEffect(() => { (async () => {
    const { data: match } = await supabase.from("matches").select("*").eq("id", id).maybeSingle();
    if (!match) { setM(null); return; }
    setM(match); setLastUpdated(new Date());
    const ids = [match.home_club_id, match.away_club_id].filter(Boolean);
    const [cl, ev, cp, li, ps, ts, ca] = await Promise.all([
      supabase.from("clubs").select("id,name,logo_url,primary_color,team_type,national_followed,national_category,national_gender").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
      supabase.from("match_events").select("*").eq("match_id", id).order("minute", { ascending: true }),
      match.competition_id ? supabase.from("competitions").select("id,name,slug,logo_url").eq("id", match.competition_id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from("match_lineups").select("*").eq("match_id", id),
      supabase.from("match_player_stats").select("*").eq("match_id", id),
      supabase.from("match_team_stats").select("*").eq("match_id", id),
      supabase.from("national_match_callups").select("*").eq("match_id", id),
    ]);
    const clubMap = Object.fromEntries((cl.data || []).map((club) => [club.id, club]));
    setClubs(clubMap); setEvents(ev.data || []); setComp(cp.data || null); setLineups(li.data || []); setMatchPlayerStats(ps.data || []); setTeamStats(ts.data || []); setCallups(ca.data || []);
    const playerIds = [...new Set([...(ev.data || []).map((event) => event.player_id), ...(ps.data || []).map((row) => row.player_id), ...(ca.data || []).map((row) => row.player_id)].filter(Boolean))];
    if (playerIds.length) {
      const { data: playerRows } = await supabase.from("players").select("id,name,photo_url").in("id", playerIds);
      setPlayers(Object.fromEntries((playerRows || []).map((player) => [player.id, player])));
    }
  })().catch(() => setM(null)); }, [id]);

  useEffect(() => {
    const eventRefresh = createRealtimeRefresh(() => document.visibilityState === "visible" ? refreshEvents() : undefined);
    const detailRefresh = createRealtimeRefresh(() => document.visibilityState === "visible" ? refreshDetails() : undefined);
    const visible = () => { if (document.visibilityState === "visible") { eventRefresh.schedule(); detailRefresh.schedule(); } };
    document.addEventListener("visibilitychange", visible);
    const matchChannel = supabase.channel(`match-live-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${id}` }, (payload) => {
        if (payload.new?.id) { setM(payload.new); setLastUpdated(new Date()); }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "match_events", filter: `match_id=eq.${id}` }, eventRefresh.schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_lineups", filter: `match_id=eq.${id}` }, detailRefresh.schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_player_stats", filter: `match_id=eq.${id}` }, detailRefresh.schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_team_stats", filter: `match_id=eq.${id}` }, detailRefresh.schedule)
      .subscribe((status) => setRealtime(status === "SUBSCRIBED" ? "connected" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" ? "fallback" : "connecting"));
    return () => { eventRefresh.stop(); detailRefresh.stop(); document.removeEventListener("visibilitychange", visible); supabase.removeChannel(matchChannel); };
  }, [id, refreshEvents, refreshDetails]);

  useEffect(() => {
    if (!isMatchLive(m)) return undefined;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") { refreshScore(); refreshEvents(); if (Date.now() - lastDetailRefresh.current >= 60000) refreshDetails(); } }, 30000);
    return () => window.clearInterval(timer);
  }, [m, refreshEvents, refreshScore, refreshDetails]);

  const diableSquad = useMemo(() => {
    const nationalTeamId = Object.values(clubs).find((club) => club.team_type === "national" && club.national_followed && club.national_category === "senior" && (club.national_gender || "men") === "men")?.id;
    if (!nationalTeamId) return [];
    return callups.filter((row) => row.national_team_id === nationalTeamId && ["started", "played"].includes(row.status) && players[row.player_id]).map((row) => ({ ...row, player: players[row.player_id] }));
  }, [callups, clubs, players]);

  if (m === undefined) return <FirstPaint />;
  if (m === null) return <p className="text-muted">Match introuvable.</p>;
  const home = clubs[m.home_club_id] || {};
  const away = clubs[m.away_club_id] || {};
  const status = matchStatusMeta(m);
  const scheduled = status.key === "scheduled";
  const hasLineup = lineups.length > 0 || matchPlayerStats.some((row) => row.starter);
  const lineupTitle = L("match.lineups", "Compositions");
  const startersEmpty = L("match.starters.empty", scheduled ? "Les compositions apparaîtront ici dès qu’elles seront disponibles." : "Composition non disponible.");
  const tabs = [
    ["summary", "Résumé", 0, LayoutList], ["events", "Événements", events.length, Clock3], ["lineups", "Compos", lineups.length, Shirt],
    ["stats", "Stats", teamStats.length, BarChart3], ["players", "Joueurs", matchPlayerStats.length, Users],
  ];
  const kickoffLabel = m.kickoff ? new Date(m.kickoff).toLocaleString("fr-BE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(" ", " · ") : null;
  const roundLabel = m.round_raw ? phaseLabel(m.round_raw) : m.matchday ? `Journée ${m.matchday}` : null;
  const venue = [m.ext?.venue_name, m.ext?.venue_city].filter(Boolean).join(", ") || null;
  const referee = m.ext?.referee ? repairMojibake(String(m.ext.referee).split(",")[0]) : null;
  // Textes publics selon l'état du match (jamais de jargon d'administration).
  const emptyEvents = status.key === "scheduled" ? "Les faits du match apparaîtront pendant la rencontre."
    : status.live ? "Aucun fait de match pour l’instant."
      : "Aucun fait de match disponible pour cette rencontre.";
  const emptyTeamStats = status.key === "scheduled" ? "Les statistiques collectives seront disponibles après le coup d’envoi." : "Statistiques collectives pas encore disponibles.";

  return <div className="mx-auto max-w-5xl">
    <div className="mb-2 flex flex-wrap items-center justify-center gap-2 text-center text-xs uppercase tracking-wider text-muted">
      {comp ? <Link prefetch={false} href={competitionMatchPath(comp, m)} className="inline-flex items-center gap-1.5 rounded-full border border-line/15 bg-surface px-3 py-1 font-bold text-content transition hover:border-accent/40 hover:text-accent">{comp.logo_url && <img src={comp.logo_url} className="h-4 w-4 object-contain" alt="" />}{comp.name}<span aria-hidden>→</span></Link> : null}
      {roundLabel ? <span className="font-bold">{roundLabel}</span> : null}
    </div>
    <div className={`mb-3 flex items-center justify-center gap-3 rounded-3xl border bg-gradient-to-br from-surface via-surface2 to-bg px-3 py-6 shadow-[0_24px_70px_-42px_rgba(0,0,0,0.9)] sm:gap-6 sm:px-6 sm:py-8 ${status.live ? "border-red-500/30" : "border-line/10"}`}>
      {m.home_club_id ? <Link prefetch={false} href={`/clubs/${m.home_club_id}`} className="flex min-w-0 flex-1 flex-col items-center gap-2 transition hover:opacity-80">{home.logo_url && <img src={home.logo_url} className="h-14 w-14 object-contain sm:h-20 sm:w-20" alt="" />}<span className="text-center text-sm font-bold hover:text-accent sm:text-base">{home.name}</span></Link> : <div className="flex min-w-0 flex-1 flex-col items-center gap-2">{home.logo_url && <img src={home.logo_url} className="h-14 w-14 object-contain sm:h-20 sm:w-20" alt="" />}<span className="text-center text-sm font-bold sm:text-base">{home.name}</span></div>}
      <div className="shrink-0 text-center">{kickoffLabel && <div className="mb-1 text-[11px] font-semibold tabular-nums text-muted">{kickoffLabel}</div>}<div className="text-3xl font-black tabular-nums sm:text-5xl">{status.key === "scheduled" ? "– : –" : `${m.home_score ?? "-"} : ${m.away_score ?? "-"}`}</div><div className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] ${status.live ? "bg-red-500/15 text-red-400" : status.key === "finished" ? "bg-accent/15 text-accent" : "bg-white/[0.06] text-muted"}`}>{status.live && <span className="animate-pulse">●</span>}{status.key === "scheduled" ? "À venir" : status.label}</div></div>
      {m.away_club_id ? <Link prefetch={false} href={`/clubs/${m.away_club_id}`} className="flex min-w-0 flex-1 flex-col items-center gap-2 transition hover:opacity-80">{away.logo_url && <img src={away.logo_url} className="h-14 w-14 object-contain sm:h-20 sm:w-20" alt="" />}<span className="text-center text-sm font-bold hover:text-accent sm:text-base">{away.name}</span></Link> : <div className="flex min-w-0 flex-1 flex-col items-center gap-2">{away.logo_url && <img src={away.logo_url} className="h-14 w-14 object-contain sm:h-20 sm:w-20" alt="" />}<span className="text-center text-sm font-bold sm:text-base">{away.name}</span></div>}
    </div>

    {(venue || referee) && <div className="mb-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-muted">{venue && <span className="inline-flex items-center gap-1"><MapPin size={12} />{venue}</span>}{referee && <span className="inline-flex items-center gap-1"><UserRound size={12} />{referee}</span>}</div>}
    <div className="mb-5 flex flex-wrap items-center justify-center gap-2 text-[10px] text-muted"><span className={`h-1.5 w-1.5 rounded-full ${realtime === "connected" ? "bg-green-400" : realtime === "fallback" ? "bg-amber-400" : "bg-muted"}`} />{status.live ? (realtime === "connected" ? "Connexion au direct active" : realtime === "fallback" ? "Actualisation automatique" : "Connexion au direct…") : "Informations du match"}{lastUpdated && <span>· Score consulté à {lastUpdated.toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>}<button type="button" onClick={() => { refreshScore(); refreshEvents(); refreshDetails(); }} aria-label="Actualiser le match" className="rounded p-1 hover:bg-surface"><RefreshCw size={11} /></button><DiscussButton refType="match" refId={id} title={`Discussion : ${home.name || "?"} - ${away.name || "?"}`} label="Discuter" /></div>

    <nav className="mb-5 flex flex-wrap gap-1 rounded-2xl border border-line/10 bg-surface/70 p-1" aria-label="Contenu du match">
      {tabs.map(([key, label, count, Icon]) => <button key={key} type="button" onClick={() => setActiveTab(key)} aria-pressed={activeTab === key} className={`flex min-h-11 min-w-0 basis-[30%] grow items-center justify-center gap-1.5 rounded-xl border-b-2 px-1 text-[11px] font-black transition sm:basis-auto sm:px-3 sm:uppercase sm:tracking-wide ${activeTab === key ? "border-accent bg-accent/10 text-accent" : "border-transparent text-muted hover:bg-white/[0.04] hover:text-content"}`}>
        <Icon size={14} className="shrink-0" aria-hidden />{label}{count > 0 && <span className="hidden rounded-full bg-white/[0.07] px-1.5 py-0.5 text-[9px] tracking-normal sm:inline">{count}</span>}
      </button>)}
    </nav>

    {activeTab === "summary" && <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
      {!scheduled && <>
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-black uppercase tracking-wider">Le match en chiffres</h2>
            {teamStats.length > 0 && <button type="button" onClick={() => setActiveTab("stats")} className="text-xs font-bold text-muted hover:text-content hover:underline">Toutes les stats →</button>}
          </div>
          <MatchTeamStats homeClub={home} awayClub={away} rows={teamStats} compact empty={emptyTeamStats} />
        </section>
        <section><h2 className="mb-3 flex items-center gap-2 text-sm font-black uppercase tracking-wider">{status.live && <Radio size={14} className="text-red-400" />}Temps forts</h2><EventList events={events} players={players} clubs={clubs} homeId={m.home_club_id} awayId={m.away_club_id} rows={matchPlayerStats} empty={emptyEvents} limit={6} /></section>
      </>}
      {(scheduled || hasLineup) && <section className="lg:col-span-2">
        <h2 className="mb-3 text-sm font-black uppercase tracking-wider">{lineupTitle}</h2>
        <MatchLineups homeClub={home} awayClub={away} lineups={lineups} rows={matchPlayerStats} pitchOnly onOpen={() => setActiveTab("lineups")} labels={{ startersEmpty }} />
      </section>}
      {diableSquad.length > 0 && <section className="lg:col-span-2"><DiableRatings match={m} squad={diableSquad} title="Notes des Diables de ce match" /></section>}
    </div>}
    {activeTab === "events" && <section><h2 className="mb-3 flex items-center gap-2 text-sm font-black uppercase tracking-wider">{status.live && <Radio size={14} className="text-red-400" />}{L("match.events", "Faits du match")}</h2><EventList events={events} players={players} clubs={clubs} homeId={m.home_club_id} awayId={m.away_club_id} rows={matchPlayerStats} empty={emptyEvents} /></section>}
    {activeTab === "lineups" && <section>
      <h2 className="mb-3 text-lg font-black">{lineupTitle}</h2>
      <MatchLineups homeClub={home} awayClub={away} lineups={lineups} rows={matchPlayerStats}
        labels={{ starters: L("match.starters", "Titulaires"), bench: L("match.bench", "Remplaçants"), startersEmpty, home: L("match.home", "Domicile"), away: L("match.away", "Extérieur") }}>
        <MatchSubstitutions events={events} rows={matchPlayerStats} players={players} home={home} away={away} />
      </MatchLineups>
    </section>}
    {activeTab === "stats" && <section><h2 className="mb-3 text-lg font-black">Statistiques collectives</h2><MatchTeamStats homeClub={home} awayClub={away} rows={teamStats} empty={emptyTeamStats} /></section>}
    {activeTab === "players" && <section><div className="mb-3"><h2 className="text-lg font-black">Performances des joueurs</h2><p className="text-xs text-muted">Minutes, note et actions décisives enregistrées pour ce match.</p></div><MatchPlayerRatings homeClub={home} awayClub={away} rows={matchPlayerStats} /></section>}
  </div>;
}
