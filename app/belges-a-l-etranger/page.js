"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronRight, Clock3, Flag, Flame, Globe2, MapPin, Search, Sparkles, Trophy, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { UNKNOWN_CLUB, UNKNOWN_COMPETITION, UNKNOWN_COUNTRY, useBelgiansAbroadConfig } from "@/lib/belgiansAbroad";
import { rankBelgians } from "@/lib/belgiansRankings";
import { formatProviderCountry, searchText } from "@/lib/abroadExperience";
import { ABROAD_FORM_DAYS, buildAbroadForm, loadAbroadFormData } from "@/lib/abroadForm";
import { clubMatchConcernsPlayer } from "@/lib/abroadMatchAssociation";
import { nationalityBadges, ratingTone } from "@/lib/nationalities";
import { belgianWatchStatus, hasBelgianNationality, nationalityList } from "@/lib/playerIdentity";
import { supabase } from "@/lib/supabaseClient";
import dynamic from "next/dynamic";
import AdminHint from "@/components/AdminHint";
import { positionLabel } from "@/lib/positions";
import { frenchNationName } from "@/lib/frenchNations";
import { birthPlaceLabel } from "@/lib/frenchPlaces";
import { matchesAbroadAge } from "@/lib/abroadAgeFilter";
const BelgiansWorldMap = dynamic(() => import("@/components/football/BelgiansWorldMap"), { ssr: false, loading: () => <div className="rounded-2xl border border-line/10 bg-surface/60 p-8 text-center text-sm text-muted">Chargement de la carte…</div> });

const FLAGS = { England: "🏴", France: "🇫🇷", Germany: "🇩🇪", Italy: "🇮🇹", Spain: "🇪🇸", Netherlands: "🇳🇱", Portugal: "🇵🇹", Scotland: "🏴", Turkey: "🇹🇷", Austria: "🇦🇹", Switzerland: "🇨🇭", Greece: "🇬🇷", USA: "🇺🇸", Belgium: "🇧🇪" };
const SECTION_ICONS = { today: CalendarDays, form: Flame, leagues: Globe2, recap: Clock3, players: Users, colors: Flag, rankings: Trophy };
const PAGE_SIZE = 24;
const SECTION_LINKS = { today: "/direct", form: "#all-players" };
const normal = (value) => String(value || "").trim().toLocaleLowerCase("fr");
const isBelgian = (value) => normal(value).startsWith("belg");
const year = (value) => Number((String(value || "").match(/\d{4}/) || [0])[0]);
const safeColor = (value, fallback = "#e30613") => /^#[0-9a-f]{6}$/i.test(value || "") ? value : fallback;
const safeOverlay = (value, fallback = 0.42) => Number.isFinite(Number(value)) ? Math.min(1, Math.max(0, Number(value))) : fallback;
const countryFlag = (country) => nationalityBadges(formatProviderCountry(country))[0]?.flag || FLAGS[country] || "🌍";
const countryName = (country) => frenchNationName(formatProviderCountry(country));

function PlayerPhoto({ player, className = "h-16 w-16" }) {
  const initials = player?.name?.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "BF";
  // Les photos API peuvent expirer ou être absentes. Le monogramme reste donc
  // toujours sous l'image : le bloc « Belge du moment » ne casse jamais.
  return <span className={`${className} relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/[0.06] text-lg font-black ring-1 ring-white/10`}>
    <span aria-hidden="true">{initials}</span>
    {player?.photo_url && <img src={player.photo_url} className="absolute inset-0 h-full w-full object-cover" alt="" onError={(event) => { event.currentTarget.remove(); }} />}
  </span>;
}

function RankingBoard({ board }) {
  return <div className="rounded-2xl border border-line/10 bg-surface/60 p-3">
    <h3 className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-muted">{board.title}</h3>
    {board.rows.length ? <ol className="space-y-1.5">{board.rows.map(({ item, value }, index) => <li key={item.player.id}><Link href={`/players/${item.player.id}`} className="flex items-center gap-2 rounded-xl px-1.5 py-1 transition hover:bg-white/[0.04]"><span className={`w-5 text-center text-xs font-black ${index === 0 ? "text-amber-300" : "text-muted"}`}>{index + 1}</span><PlayerPhoto player={item.player} className="h-8 w-8 text-[10px]" /><span className="min-w-0 flex-1"><b className="block truncate text-sm">{item.player.name}</b><span className="block truncate text-[11px] text-muted">{item.club?.name}</span></span><b className="shrink-0 text-sm tabular-nums">{board.format(value)}</b></Link></li>)}</ol> : <p className="text-xs text-muted">Pas encore de données cette saison.</p>}
  </div>;
}

