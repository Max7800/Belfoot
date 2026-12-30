"use client";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarDays, ChevronRight, Globe2, MapPin, Shield, Star, Trophy, Users } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useNationalTeamsConfig } from "@/lib/nationalTeams";
import { useRankings } from "@/lib/rankings";
import DiableRatings from "@/components/football/DiableRatings";
import NationalGroupStandings from "@/components/football/NationalGroupStandings";
import FifaOfficialPrograms from "@/components/football/FifaOfficialPrograms";
import U21Draw from "@/components/football/U21Draw";
import UefaYouthDraw from "@/components/football/UefaYouthDraw";
import FifaU17Fixtures from "@/components/football/FifaU17Fixtures";
import { RbfaSquadSummary, useRbfaSquad } from "@/components/football/RbfaSquad";
import { FifaTournamentSquad, useFifaTournamentSquad } from "@/components/football/FifaTournamentSquad";
import { groupByPosition, positionLabel } from "@/lib/positions";
import { matchStatusMeta } from "@/lib/matchStatus";
import { nationalityBadges } from "@/lib/nationalities";
import { categoryLabel, isBelgianNationalTeam, isSeniorMenTeam, pickNationalTabs, requestedNationalTab } from "@/lib/nationalCategories";
import AdminHint from "@/components/AdminHint";
import { readAll } from "@/lib/readAll";
import { belgianCalendarYear, nationalMatchRecord } from "@/lib/nationalMatchRecord";
import { nationalStageMatch } from "@/lib/nationalCompetitionOrder";

const EMPTY_SELECTION = { matches: [], clubs: {}, competitions: {}, squad: [], ratingSquad: [], preMatchSessions: [] };

const COUNTRY_CODES = {
  Belgium: "be", Belgique: "be", France: "fr", Netherlands: "nl", "Pays-Bas": "nl", Germany: "de", Allemagne: "de", England: "gb-eng", Angleterre: "gb-eng", Spain: "es", Espagne: "es", Italy: "it", Italie: "it", Portugal: "pt", Croatia: "hr", Croatie: "hr", Denmark: "dk", Danemark: "dk", Sweden: "se", Suède: "se", Norway: "no", Norvège: "no", Finland: "fi", Finlande: "fi", Switzerland: "ch", Suisse: "ch", Austria: "at", Autriche: "at", Poland: "pl", Pologne: "pl", Ukraine: "ua", Scotland: "gb-sct", Écosse: "gb-sct", Wales: "gb-wls", "Pays de Galles": "gb-wls", Ireland: "ie", Irlande: "ie", Greece: "gr", Grèce: "gr", Turkey: "tr", Turquie: "tr", Romania: "ro", Roumanie: "ro", Hungary: "hu", Hongrie: "hu", Serbia: "rs", Serbie: "rs", Albania: "al", Albanie: "al", Slovakia: "sk", Slovaquie: "sk", Slovenia: "si", Slovénie: "si", Czechia: "cz", Tchéquie: "cz", "Czech Republic": "cz", Luxembourg: "lu", Kazakhstan: "kz", Kosovo: "xk", Morocco: "ma", Maroc: "ma", Brazil: "br", Brésil: "br", Argentina: "ar", Argentine: "ar", Uruguay: "uy", Colombia: "co", Colombie: "co", Mexico: "mx", Mexique: "mx", USA: "us", "États-Unis": "us", Canada: "ca", Japan: "jp", Japon: "jp", Senegal: "sn", Sénégal: "sn", Nigeria: "ng", Algeria: "dz", Algérie: "dz", Egypt: "eg", Égypte: "eg", Australia: "au", Australie: "au", Iran: "ir", Korea: "kr", "Corée du Sud": "kr",
};
const normalizeNationName = (value) => String(value || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-zA-Z0-9 -]/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .toLowerCase();
const NORMALIZED_COUNTRY_CODES = Object.fromEntries(Object.entries(COUNTRY_CODES).map(([name, code]) => [normalizeNationName(name), code]));
const frenchTeamName = (value) => {
  const raw = String(value || "");
  const label = nationalityBadges(raw)[0]?.label || raw || "À confirmer";
  const youth = raw.match(/\bU(\d{2})\b/i)?.[0];
  return youth && !new RegExp(`\\b${youth}\\b`, "i").test(label) ? `${label} ${youth.toUpperCase()}` : label;
};

function countryCodeFor(name = "") {
  const clean = name.replace(/\s+(U\d+|W|Women)$/i, "").trim();
  return COUNTRY_CODES[clean] || NORMALIZED_COUNTRY_CODES[normalizeNationName(clean)] || null;
}