// Carte « Sous d'autres couleurs » : sélection choisie, club, lieu de naissance.
function OtherColorsCard({ item }) {
  const nation = item.nationalTeam?.name || nationalityList(item.player.nationality).find((value) => !hasBelgianNationality(value)) || null;
  const birthPlace = birthPlaceLabel(item.player.birth || item.player.ext?.birth);
  return <Link href={`/players/${item.player.id}`} className="group flex items-center gap-3 rounded-2xl border border-cyan-300/20 bg-gradient-to-r from-cyan-300/[0.07] via-surface to-surface p-3 transition hover:border-cyan-300/50">
    <PlayerPhoto player={item.player} className="h-14 w-14" />
    <span className="min-w-0 flex-1">
      <b className="block truncate">{item.player.name}</b>
      <span className="block truncate text-xs text-muted">{item.club?.name || "Club non précisé"}</span>
      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">{nation && <span className="rounded-full bg-cyan-300/10 px-2 py-0.5 font-bold text-cyan-200">{countryFlag(nation)} A choisi {frenchNationName(nation)}</span>}{birthPlace && <span className="text-muted">Né à {birthPlace}</span>}</span>
    </span>
  </Link>;
}

function SectionHeader({ section, onAction }) {
  const Icon = SECTION_ICONS[section.key] || Sparkles;
  const accent = safeColor(section.accent);
  const href = SECTION_LINKS[section.key];
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div className="flex min-w-0 items-start gap-2.5"><Icon className="mt-0.5 h-5 w-5 shrink-0" style={{ color: accent }} /><div><h2 className="text-xl font-black sm:text-2xl">{section.label}</h2>{section.subtitle && <p className="mt-0.5 max-w-2xl text-xs leading-5 text-muted sm:text-sm">{section.subtitle}</p>}</div></div>
      {onAction && <button type="button" onClick={onAction} aria-controls="abroad-recent-list" className="shrink-0 rounded-lg border border-line/15 px-3 py-2 text-xs font-bold hover:border-accent/50">Voir plus de matchs</button>}
      {href && section.action && <Link href={href} className="hidden shrink-0 items-center gap-1 rounded-lg border border-line/15 px-3 py-2 text-xs font-bold transition hover:border-accent/50 sm:flex">{section.action}<ArrowRight className="h-3.5 w-3.5" /></Link>}
    </div>
  );
}

function EmptyBlock({ children }) {
  return <div className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-6 text-center text-sm leading-6 text-muted">{children}</div>;
}

function RatingPills({ ratings = [] }) {
  return <div className="flex justify-center gap-1" aria-label="Dernières notes">{ratings.length ? ratings.slice(0, 5).map((rating, index) => <span key={`${rating}-${index}`} title={rating.toFixed(1)} className={`h-2.5 w-2.5 rounded-full ${rating >= 7 ? "bg-emerald-400" : rating >= 6 ? "bg-amber-300" : "bg-red-400"}`} />) : <span className="text-[10px] text-muted">Pas encore de note récente</span>}</div>;
}

function FeaturedPlayer({ item }) {
  if (!item) return null;
  return <Link href={`/players/${item.player.id}`} className="group flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-amber-300/25 bg-gradient-to-r from-amber-300/[0.12] via-surface to-surface p-3.5 transition hover:border-amber-300/60 sm:gap-4 sm:p-4"><PlayerPhoto player={item.player} className="h-16 w-16 rounded-2xl sm:h-20 sm:w-20" /><div className="min-w-[10rem] flex-1"><div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[.15em] text-amber-200"><Trophy className="h-3.5 w-3.5" /> Belge du moment</div><div className="text-[10px] text-muted">Dernier match le {new Date(item.lastPlayedAt).toLocaleDateString("fr-BE", { day: "numeric", month: "short", timeZone: "Europe/Brussels" })}</div><h2 className="mt-0.5 truncate text-xl font-black sm:text-2xl">{item.player.name}</h2><div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-slate-300">{item.club?.logo_url && <img src={item.club.logo_url} className="h-4 w-4 object-contain" alt="" />}<span className="truncate">{item.club?.name || UNKNOWN_CLUB}</span><span className="text-slate-500">·</span><span className="truncate">{countryFlag(item.country)} {item.competition}</span></div></div><div className="grid w-full min-w-0 grid-cols-4 gap-x-2 gap-y-1 border-t border-white/10 pt-3 text-center text-[10px] text-muted"><span><b className="block text-base text-content">{item.recentCount}</b>matchs</span><span><b className="block text-base text-content">{item.goals}</b>buts</span><span><b className="block text-base text-content">{item.assists}</b>passes</span><span className={item.rating ? ratingTone(item.rating) : ""}><b className="block text-base">{item.rating?.toFixed(1) || "—"}</b>note</span></div></Link>;
}