function CountryFlag({ nation, className = "h-4 w-6" }) {
  const code = countryCodeFor(nation);
  return code ? <img src={`https://flagcdn.com/${code}.svg`} alt="" className={`${className} rounded-[2px] object-cover shadow-sm`} /> : <span className={`flex items-center justify-center rounded bg-white/[0.05] text-muted ${className}`}><Globe2 className="h-3 w-3" /></span>;
}

function dateLabel(value, full = false) {
  if (!value) return "Date à confirmer";
  return new Date(value).toLocaleString("fr-BE", full
    ? { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function TeamVisual({ club, large = false }) {
  const label = frenchTeamName(club?.name);
  return <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
    <div className={`relative flex items-center justify-center rounded-2xl border border-white/10 bg-black/20 ${large ? "h-24 w-24 sm:h-28 sm:w-28" : "h-14 w-14"}`}>
      <CountryFlag nation={club?.name} className={`absolute opacity-25 ${large ? "h-14 w-20" : "h-8 w-11"}`} />
      {club?.logo_url && <img src={club.logo_url} alt="" className={`relative object-contain drop-shadow-xl ${large ? "h-16 w-16 sm:h-20 sm:w-20" : "h-9 w-9"}`} />}
    </div>
    <strong className={`${large ? "text-lg sm:text-2xl" : "text-xs"} max-w-full truncate`}>{label}</strong>
    {large && club?.fifa_ranking != null && <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">FIFA #{club.fifa_ranking}</span>}
  </div>;
}

function FeaturedMatch({ match, clubs, competitions }) {
  if (!match) return <div className="rounded-3xl border border-dashed border-white/15 bg-black/10 p-8 text-center text-sm text-slate-300">Le prochain rendez-vous sera annoncé dès la publication du calendrier.</div>;
  const home = clubs[match.home_club_id] || {};
  const away = clubs[match.away_club_id] || {};
  const status = matchStatusMeta(match);
  const venue = match.ext?.venue_name || match.ext?.venue_city;
  return <Link prefetch={false} href={`/matchs/${match.id}`} className="group block overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-black/35 via-slate-950/65 to-red-950/30 p-5 shadow-2xl transition hover:border-red-400/40 sm:p-8">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[.16em] text-slate-300"><span>{competitions[match.competition_id]?.name || "Match international"}</span><span className={status.live ? "text-red-300" : "text-amber-300"}>{status.live ? `● ${status.label}` : dateLabel(match.kickoff, true)}</span></div>
    <div className="flex items-center justify-center gap-3 sm:gap-8"><TeamVisual club={home} large /><div className="shrink-0 text-center"><div className="text-[10px] font-black uppercase tracking-[.2em] text-slate-400">{status.key === "scheduled" ? "Coup d’envoi" : status.label}</div><div className="mt-2 rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-2xl font-black tabular-nums sm:text-4xl">{status.key === "scheduled" ? new Date(match.kickoff).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" }) : `${match.home_score ?? "-"} : ${match.away_score ?? "-"}`}</div></div><TeamVisual club={away} large /></div>
    <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-300">{venue && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{venue}</span>}<span className="inline-flex items-center gap-1 font-bold text-white">Ouvrir le Match Center <ChevronRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" /></span></div>
  </Link>;
}

function SmallMatch({ match, clubs, competitions, className = "", compact = false }) {
  const home = clubs[match.home_club_id] || {}, away = clubs[match.away_club_id] || {};
  const status = matchStatusMeta(match);
  if (compact) return <Link prefetch={false} href={`/matchs/${match.id}`} className={`block min-w-0 overflow-hidden rounded-xl border border-white/10 bg-black/10 p-3 transition hover:border-red-400/35 ${className}`}>
    <div className="flex min-w-0 items-center justify-between gap-2 text-[9px] uppercase tracking-wider text-muted"><span className="min-w-0 truncate">{competitions[match.competition_id]?.name || "International"}</span><time className="shrink-0">{dateLabel(match.kickoff)}</time></div>
    <div className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
      <span className="flex min-w-0 items-center gap-2">{home.logo_url && <img src={home.logo_url} className="h-6 w-6 shrink-0 object-contain" alt="" />}<b className="truncate text-xs">{frenchTeamName(home.short_name || home.name)}</b></span>
      <span className="rounded-lg border border-line/10 bg-surface2 px-2 py-1 text-[11px] font-black tabular-nums">{status.key === "scheduled" ? new Date(match.kickoff).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" }) : `${match.home_score ?? "-"}:${match.away_score ?? "-"}`}</span>
      <span className="flex min-w-0 items-center justify-end gap-2"><b className="truncate text-right text-xs">{frenchTeamName(away.short_name || away.name)}</b>{away.logo_url && <img src={away.logo_url} className="h-6 w-6 shrink-0 object-contain" alt="" />}</span>
    </div>
  </Link>;
  return <Link prefetch={false} href={`/matchs/${match.id}`} className={`min-w-[270px] rounded-2xl border border-white/10 bg-surface/75 p-4 transition hover:-translate-y-0.5 hover:border-red-400/35 sm:min-w-0 ${className}`}>
    <div className="flex items-center justify-between gap-2 text-[10px] text-muted"><span className="truncate">{competitions[match.competition_id]?.name || "International"}</span><time className="shrink-0">{dateLabel(match.kickoff)}</time></div>
    <div className="mt-4 flex items-center gap-2"><TeamVisual club={home} /><div className="shrink-0 rounded-xl border border-line/10 bg-surface2 px-3 py-2 text-center text-sm font-black tabular-nums">{status.key === "scheduled" ? "VS" : `${match.home_score ?? "-"} : ${match.away_score ?? "-"}`}</div><TeamVisual club={away} /></div>
  </Link>;
}

function PanelHeader({ icon: Icon, title, subtitle, accent = "#facc15", action, onAction, actionHref }) {
  return <div className="mb-4 flex items-start justify-between gap-3">
    <div className="flex min-w-0 items-start gap-2.5"><Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: accent }} /><div className="min-w-0"><h2 className="text-xs font-black uppercase tracking-[.12em] text-white sm:text-sm">{title}</h2>{subtitle && <p className="mt-1 text-xs leading-5 text-muted">{subtitle}</p>}</div></div>
    {action && (actionHref ? <Link prefetch={false} href={actionHref} className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted transition hover:text-white">{action}<ChevronRight className="h-3.5 w-3.5" /></Link> : <button type="button" onClick={onAction} className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted transition hover:text-white">{action}<ChevronRight className="h-3.5 w-3.5" /></button>)}
  </div>;
}

function ModuleCard({ children, className = "" }) {
  return <section className={`rounded-2xl border border-line/10 bg-surface/60 p-4 sm:p-5 ${className}`}>{children}</section>;
}

function SquadPreview({ rows, accent, className = "" }) {
  return <div className={`grid gap-3 sm:grid-cols-2 ${className}`}>{groupByPosition(rows, (row) => row.position || row.player?.position).map((group) => <section key={group.key} className="overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/50">
    <header className="flex items-center justify-between border-b border-line/10 bg-white/[0.025] px-3 py-2.5"><span className="flex items-center gap-2"><span className="h-4 w-1 rounded-full" style={{ backgroundColor: accent }} /><b className="text-[10px] uppercase tracking-wider text-slate-300">{group.label}</b></span><span className="text-[10px] font-bold text-muted">{group.rows.length}</span></header>
    <div className="divide-y divide-line/10">{group.rows.slice(0, 3).map((row) => <Link prefetch={false} key={row.id} href={`/players/${row.player.id}`} className="group flex min-w-0 items-center gap-2.5 px-3 py-2.5 transition hover:bg-white/[0.025]">
      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-white/10 bg-surface2">{row.player.photo_url ? <img src={row.player.photo_url} alt="" className="h-full w-full object-cover object-top" /> : <Users className="m-2.5 h-5 w-5 text-muted" />}</div>
      <span className="min-w-0 flex-1"><b className="block truncate text-xs group-hover:text-amber-300">{row.player.name}</b><span className="block truncate text-[10px] text-muted">{row.club?.name || positionLabel(row.position || row.player.position) || "Joueur"}</span></span><ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-amber-300" />
    </Link>)}</div>
  </section>)}</div>;
}

function SquadNamesPreview({ rows, accent }) {
  return <div className="space-y-3">{groupByPosition(rows, (row) => row.position || row.player?.position).map((group) => <div key={group.key} className="rounded-xl border border-line/10 bg-bg/35 px-3 py-2.5">
    <div className="mb-1.5 flex items-center gap-2"><span className="h-3.5 w-1 rounded-full" style={{ backgroundColor: accent }} /><h3 className="text-[10px] font-black uppercase tracking-wider text-muted">{group.label} · {group.rows.length}</h3></div>
    <p className="text-sm font-semibold leading-6 text-slate-200">{group.rows.map((row) => row.player.name).join(" · ")}</p>
  </div>)}</div>;
}

function NationalTeamsPageContent() {
  const requestedTeamId = useSearchParams().get("equipe") || "";
  const config = useNationalTeamsConfig();
  const rankings = useRankings();
  const [teams, setTeams] = useState([]);
  const [selectedGender, setSelectedGender] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [selection, setSelection] = useState(null);
  const [annualRecord, setAnnualRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const selectionReady = Boolean(selectedId && selection?.teamId === selectedId);
  const { matches, clubs, competitions, squad, ratingSquad, preMatchSessions } = selectionReady ? selection : EMPTY_SELECTION;

  useEffect(() => {
    let active = true;
    // Une équipe A peut être importée avant que son drapeau « suivie » soit
    // renseigné. Certains anciens imports avaient aussi un libellé Belgique
    // sans team_type=national : on les remonte afin de ne jamais perdre le
    // lien vers leurs matchs et convocations historiques.
    (async () => {
      const fields = "id,name,short_name,logo_url,national_category,national_gender,fifa_ranking,national_followed,ext,source,external_id";
      const [nationalResult, legacyResult] = await Promise.all([
        readAll(() => supabase.from("clubs").select(fields).eq("team_type", "national")),
        supabase.from("clubs").select(fields).or("name.ilike.Belgium%,name.ilike.Belgique%,name.ilike.%Diables%,name.ilike.%Flames%"),
      ]);
      const error = nationalResult.error || legacyResult.error;
      if (error) { if (active) { setSchemaMissing(true); setLoading(false); } return; }
      const byId = new Map([...(nationalResult.data || []), ...(legacyResult.data || [])].map((team) => [team.id, team]));
      const candidates = [...byId.values()].filter((team) => team.national_followed || isBelgianNationalTeam(team));
      const ids = candidates.map((team) => team.id);
      const [matchResult, callupResult] = ids.length ? await Promise.all([
        supabase.from("matches").select("home_club_id,away_club_id").or(`home_club_id.in.(${ids.join(",")}),away_club_id.in.(${ids.join(",")})`).limit(1000),
        supabase.from("national_team_callups").select("national_team_id").in("national_team_id", ids).limit(1000),
      ]) : [{ data: [] }, { data: [] }];
      const activity = new Map(ids.map((id) => [id, 0]));
      for (const match of matchResult.data || []) { if (activity.has(match.home_club_id)) activity.set(match.home_club_id, activity.get(match.home_club_id) + 1); if (activity.has(match.away_club_id)) activity.set(match.away_club_id, activity.get(match.away_club_id) + 1); }
      for (const callup of callupResult.data || []) if (activity.has(callup.national_team_id)) activity.set(callup.national_team_id, activity.get(callup.national_team_id) + 1);
      // Genre et âge distincts ; féminines de jeunes masquées (lib/nationalCategories.js).
      const sorted = pickNationalTabs(candidates, activity);
      const requested = requestedNationalTab(sorted, candidates, requestedTeamId);
      if (!active) return;
      setTeams(sorted);
      setSelectedGender(requested?.national_gender || sorted[0]?.national_gender || "men");
      setSelectedId(requested?.id || sorted[0]?.id || "");
      if (!sorted.length) setLoading(false);
    })();
    return () => { active = false; };
  }, [requestedTeamId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    (async () => {
      const cutoff = new Date().toISOString();
      const teamFilter = `home_club_id.eq.${selectedId},away_club_id.eq.${selectedId}`;
      const [pastMatches, futureMatches, callupsResult] = await Promise.all([
        supabase.from("matches").select("*").or(teamFilter).lt("kickoff", cutoff).order("kickoff", { ascending: false }).limit(120),
        supabase.from("matches").select("*").or(teamFilter).gte("kickoff", cutoff).order("kickoff", { ascending: true }).limit(30),
        supabase.from("national_team_callups").select("*").eq("national_team_id", selectedId).eq("active", true).order("updated_at", { ascending: false }),
      ]);
      if (pastMatches.error || futureMatches.error || callupsResult.error) throw pastMatches.error || futureMatches.error || callupsResult.error;
      const matchRows = [...(pastMatches.data || []), ...(futureMatches.data || [])];
      const callups = callupsResult.data || [];
      const clubIds = [...new Set(matchRows.flatMap((match) => [match.home_club_id, match.away_club_id]).filter(Boolean))];
      const competitionIds = [...new Set(matchRows.map((match) => match.competition_id).filter(Boolean))];
      const playerIds = [...new Set(callups.map((callup) => callup.player_id).filter(Boolean))];
      const [clubsResult, competitionsResult, playersResult] = await Promise.all([
        clubIds.length ? supabase.from("clubs").select("id,name,short_name,logo_url").in("id", clubIds) : Promise.resolve({ data: [] }),
        competitionIds.length ? supabase.from("competitions").select("id,name,logo_url").in("id", competitionIds) : Promise.resolve({ data: [] }),
        playerIds.length ? supabase.from("players").select("id,name,photo_url,position,club_id").in("id", playerIds) : Promise.resolve({ data: [] }),
      ]);
      const players = Object.fromEntries((playersResult.data || []).map((player) => [player.id, player]));
      const currentClubIds = [...new Set((playersResult.data || []).map((player) => player.club_id).filter(Boolean))];
      const currentClubsResult = currentClubIds.length ? await supabase.from("clubs").select("id,name,logo_url").in("id", currentClubIds) : { data: [] };
      const currentClubs = Object.fromEntries((currentClubsResult.data || []).map((club) => [club.id, club]));
      const uniqueCallups = [...new Map(callups.map((callup) => [callup.player_id, callup])).values()];
      const clubMap = Object.fromEntries((clubsResult.data || []).map((club) => [club.id, club]));
      if (clubIds.length) {
        // Requête séparée et tolérante : si la migration 0029 n'est pas encore appliquée,
        // l'erreur « colonne inconnue » est ignorée et la page fonctionne sans le ranking.
        const { data: rankRows, error: rankError } = await supabase.from("clubs").select("id,fifa_ranking").in("id", clubIds);
        if (!rankError) for (const row of rankRows || []) { if (clubMap[row.id]) clubMap[row.id].fifa_ranking = row.fifa_ranking; }
      }
      let preMatchSessions = [];
      const matchIds = matchRows.map((match) => match.id);
      if (matchIds.length) {
        // Tolérant tant que la migration votw/0004 n'est pas appliquée : la page
        // Diables reste entièrement fonctionnelle et le CTA est simplement absent.
        const { data: sessionRows, error: sessionError } = await supabase.from("votw_sessions")
          .select("id,match_id,status,opens_at,closes_at")
          .eq("kind", "pre_match").in("match_id", matchIds);
        if (!sessionError) preMatchSessions = sessionRows || [];
      }
      const competitions = Object.fromEntries((competitionsResult.data || []).map((competition) => [competition.id, competition]));
      const squad = uniqueCallups.map((callup) => ({ ...callup, player: players[callup.player_id], club: currentClubs[players[callup.player_id]?.club_id] })).filter((row) => row.player);
      let ratingSquad = [];
      const latestFinished = [...matchRows].filter((match) => match.status === "finished").sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff))[0];
      if (latestFinished) {
        const { data: historicalCallups, error: historicalError } = await supabase.from("national_match_callups").select("*").eq("match_id", latestFinished.id).eq("national_team_id", selectedId);
        if (!historicalError && historicalCallups?.length) {
          const historicalIds = [...new Set(historicalCallups.map((row) => row.player_id).filter(Boolean))];
          const { data: historicalPlayers } = await supabase.from("players").select("id,name,photo_url,position,club_id").in("id", historicalIds);
          const historicalPlayerMap = Object.fromEntries((historicalPlayers || []).map((player) => [player.id, player]));
          const historicalClubIds = [...new Set((historicalPlayers || []).map((player) => player.club_id).filter(Boolean))];
          const { data: historicalClubs } = historicalClubIds.length ? await supabase.from("clubs").select("id,name,logo_url").in("id", historicalClubIds) : { data: [] };
          const historicalClubMap = Object.fromEntries((historicalClubs || []).map((club) => [club.id, club]));
          ratingSquad = historicalCallups.filter((callup) => ["started", "played"].includes(callup.status)).map((callup) => ({ ...callup, player: historicalPlayerMap[callup.player_id], club: historicalClubMap[historicalPlayerMap[callup.player_id]?.club_id] })).filter((row) => row.player);
        }
      }
      if (active) {
        setSelection({ teamId: selectedId, matches: matchRows, clubs: clubMap, competitions, squad, ratingSquad, preMatchSessions });
        setLoading(false);
      }
    })().catch(() => {
      if (active) {
        setSelection({ teamId: selectedId, ...EMPTY_SELECTION, error: true });
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [selectedId]);

  const { year, from: yearFrom, to: yearTo } = belgianCalendarYear();
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setAnnualRecord(null);
    (async () => {
      const { data, error } = await readAll(() => supabase.from("matches")
        .select("id,status,home_club_id,away_club_id,home_score,away_score")
        .or(`home_club_id.eq.${selectedId},away_club_id.eq.${selectedId}`)
        .eq("status", "finished").gte("kickoff", yearFrom).lt("kickoff", yearTo));
      if (active) setAnnualRecord({ teamId: selectedId, year, ...(error ? { error: true } : nationalMatchRecord(data || [], selectedId)) });
    })().catch(() => { if (active) setAnnualRecord({ teamId: selectedId, year, error: true }); });
    return () => { active = false; };
  }, [selectedId, year, yearFrom, yearTo]);

  const selectedTeam = teams.find((team) => team.id === selectedId);
  const { loaded: rbfaLoaded, snapshot: rbfaSquad } = useRbfaSquad(selectedTeam);
  const { loaded: fifaSquadLoaded, snapshot: fifaSquad } = useFifaTournamentSquad({ teamId: selectedId, current: true });
  const genders = [...new Set(teams.map((team) => team.national_gender || "men"))];
  const teamsForGender = teams.filter((team) => (team.national_gender || "men") === (selectedGender || "men"));
  const now = Date.now();
  const upcoming = matches.filter((match) => match.status === "live" || (match.status === "scheduled" && new Date(match.kickoff).getTime() >= now));
  const results = matches.filter((match) => match.status === "finished").sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff));
  const featured = upcoming.find((match) => match.status === "live") || results[0] || upcoming[0] || null;
  const stageMatch = nationalStageMatch(featured, upcoming);
  const preMatchMatch = upcoming[0];
  const preMatchSession = preMatchMatch
    ? preMatchSessions.find((item) => item.match_id === preMatchMatch.id && item.status === "open" && (!item.opens_at || new Date(item.opens_at).getTime() <= now) && (!item.closes_at || new Date(item.closes_at).getTime() > now))
    : null;
  // Classement FIFA de la Belgique : seulement pour l'équipe A masculine.
  const showFifa = isSeniorMenTeam(selectedTeam);
  const fifaRank = rankings.fifa.find((row) => row.isBelgium)?.rank || selectedTeam?.fifa_ranking || "—";
  const featuredClubs = showFifa && rankings.fifaSource && clubs[selectedId] ? { ...clubs, [selectedId]: { ...clubs[selectedId], fifa_ranking: fifaRank } } : clubs;
  const annual = annualRecord?.teamId === selectedId && annualRecord?.year === year ? annualRecord : null;
  const statTiles = [[annual?.matches ?? "—", config.labels.stats_matches, "text-white"], [annual?.scoredMatches ? annual.wins : "—", config.labels.stats_wins, "text-emerald-400"], [annual?.scoredMatches ? annual.goals : "—", config.labels.stats_goals, "text-white"], ...(showFifa ? [[fifaRank, config.labels.stats_fifa, "text-amber-300"]] : [])];
  const sectionConfig = Object.fromEntries(config.sections.map((section) => [section.key, section]));
  const displayedResults = results.slice(0, 6);
  const otherUpcoming = upcoming.filter((match) => match.id !== featured?.id).slice(0, 2);

  if (schemaMissing) return <div className="mx-auto max-w-3xl rounded-3xl border border-amber-400/20 bg-amber-400/5 p-8 text-center"><Shield className="mx-auto h-10 w-10 text-amber-300" /><h1 className="mt-3 text-2xl font-black">Les sélections arrivent bientôt</h1><p className="mt-2 text-sm leading-6 text-muted">Calendrier, résultats et joueurs des sélections belges seront affichés ici.<AdminHint>appliquer la migration SQL 0027, puis lancer « Synchroniser une sélection » dans l’administration.</AdminHint></p></div>;

  const heroStyle = { backgroundColor: config.hero.background_color, borderColor: config.hero.border_color };
  return <div className="space-y-8">
    <section className="relative overflow-hidden rounded-3xl border px-5 py-8 sm:px-8 sm:py-11" style={heroStyle}>
      {config.hero.image_url && <img src={config.hero.image_url} alt="" className="absolute inset-0 h-full w-full object-cover object-[72%_center] sm:object-center" />}
      <div className="absolute inset-0 bg-gradient-to-r from-black via-black/75 to-black/20" style={{ opacity: config.hero.overlay }} />
      <div className="relative z-10 max-w-2xl"><div className="text-[11px] font-black uppercase tracking-[.25em]" style={{ color: config.hero.secondary_color }}>{config.hero.kicker}</div><h1 className="mt-3 text-4xl font-black uppercase leading-none sm:text-6xl">{!selectedTeam || isSeniorMenTeam(selectedTeam) ? config.hero.title : categoryLabel(selectedTeam)}</h1><p className="mt-4 max-w-xl text-sm leading-6 text-slate-300 sm:text-base">{config.hero.intro}</p>
        {genders.length > 1 && <div className="mt-5 inline-flex rounded-xl border border-white/15 bg-black/25 p-1">{genders.map((gender) => <button key={gender} onClick={() => { setSelectedGender(gender); const first = teams.find((team) => (team.national_gender || "men") === gender); if (first) setSelectedId(first.id); }} className={`rounded-lg px-4 py-1.5 text-sm font-bold transition ${(selectedGender || "men") === gender ? "bg-white text-black" : "text-slate-300 hover:text-white"}`}>{gender === "women" ? "Femmes" : "Hommes"}</button>)}</div>}
        <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">{teamsForGender.map((team) => <button key={team.id} onClick={() => setSelectedId(team.id)} className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition ${selectedId === team.id ? "border-red-400/60 bg-red-500/20 text-white" : "border-white/15 bg-black/20 text-slate-300 hover:border-white/35"}`}>{team.logo_url && <img src={team.logo_url} className="h-5 w-5 object-contain" alt="" />}{categoryLabel(team)}</button>)}</div>
      </div>
    </section>

    {loading || (selectedId && !selectionReady) ? <div role="status" aria-label="Chargement de la sélection" className="h-72 animate-pulse rounded-3xl bg-surface" /> : selectionReady && selection.error ? <p role="status" className="rounded-3xl bg-surface p-8 text-muted">Les données de cette sélection sont momentanément indisponibles.</p> : teams.length === 0 ? <div className="rounded-3xl border border-dashed border-line/20 p-10 text-center"><div className="text-5xl">🇧🇪</div><h2 className="mt-4 text-xl font-black">Les sélections sont prêtes à être reliées</h2><p className="mt-2 text-sm text-muted">Lance la synchronisation ciblée depuis l’administration avec l’identifiant API-Football de la Belgique.</p></div> : <div className="grid items-start gap-4 lg:grid-cols-12">
      <div className="order-1 min-w-0 space-y-4 lg:col-span-8">
        <ModuleCard>
          <PanelHeader icon={CalendarDays} title={featured?.status === "live" ? "Match en direct" : featured?.status === "finished" ? "Dernier résultat" : "Prochain match"} />
          <FeaturedMatch match={featured} clubs={featuredClubs} competitions={competitions} />
        </ModuleCard>
        <U21Draw team={selectedTeam} />
        <UefaYouthDraw team={selectedTeam} />
        <FifaOfficialPrograms team={selectedTeam} />
        <FifaU17Fixtures enabled={selectedId === "1880918a-1176-4471-8056-b4b67f3a12e1"} matches={matches} clubs={clubs} belgiumOnly />
        <NationalGroupStandings teamId={selectedId} matches={matches} competitions={competitions} featuredMatch={featured} stageMatch={stageMatch} />
        <div className={`grid gap-2 ${statTiles.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
          {statTiles.map(([value, label, color]) => <div key={label} className="rounded-2xl border border-line/10 bg-surface/60 px-2 py-4 text-center sm:py-5"><b className={`block text-xl sm:text-2xl ${color}`}>{value}</b><span className="mt-1 block text-[8px] font-bold uppercase tracking-wider text-muted sm:text-[9px]">{label}</span></div>)}
        </div>
        <p className="text-xs text-muted">{annual?.error ? `Bilan ${year} indisponible.` : `Bilan ${year} : matchs terminés disponibles pour cette sélection.`}{annual && !annual.error && annual.scoredMatches < annual.matches ? ` Victoires et buts calculés sur ${annual.scoredMatches} match(s) dont le score est disponible.` : ""}{showFifa ? " Le classement FIFA est indépendant de ce bilan." : ""}</p>
      {preMatchSession && <Link prefetch={false} href={`/onze?match=${preMatchMatch.id}`} className="group flex flex-col gap-4 overflow-hidden rounded-2xl border border-red-400/25 bg-gradient-to-r from-red-950/60 via-surface to-amber-950/25 p-5 transition hover:border-red-400/55 sm:flex-row sm:items-center">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-300/25 bg-amber-300/10"><Star className="h-5 w-5 text-amber-300" /></div>
        <div className="min-w-0 flex-1"><div className="text-[10px] font-black uppercase tracking-[.18em] text-amber-300">Avant-match communautaire</div><h2 className="mt-1 text-lg font-black text-white">Compose ton 11 des Diables</h2><p className="mt-1 text-xs leading-5 text-muted">Choisis ta tactique et tes titulaires, puis partage ta composition avant le coup d’envoi.</p></div>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-black text-white">Faire mon 11 <ChevronRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
      </Link>}

      {sectionConfig.results?.enabled && <ModuleCard>
        <PanelHeader icon={Trophy} title={sectionConfig.results.label} subtitle={sectionConfig.results.subtitle} accent={sectionConfig.results.accent} action={results.length > 4 ? config.labels.show_all_results : null} actionHref={`/diables-rouges/matchs?equipe=${selectedId}`} />
        {results.length ? <div className="grid gap-3 sm:grid-cols-2">{displayedResults.map((match, index) => <SmallMatch key={match.id} match={match} clubs={clubs} competitions={competitions} className={index >= 4 ? "hidden sm:block" : "block"} />)}</div> : <p className="text-sm text-muted">Aucun résultat pour le moment.</p>}
      </ModuleCard>}

      {sectionConfig.squad?.enabled && <ModuleCard>
        <PanelHeader icon={Users} title={sectionConfig.squad.label} subtitle={fifaSquad ? "La sélection belge pour la Coupe du monde U17." : rbfaSquad ? "La liste de joueurs publiée par la RBFA." : sectionConfig.squad.subtitle} accent={sectionConfig.squad.accent} action={(fifaSquad?.players.length || rbfaSquad?.players.length || squad.length) > 4 ? `${config.labels.show_all_players} (${fifaSquad?.players.length || rbfaSquad?.players.length || squad.length})` : null} actionHref={`/diables-rouges/selection?equipe=${selectedId}`} />
        {!rbfaLoaded || !fifaSquadLoaded ? <p className="text-sm text-muted">Chargement de la sélection…</p> : fifaSquad ? <FifaTournamentSquad snapshot={fifaSquad} compact /> : rbfaSquad ? <RbfaSquadSummary snapshot={rbfaSquad} accent={sectionConfig.squad.accent} /> : squad.length ? <>
          <div className="sm:hidden"><SquadNamesPreview rows={squad} accent={sectionConfig.squad.accent} /></div>
          <SquadPreview rows={squad} accent={sectionConfig.squad.accent} className="hidden sm:grid" />
        </> : <p className="text-sm text-muted">La liste des joueurs n’est pas encore disponible.</p>}
      </ModuleCard>}
      </div>

      <aside className="order-5 min-w-0 space-y-4 lg:order-2 lg:col-span-4">
        {sectionConfig.schedule?.enabled && otherUpcoming.length > 0 && <ModuleCard>
          <PanelHeader icon={CalendarDays} title={sectionConfig.schedule.label} subtitle={sectionConfig.schedule.subtitle} accent={sectionConfig.schedule.accent} />
          <div className="space-y-3">{otherUpcoming.map((match) => <SmallMatch key={match.id} match={match} clubs={clubs} competitions={competitions} compact />)}</div>
        </ModuleCard>}
        {showFifa && rankings.fifa.length > 0 && <ModuleCard>
          <PanelHeader icon={Trophy} title={config.labels.fifa} />
          {rankings.fifaCheckedAt && <p className="mb-2 text-xs text-muted">Source : {rankings.fifaSource} · publication du {new Date(rankings.fifaPublishedAt).toLocaleDateString("fr-BE")} · vérifié le {new Date(rankings.fifaCheckedAt).toLocaleDateString("fr-BE")}</p>}
          <div className="divide-y divide-line/10 overflow-hidden rounded-xl border border-line/10 bg-black/10">{rankings.fifa.map((row, index) => <div key={index} className={`flex items-center justify-between px-3 py-1.5 text-sm lg:py-2.5 ${row.isBelgium ? "bg-gradient-to-r from-red-500/20 to-amber-300/[0.06] font-black text-white" : "text-slate-300"}`}><span className="flex min-w-0 items-center gap-2.5"><span className={`inline-block w-5 shrink-0 text-center text-xs font-black tabular-nums ${Number(row.rank) <= 3 ? "text-amber-300" : "text-slate-500"}`}>{row.rank}</span><CountryFlag nation={row.nation} /><span className="truncate">{row.nation}</span></span><span className={`ml-2 w-[78px] shrink-0 text-right text-[11px] tabular-nums ${row.isBelgium ? "text-amber-200" : "text-muted"}`}>{row.points !== "" ? <>{row.points} <span className="text-[9px]">pts</span></> : "—"}</span></div>)}</div>
        </ModuleCard>}
        {showFifa && results[0] && <DiableRatings match={results[0]} squad={ratingSquad} title={config.labels.ratings} showAllLabel={config.labels.show_all_players} showLessLabel={config.labels.show_less_players} compact />}

      </aside>
    </div>}
  </div>;
}

export default function NationalTeamsPage() {
  return <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-surface" />}><NationalTeamsPageContent /></Suspense>;
}