export default function BelgiansAbroadPage() {
  const config = useBelgiansAbroadConfig();
  const [data, setData] = useState({ players: [], clubs: {}, competitions: {}, stats: {}, memberships: {}, matches: [], performances: [], loading: true, error: "" });
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("all");
  const [competition, setCompetition] = useState("all");
  const [position, setPosition] = useState("all");
  const [profile, setProfile] = useState("all");
  const [age, setAge] = useState("all");
  const [minutes, setMinutes] = useState("all");
  const [showAllColors, setShowAllColors] = useState(false);
  const [showAllLeagues, setShowAllLeagues] = useState(false);
  const [recapCount, setRecapCount] = useState(8);
  const [mapSelection, setMapSelection] = useState(null);
  // Liste paginée : 236 Belges suivis = 56 000 px sur mobile (28/10/2026).
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [query, country, competition, position, profile, age, minutes]);

  useEffect(() => {
    let active = true;
    loadAbroadFormData(supabase, { includeUpcoming: true })
      .then((result) => { if (active) setData(result); })
      .catch((error) => { if (active) setData((current) => ({ ...current, loading: false, error: error.message || String(error) })); });
    return () => { active = false; };
  }, []);

  const view = useMemo(() => {
    const { enriched, performances, form } = buildAbroadForm(data);

    const now = new Date();
    // L'équipe nationale représentée n'est pas une convocation pour ce match.
    // Seuls les matchs de club sont proposés tant qu'aucune liste officielle
    // propre à la rencontre n'est disponible ici.
    const concernsPlayer = clubMatchConcernsPlayer;
    const watched = data.matches.filter((match) => match.kickoff && match.status !== "finished" && new Date(match.kickoff) >= now && enriched.some((item) => concernsPlayer(item, match))).sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff)).slice(0, 6).map((match) => ({ match, players: enriched.filter((item) => concernsPlayer(item, match)) }));



    const leagues = Object.values(enriched.reduce((groups, item) => {
      const known = item.competition && item.competition !== UNKNOWN_COMPETITION;
      const key = known ? item.competition : `?${item.country}`;
      if (!groups[key]) groups[key] = { key, name: known ? item.competition : item.country === UNKNOWN_COUNTRY ? "Pays à préciser" : countryName(item.country), filter: item.competition, country: item.country, logo: item.competitionData?.logo_url || item.player.league_stats?.league_logo || "", count: 0, unknownLeague: !known };
      groups[key].count += 1;
      return groups;
    }, {})).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "fr"));

    const featured = form.find((item) => item.player.id === config.hero.featured_player_id) || form[0];
    // « Sous d'autres couleurs » : tous les suivis concernés, en Belgique comme à l'étranger.
    const otherColors = data.players
      .map((player) => ({ player, club: data.clubs[player.club_id], nationalTeam: data.clubs[player.national_team_id], watch: belgianWatchStatus(player, data.clubs[player.national_team_id]) }))
      .filter((item) => item.watch === "other_colors")
      .sort((a, b) => a.player.name.localeCompare(b.player.name, "fr"));
    const rankings = rankBelgians(enriched);
    return { enriched, watched, performances, form, leagues, featured, otherColors, rankings, diables: enriched.filter((item) => item.watch === "belgium").length };
  }, [data, config.hero.featured_player_id]);

  const countries = [...new Set(view.enriched.map((item) => item.country))].sort((a, b) => a.localeCompare(b, "fr"));
  const competitionNames = [...new Set(view.enriched.map((item) => item.competition))].sort((a, b) => a.localeCompare(b, "fr"));
  const shown = view.enriched.filter((item) => {
    const matchesQuery = !query.trim() || searchText(item.player.name).includes(searchText(query)) || searchText(item.club?.name).includes(searchText(query));
    return matchesQuery && (country === "all" || item.country === country) && (competition === "all" || item.competition === competition) && (position === "all" || positionLabel(item.player.position) === position) && (profile === "all" || item.watch === profile) && matchesAbroadAge(item.player, age) && (minutes === "all" || (Number(item.totals.minutes) > 0 && Number(item.totals.minutes) >= Number(minutes)));
  }).sort((a, b) => (b.totals.goals + b.totals.assists) - (a.totals.goals + a.totals.assists) || a.player.name.localeCompare(b.player.name, "fr"));
  const clubCount = new Set(view.enriched.map((item) => item.club?.id).filter(Boolean)).size;
  const topCountries = Object.entries(view.enriched.reduce((counts, item) => {
    if (item.country && item.country !== UNKNOWN_COUNTRY) counts[item.country] = (counts[item.country] || 0) + 1;
    return counts;
  }, {})).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || countryName(a.name).localeCompare(countryName(b.name), "fr")).slice(0, 5);
  const openCountry = (name) => {
    setQuery(""); setCountry(name); setCompetition("all"); setPosition("all"); setProfile("all"); setAge("all"); setMinutes("all");
    setTimeout(() => document.getElementById("all-players")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };
  const heroStyle = config.hero.image_url ? { backgroundImage: `url(${config.hero.image_url})` } : undefined;
  const formSection = config.sections.find((section) => section.key === "form");
  const formItems = view.form.filter((item) => item.player.id !== view.featured?.player.id).slice(0, 4);
  const selectMapCountry = (selection) => {
    setMapSelection(selection);
    if (selection && window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("destinations-belges")?.scrollIntoView({ block: "start" });
    }
  };

  // Championnat non suivi : filtre par pays (tous les clubs de ce pays).
  const selectLeague = (name, unknownCountry = null) => {
    if (unknownCountry) { setCompetition("all"); setCountry(unknownCountry); } else { setCountry("all"); setCompetition(name); }
    setTimeout(() => document.getElementById("all-players")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const content = {
    colors: view.otherColors.length ? <><p className="mb-3 text-xs text-muted">Joueurs suivis en Belgique et à l’étranger.</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(showAllColors ? view.otherColors : view.otherColors.slice(0, 6)).map((item) => <OtherColorsCard key={item.player.id} item={item} />)}</div>{view.otherColors.length > 6 && <button type="button" onClick={() => setShowAllColors((value) => !value)} className="mt-3 rounded-xl border border-line/15 px-4 py-2 text-sm font-bold">{showAllColors ? "Réduire" : `Voir les ${view.otherColors.length} joueurs`}</button>}</> : <p className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-5 text-sm text-muted">Aucun joueur repéré pour l’instant.</p>,
    rankings: <div className="grid gap-3 md:grid-cols-3">{view.rankings.map((board) => <RankingBoard key={board.key} board={board} />)}</div>,
    today: view.watched.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{view.watched.map(({ match, players }) => { const home = data.clubs[match.home_club_id]; const away = data.clubs[match.away_club_id]; const international = home?.team_type === "national" || away?.team_type === "national"; const names = players.slice(0, 2).map((item) => item.player.name).join(" · "); const remaining = Math.max(0, players.length - 2); return <Link key={match.id} href={`/matchs/${match.id}`} className="group overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/60 p-4 transition hover:-translate-y-0.5 hover:border-amber-400/40"><div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider text-muted"><span>{new Date(match.kickoff).toLocaleDateString("fr-BE", { weekday: "short", day: "numeric", month: "short" })}</span><span className="rounded-full border border-line/10 bg-white/[0.03] px-2 py-0.5 text-[9px] font-bold text-slate-300">{international ? "Sélections" : "Club"}</span><b className="text-content">{new Date(match.kickoff).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" })}</b></div><div className="my-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center"><div>{home?.logo_url && <img src={home.logo_url} className="mx-auto h-10 w-10 object-contain" alt="" />}<div className="mt-2 truncate text-xs font-bold">{home?.name || "—"}</div></div><span className="text-xs text-muted">VS</span><div>{away?.logo_url && <img src={away.logo_url} className="mx-auto h-10 w-10 object-contain" alt="" />}<div className="mt-2 truncate text-xs font-bold">{away?.name || "—"}</div></div></div><div className="flex min-h-12 items-center gap-3 border-t border-line/10 pt-3"><div className="flex shrink-0 -space-x-2">{players.slice(0, 3).map((item) => <PlayerPhoto key={item.player.id} player={item.player} className="h-9 w-9 rounded-full ring-2 ring-surface" />)}{players.length > 3 && <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2 text-[10px] font-black ring-2 ring-surface">+{players.length - 3}</span>}</div><div className="min-w-0"><div className="truncate text-xs font-black text-amber-300">{names}{remaining ? ` + ${remaining}` : ""}</div><div className="mt-0.5 text-[10px] text-muted">{players.length} joueur{players.length > 1 ? "s" : ""} suivi{players.length > 1 ? "s" : ""} · présence à confirmer</div></div></div></Link>; })}</div> : <EmptyBlock>Aucun prochain match connu pour les joueurs suivis.</EmptyBlock>,

    form: data.performancesUnavailable ? <EmptyBlock>Les performances récentes sont momentanément indisponibles.</EmptyBlock> : formItems.length ? <><p className="mb-3 text-xs text-muted">Jusqu’à cinq matchs sur {ABROAD_FORM_DAYS} jours. Les plus récents pèsent davantage.{data.performancesLimited ? " Lecture limitée : migration des performances non installée." : ""}</p><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{formItems.map((item) => <Link key={item.player.id} href={`/players/${item.player.id}`} className="group overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/60 p-3 text-center transition hover:-translate-y-0.5 hover:border-orange-400/40"><PlayerPhoto player={item.player} className="mx-auto h-14 w-14" /><div className="mt-2 truncate text-sm font-black group-hover:text-orange-300">{item.player.name}</div><div className="truncate text-[10px] text-muted">{item.club?.name || UNKNOWN_CLUB}</div><div className="mt-3 flex justify-center gap-3 text-xs"><span><b className="block text-base">{item.goals}</b>buts</span><span><b className="block text-base">{item.assists}</b>passes</span>{item.rating && <span><b className={`block rounded-md px-1.5 py-0.5 ${ratingTone(item.rating)}`}>{item.rating.toFixed(1)}</b>note</span>}</div><div className="mt-2 text-[10px] text-muted">{item.recentCount} dernier{item.recentCount > 1 ? "s" : ""} match{item.recentCount > 1 ? "s" : ""} disponible{item.recentCount > 1 ? "s" : ""}</div><div className="mt-2"><RatingPills ratings={item.ratings} /></div></Link>)}</div></> : <EmptyBlock>Aucune performance récente disponible pour établir ce classement.</EmptyBlock>,

    leagues: view.leagues.length ? <><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{(showAllLeagues ? view.leagues : view.leagues.slice(0, 10)).map((league, index) => <button key={league.key} onClick={() => selectLeague(league.filter, league.unknownLeague ? league.country : null)} className="group rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/50 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-sky-400/40">{league.logo ? <img src={league.logo} className="h-8 w-8 object-contain" alt="" /> : <Globe2 className={`h-7 w-7 ${index % 2 ? "text-violet-400" : "text-sky-400"}`} />}<div className="mt-3 truncate text-sm font-black">{league.name}</div><div className="mt-1 truncate text-[11px] text-muted">{league.unknownLeague ? "Championnat non suivi par Belfoot" : <>{countryFlag(league.country)} {countryName(league.country)}</>}</div><div className="mt-2 text-lg font-black">{league.count}<span className="ml-1 text-[10px] font-normal text-muted">Belge{league.count > 1 ? "s" : ""} suivi{league.count > 1 ? "s" : ""}</span></div></button>)}</div>{view.leagues.length > 10 && <button type="button" onClick={() => setShowAllLeagues((value) => !value)} className="mt-3 rounded-xl border border-line/15 px-4 py-2 text-sm font-bold">{showAllLeagues ? "Réduire" : `Voir les ${view.leagues.length} compétitions`}</button>}</> : <EmptyBlock>Les championnats apparaîtront ici dès que le pays et la compétition des joueurs suivis seront renseignés.</EmptyBlock>,

    recap: data.performancesUnavailable ? <EmptyBlock>Les performances récentes sont momentanément indisponibles.</EmptyBlock> : view.performances.length ? <div id="abroad-recent-list" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{view.performances.slice(0, recapCount).map(({ performance, item, match }) => { const opponentId = performance.club_id === match.home_club_id ? match.away_club_id : performance.club_id === match.away_club_id ? match.home_club_id : null; const opponent = data.clubs[opponentId]; return <Link key={performance.id} href={`/matchs/${match.id}`} className="rounded-2xl border border-line/10 bg-surface/70 p-4 transition hover:border-violet-400/40"><div className="flex items-center gap-3"><PlayerPhoto player={item.player} className="h-12 w-12" /><div className="min-w-0"><div className="truncate text-sm font-black">{item.player.name}</div><div className="truncate text-[10px] text-muted">vs {opponent?.name || "adversaire"} · {new Date(match.kickoff).toLocaleDateString("fr-BE", { day: "numeric", month: "short", timeZone: "Europe/Brussels" })}</div>{data.competitions[match.competition_id]?.name && <div className="truncate text-[10px] text-muted">{data.competitions[match.competition_id].name}</div>}</div>{performance.rating && <b className="ml-auto rounded-lg bg-violet-400/15 px-2 py-1 text-sm text-violet-300">{Number(performance.rating).toFixed(1)}</b>}</div><div className="mt-3 flex gap-3 border-t border-line/10 pt-3 text-[11px] text-muted"><span><b className="text-content">{performance.minutes || 0}</b> min</span><span><b className="text-content">{performance.goals || 0}</b> but{Number(performance.goals) > 1 ? "s" : ""}</span><span><b className="text-content">{performance.assists || 0}</b> passe{Number(performance.assists) > 1 ? "s" : ""}</span></div></Link>; })}</div> : <EmptyBlock>Ce récap est prêt. Il s'alimentera avec les compositions et performances, sans appel supplémentaire depuis la page publique.</EmptyBlock>,

    players: <div id="all-players" className="scroll-mt-24"><div className="mb-4 flex items-end justify-between gap-3"><div><h2 className="text-xl font-black sm:text-2xl">Tous les Belges suivis</h2><p className="mt-1 text-xs text-muted">Joueurs belges évoluant actuellement hors de Belgique. Les minutes correspondent aux données de saison disponibles et peuvent être incomplètes.</p></div><span className="rounded-full border border-line/15 bg-surface px-3 py-1 text-xs font-bold text-muted">{shown.length} joueur{shown.length > 1 ? "s" : ""}</span></div><div className="mb-5 grid gap-2 rounded-2xl border border-line/10 bg-surface/70 p-3 sm:grid-cols-2 lg:grid-cols-5"><label className="flex items-center gap-2 rounded-xl border border-line/10 bg-bg/50 px-3"><Search className="h-4 w-4 text-muted" /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Rechercher un joueur ou un club" placeholder="Joueur ou club…" className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" /></label><select value={country} onChange={(event) => { setCountry(event.target.value); setCompetition("all"); }} aria-label="Pays" className="rounded-xl border border-line/10 bg-bg/50 px-3 py-2 text-sm"><option value="all">Tous les pays</option>{countries.map((item) => <option key={item} value={item}>{countryName(item)}</option>)}</select><select value={competition} onChange={(event) => setCompetition(event.target.value)} aria-label="Championnat" className="rounded-xl border border-line/10 bg-bg/50 px-3 py-2 text-sm"><option value="all">Tous les championnats</option>{competitionNames.map((item) => <option key={item}>{item}</option>)}</select><select value={position} onChange={(event) => setPosition(event.target.value)} aria-label="Poste" className="rounded-xl border border-line/10 bg-bg/50 px-3 py-2 text-sm"><option value="all">Tous les postes</option>{["Gardien", "Défenseur", "Milieu", "Attaquant"].map((item) => <option key={item}>{item}</option>)}</select><select value={profile} onChange={(event) => setProfile(event.target.value)} aria-label="Profil" className="rounded-xl border border-line/10 bg-bg/50 px-3 py-2 text-sm"><option value="all">Tous les profils</option><option value="belgium">Diables (sélection belge)</option><option value="binational">Binationaux à suivre</option><option value="other_colors">Sous d’autres couleurs</option><option value="belgian">Belges, sélection non connue</option></select><select value={age} onChange={(event) => setAge(event.target.value)} aria-label="Âge" className="rounded-xl border border-line/10 bg-bg/50 px-3 py-2 text-sm"><option value="all">Tous les âges</option><option value="18">Moins de 18 ans</option><option value="21">Moins de 21 ans</option><option value="23">Moins de 23 ans</option><option value="unknown">Âge non renseigné</option></select><select value={minutes} onChange={(event) => setMinutes(event.target.value)} aria-label="Temps de jeu minimum cette saison" className="rounded-xl border border-line/10 bg-bg/50 px-3 py-2 text-sm"><option value="all">Toutes les minutes</option><option value="1">Au moins 1 minute</option><option value="500">Au moins 500 minutes</option><option value="1000">Au moins 1 000 minutes</option></select><button type="button" onClick={() => { setQuery(""); setCountry("all"); setCompetition("all"); setPosition("all"); setProfile("all"); setAge("all"); setMinutes("all"); }} className="rounded-xl border border-line/15 px-3 py-2 text-xs font-bold text-muted hover:text-content">Effacer les filtres</button></div>{view.enriched.length === 0 ? <div className="rounded-3xl border border-dashed border-line/20 bg-surface/50 px-6 py-12 text-center"><div className="text-3xl">🇧🇪</div><h2 className="mt-3 text-xl font-black">Aucun Belge suivi pour le moment</h2><p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-muted">Les joueurs belges évoluant à l’étranger apparaîtront ici.<AdminHint>ajouter une compétition étrangère dans l’admin, la masquer du portail si nécessaire, puis activer « Suivi Belfoot » sur les joueurs retenus.</AdminHint></p></div> : shown.length === 0 ? <p className="rounded-2xl border border-line/10 bg-surface p-5 text-sm text-muted">Aucun joueur ne correspond à ces filtres.</p> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{shown.slice(0, visibleCount).map(({ player, club, watch, nationalTeam, country: playerCountry, competition: playerCompetition, totals, career }) => <Link key={player.id} href={`/players/${player.id}`} className="group relative overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/50 p-4 transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-[0_20px_45px_-28px_rgba(227,6,19,0.65)] lg:p-3"><div className="flex items-start gap-3"><PlayerPhoto player={player} className="h-16 w-16 lg:h-12 lg:w-12" /><div className="min-w-0 flex-1"><h3 className="truncate text-base font-black group-hover:text-accent lg:text-sm">{player.name}</h3>{watch === "binational" && <span title={nationalTeam?.name ? `Sélection représentée : ${nationalTeam.name}` : "Belge binational à suivre"} className="mt-0.5 inline-block rounded-full bg-amber-300/15 px-1.5 py-px text-[9px] font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-300/25">Binational{nationalTeam?.name ? ` · ${nationalTeam.name}` : ""}</span>}<div className="mt-1 flex items-center gap-1.5 text-xs text-muted">{club?.logo_url && <img src={club.logo_url} className="h-4 w-4 object-contain" alt="" />}<span className="truncate">{club?.name || UNKNOWN_CLUB}</span></div><div className="mt-1.5 truncate text-[10px] text-muted"><span className="mr-1">{countryFlag(playerCountry)}</span>{countryName(playerCountry)} · {playerCompetition}</div>{(career.since || career.previous.length > 0) && <div className="mt-1 truncate text-[10px] text-muted" title={career.previous.map((item) => `${item.name} (${item.range})`).join(" · ")}>{career.since && <span className="font-bold text-content/80">Au club depuis {career.since}</span>}{career.since && career.previous.length > 0 && " · "}{career.previous.length > 0 && <span>avant : {career.previous.map((item) => item.name).join(", ")}{career.more ? ` +${career.more}` : ""}</span>}</div>}</div></div><div className="mt-3 grid grid-cols-4 gap-1 border-t border-line/10 pt-2.5 text-center"><div><b className="block text-base">{totals.appearances}</b><span className="text-[8px] uppercase tracking-wider text-muted">Matchs</span></div><div><b className="block text-base">{totals.goals}</b><span className="text-[8px] uppercase tracking-wider text-muted">Buts</span></div><div><b className="block text-base">{totals.assists}</b><span className="text-[8px] uppercase tracking-wider text-muted">Passes</span></div><div><b className={`block text-base ${totals.rating ? ratingTone(totals.rating).split(" ")[1] : ""}`}>{totals.rating?.toFixed(1) || "—"}</b><span className="text-[8px] uppercase tracking-wider text-muted">Note</span></div></div></Link>)}</div>}{shown.length > visibleCount && <button type="button" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)} className="mt-4 w-full rounded-xl border border-line/15 px-3 py-2.5 text-sm font-bold text-muted transition hover:border-accent/40 hover:text-content">Voir plus de joueurs ({shown.length - visibleCount} restant{shown.length - visibleCount > 1 ? "s" : ""})</button>}</div>,
  };

  return (
    <div className="relative">
      <nav aria-label="Pages des joueurs belges" className="mb-5 flex flex-wrap gap-2"><span aria-current="page" className="rounded-xl border border-red-400/50 bg-red-500/10 px-4 py-2 text-sm font-bold text-white">Belges à l’étranger</span><Link href="/espoirs-belges" className="rounded-xl border border-white/10 bg-surface px-4 py-2 text-sm font-bold text-slate-300 hover:border-red-400/50">Espoirs & relève</Link><Link href="/joueurs" prefetch={false} className="rounded-xl border border-white/10 bg-surface px-4 py-2 text-sm font-bold text-slate-300 hover:border-red-400/50">Annuaire des joueurs</Link></nav>
      <div className="pointer-events-none absolute inset-x-0 -top-8 -z-10 h-72 bg-[radial-gradient(circle_at_top,rgba(227,6,19,0.14),transparent_68%)]" />
      <section className="relative mb-8 min-h-[300px] overflow-hidden rounded-3xl border border-line/10 bg-gradient-to-br from-surface via-surface2/80 to-bg bg-cover bg-center px-6 py-7 shadow-[0_24px_70px_-45px_rgba(0,0,0,0.95)] sm:px-8 sm:py-9" style={heroStyle}>
        {config.hero.image_url && <div className="absolute inset-0 bg-[#071426]" style={{ opacity: safeOverlay(config.hero.overlay) }} />}
        {!config.hero.image_url && <aside aria-label="Prochains rendez-vous des Belges" className="absolute inset-y-0 right-0 hidden w-[40%] flex-col justify-center border-l border-white/[0.06] bg-gradient-to-br from-white/[0.05] via-transparent to-accent/[0.07] px-7 lg:flex">
          <div className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200"><CalendarDays className="h-4 w-4" /> À suivre prochainement</div>
          {data.loading ? <div className="h-28 animate-pulse rounded-xl bg-white/[0.05]" /> : view.watched.length ? <div className="space-y-2">{view.watched.slice(0, 2).map(({ match, players }) => <Link key={match.id} href={`/matchs/${match.id}`} className="block rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 transition hover:border-accent/40"><span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">{new Date(match.kickoff).toLocaleDateString("fr-BE", { weekday: "short", day: "numeric", month: "short" })}</span><span className="mt-1 block truncate text-sm font-bold text-white">{data.clubs[match.home_club_id]?.name || "Club"} <span className="text-slate-500">–</span> {data.clubs[match.away_club_id]?.name || "Club"}</span><span className="mt-0.5 block truncate text-xs text-slate-400">{players.slice(0, 2).map((item) => item.player.name).join(" · ")}{players.length > 2 ? ` +${players.length - 2}` : ""}</span></Link>)}</div> : <p className="text-sm leading-6 text-slate-400">Les prochains matchs des joueurs suivis apparaîtront ici.</p>}
        </aside>}
        <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] [background-size:38px_38px]" />
        <div className="relative max-w-2xl lg:max-w-[56%]"><div className="text-xs font-black uppercase tracking-[0.22em] text-accent">{config.hero.kicker}</div><h1 className="mt-2 text-3xl font-black sm:text-5xl">{config.hero.title}</h1><p className="mt-3 max-w-xl text-sm leading-6 text-slate-300 sm:text-base">{config.hero.intro}</p>{config.sections.find((section) => section.key === "players")?.enabled !== false && <a href="#all-players" className="mt-4 inline-flex rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white hover:opacity-90">Explorer les joueurs</a>}<div className="mt-6 grid grid-cols-3 gap-2 sm:max-w-2xl sm:grid-cols-5 sm:gap-3"><div className="rounded-2xl border border-white/10 bg-black/20 p-3 backdrop-blur-sm"><Users className="mb-2 h-4 w-4 text-accent" /><b className="text-xl">{data.loading || data.error ? "—" : view.enriched.length}</b><span className="block text-[10px] uppercase tracking-wider text-slate-400">{config.hero.players_label}</span></div><div className="rounded-2xl border border-white/10 bg-black/20 p-3 backdrop-blur-sm"><MapPin className="mb-2 h-4 w-4 text-accent" /><b className="text-xl">{data.loading || data.error ? "—" : countries.filter((item) => item !== UNKNOWN_COUNTRY).length}</b><span className="block text-[10px] uppercase tracking-wider text-slate-400">{config.hero.countries_label}</span></div><div className="rounded-2xl border border-white/10 bg-black/20 p-3 backdrop-blur-sm"><Trophy className="mb-2 h-4 w-4 text-accent" /><b className="text-xl">{data.loading || data.error ? "—" : clubCount}</b><span className="block text-[10px] uppercase tracking-wider text-slate-400">{config.hero.clubs_label}</span></div><div className="rounded-2xl border border-white/10 bg-black/20 p-3 backdrop-blur-sm"><Sparkles className="mb-2 h-4 w-4 text-accent" /><b className="text-xl">{data.loading || data.error ? "—" : view.diables}</b><span className="block text-[10px] uppercase tracking-wider text-slate-400">{config.hero.diables_label}</span></div><div className="rounded-2xl border border-white/10 bg-black/20 p-3 backdrop-blur-sm"><Flag className="mb-2 h-4 w-4 text-cyan-300" /><b className="text-xl">{data.loading || data.error ? "—" : view.otherColors.length}</b><span className="block text-[10px] uppercase tracking-wider text-slate-400">{config.hero.colors_label}</span></div></div></div>
      </section>

      {data.loading && <div className="grid gap-4 sm:grid-cols-2"><div className="h-48 animate-pulse rounded-2xl bg-surface" /><div className="h-48 animate-pulse rounded-2xl bg-surface" /></div>}
      {!data.loading && data.error && <p className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">Impossible de charger les Belges à l'étranger : {data.error}</p>}
      {!data.loading && !data.error && <>
        {view.enriched.length > 0 && <div className="space-y-8">
          {formSection?.enabled !== false ? (
            <section id="en-forme" className="scroll-mt-24">
              <SectionHeader section={formSection} />
              <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <FeaturedPlayer item={view.featured} />
                {(formItems.length > 0 || !view.featured?.recentCount || data.performancesUnavailable) && <div className="min-w-0">{content.form}</div>}
              </div>
            </section>
          ) : <FeaturedPlayer item={view.featured} />}
          <section aria-labelledby="destinations-belges" className="rounded-2xl border border-line/15 bg-surface/35 p-3.5 sm:p-5">
            <h2 id="destinations-belges" className="mb-3 scroll-mt-4 text-xl font-black sm:text-2xl">Où jouent nos Belges ?</h2>
            <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-5">
              <div aria-live="polite" className="min-w-0 lg:order-2">
                {mapSelection ? <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><h3 className="text-base font-black">{countryFlag(mapSelection.label)} {countryName(mapSelection.label)}</h3>
                    <p className="text-xs text-muted">{mapSelection.list.length} joueur{mapSelection.list.length > 1 ? "s" : ""} suivi{mapSelection.list.length > 1 ? "s" : ""}</p></div>
                    <button type="button" onClick={() => setMapSelection(null)} className="rounded-lg border border-line/15 px-2.5 py-2 text-xs font-bold text-muted hover:text-content">Autre pays</button>
                  </div>
                  <ul className="mt-3 grid grid-cols-2 gap-2">
                    {mapSelection.list.slice(0, 4).map((item) => <li key={item.player.id} className="min-w-0">
                      <Link href={`/players/${item.player.id}`} prefetch={false} className="flex items-center gap-2 rounded-lg border border-line/15 bg-surface p-2 hover:border-accent/40">
                        <PlayerPhoto player={item.player} className="h-8 w-8 text-xs" />
                        <span className="min-w-0"><b className="block truncate text-xs">{item.player.name}</b><span className="block truncate text-[10px] text-muted">{item.club?.name || UNKNOWN_CLUB}</span></span>
                      </Link>
                    </li>)}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {[...new Set(mapSelection.list.map((item) => item.country).filter(Boolean))].map((name) => <button key={name} type="button"
                      disabled={config.sections.find((section) => section.key === "players")?.enabled === false} onClick={() => openCountry(name)}
                      className="rounded-lg border border-line/15 px-3 py-2 text-xs font-bold hover:border-accent/40 disabled:opacity-50">Voir les joueurs · {countryName(name)} →</button>)}
                  </div>
                </> : <>
                  {topCountries.length > 0 && <ul aria-label="Pays les plus représentés" className="grid grid-cols-2 gap-2">
                    {topCountries.map(({ name, count }) => <li key={name} className="min-w-0">
                      <button type="button" onClick={() => setMapSelection({ key: name, label: name, list: view.enriched.filter((item) => item.country === name) })}
                        className="flex w-full items-center gap-1.5 rounded-lg border border-line/15 bg-surface px-2 py-2.5 text-left text-xs font-bold transition hover:border-accent/50 sm:px-3 sm:text-sm">
                        <span aria-hidden className="shrink-0">{countryFlag(name)}</span>
                        <span className="min-w-0 flex-1 truncate">{countryName(name)}</span>
                        <span className="rounded-md bg-bg/70 px-1.5 py-0.5 tabular-nums text-muted">{count}</span>
                      </button>
                    </li>)}
                  </ul>}
                  <p className="mt-2 text-xs text-muted">La carte permet aussi de choisir un pays.</p>
                </>}
              </div>
              <div className="min-w-0 rounded-xl bg-bg/35 p-1.5 lg:order-1">
                <BelgiansWorldMap players={view.enriched} selection={mapSelection} onSelect={selectMapCountry} />
              </div>
            </div>
          </section>
          <Link href="/espoirs-belges" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-400/20 bg-gradient-to-r from-red-950/30 to-surface p-5 transition hover:border-red-400/50">
            <span><span className="text-[10px] font-black uppercase tracking-widest text-rose-300">Espoirs & relève</span><span className="mt-1 block text-xl font-black">Ils prennent leur place</span><span className="mt-1 block text-sm text-muted">Les Belges de 21 ans maximum à suivre, ici et ailleurs.</span></span>
            <span className="inline-flex items-center gap-2 text-sm font-bold text-rose-200">Explorer la relève <ArrowRight className="h-4 w-4" /></span>
          </Link>
          {config.sections.filter((section) => section.enabled && ["today", "recap"].includes(section.key)).map((section) => <section key={section.key}><SectionHeader section={section}
            onAction={section.key === "recap" && recapCount < view.performances.length ? () => setRecapCount((count) => count + 8) : undefined} />{content[section.key]}</section>)}
          {config.sections.filter((section) => section.enabled && !["players", "form", "today", "recap"].includes(section.key)).map((section) => <section key={section.key}><SectionHeader section={section} />{content[section.key]}</section>)}
        </div>}
        {config.sections.find((section) => section.key === "players")?.enabled !== false && <section className={view.enriched.length > 0 ? "mt-9" : ""}>{content.players}</section>}
      </>}
    </div>
  );
}
