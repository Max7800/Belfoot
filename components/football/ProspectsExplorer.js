"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Clock3, Flag, Flame, MapPin, Search, Shirt, Sparkles, Trophy, Users } from "lucide-react";
import { followSharedJson } from "@/lib/sharedPublicJson";
import { positionGroup, positionLabel } from "@/lib/positions";
import { ROLE_LABELS } from "@/lib/pitchRole";
import ElevenPitch, { ELEVEN_MODES } from "./ElevenPitch";
import { Cell, Choices, Heading, Logo, MatchPlayers, Portrait, focus, shortName, tile } from "./BelgianTiles";
import { searchText } from "@/lib/abroadExperience";
import { minutesByTeam, PROSPECT_VIEWS, elevenRows, highlights, inScope, inView, involvement } from "@/lib/prospectViews";

const LEVELS = { senior: "Diables Rouges", u21: "U21", u19: "U19", u18: "U18", u17: "U17" };
const BOARDS = [
  { key: "minutes", title: "Temps de jeu" },
  { key: "decisive", title: "Buts et passes" },
  { key: "gems", title: "18 ans et moins, temps de jeu" },
];
const MAIN_LEAGUES = ["Pro League", "Challenger Pro League"];
const EMPTY = { prospects: [], matches: [], clubs: {}, teams: [], unlisted: [], latest: [] };
const field = "min-h-11 w-full min-w-0 truncate rounded-xl border border-line/10 bg-bg/50 px-3 py-2 text-sm text-content";

const count = (value, word, words = `${word}s`) => `${value.toLocaleString("fr-BE")} ${value > 1 ? words : word}`;
const day = (value) => new Date(value).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "long" });
const ageText = ({ age, maxAge }) => age != null ? `${age} ans` : maxAge ? `${maxAge} ans ou moins` : "Âge non communiqué";
const scopeName = (scope) => scope === "all" ? "" : scope === "abroad" ? "à l’étranger" : scope;
const decisive = ({ goals = 0, assists = 0 }) => [goals > 0 && count(goals, "but"), assists > 0 && count(assists, "passe")].filter(Boolean).join(", ");

// Sélection : or pour la liste du moment, gris pour un passage plus ancien, bleu pour un autre pays.
function selectionTag({ selection, otherCountry, otherYouth }) {
  if (otherCountry) return { text: `Sélection : ${otherCountry}`, tone: "bg-sky-300 text-sky-950" };
  if (selection?.current && selection.level) return { text: LEVELS[selection.level], tone: "bg-amber-300 text-amber-950" };
  if (otherYouth) return { text: `Sélection : ${otherYouth}`, tone: "bg-sky-300 text-sky-950" };
  if (selection?.level) return { text: `Déjà repris en ${LEVELS[selection.level]}`, tone: "bg-slate-600 text-white" };
  return null;
}

function LeagueOptions({ leagues }) {
  return leagues.map(({ name, total }) => <option key={name} value={name}>{name} ({total})</option>);
}

/* Le onze de la relève */

function Eleven({ items, scope, mode, onMode }) {
  const lines = useMemo(() => elevenRows(items, mode), [items, mode]);
  const current = ELEVEN_MODES.find((option) => option.key === mode);
  return <section aria-labelledby="onze-releve" className="min-w-0">
    <Heading id="onze-releve" icon={Shirt} color="text-emerald-500" title="Le onze de la relève" text={current.text} suffix={scopeName(scope)}><Choices label="Période du onze" options={ELEVEN_MODES} value={mode} onChange={onMode} className="flex flex-wrap gap-2" /></Heading>
    <ElevenPitch lines={lines} />
  </section>;
}

/* En forme et classements */

function InForm({ items, scope }) {
  const [lead, ...others] = useMemo(() => highlights(items, 5).form, [items]);
  if (!lead) return null;
  const team = (item) => item.form.team || item.club.name;
  return <section aria-labelledby="en-forme">
    <Heading id="en-forme" icon={Flame} color="text-orange-400" title="En forme" text="Le plus de buts et de passes décisives en club ces 30 derniers jours." suffix={scopeName(scope)} />
    <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <Link href={`/players/${lead.player.id}`} prefetch={false} className={`flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-amber-300/30 bg-gradient-to-r from-amber-300/[0.14] via-surface to-surface p-4 transition hover:border-amber-300/60 ${focus}`}>
        <span className="flex items-center gap-4"><Portrait player={lead.player} className="h-20 w-20 rounded-2xl text-xl" /><span className="min-w-0"><span className="flex items-center gap-1.5 text-xs font-black text-amber-500"><Trophy className="h-3.5 w-3.5" aria-hidden="true" />Espoir du moment</span><b className="mt-1 block text-xl font-black leading-6">{lead.player.name}</b><span className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Logo url={lead.club.logo_url} /><span className="truncate">{team(lead)}, {ageText(lead)}</span></span></span></span>
        <span className="border-t border-line/10 pt-2.5 text-[11px] text-muted">Ces 30 derniers jours, en club<span className="mt-2 grid grid-cols-4 text-center"><Cell value={lead.form.appearances} label={lead.form.appearances > 1 ? "matchs" : "match"} /><Cell value={lead.form.minutes} label="min" /><Cell value={lead.form.goals} label={lead.form.goals > 1 ? "buts" : "but"} /><Cell value={lead.form.assists} label={lead.form.assists > 1 ? "passes" : "passe"} /></span></span>
      </Link>
      {others.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{others.map((item) => <Link key={item.player.id} href={`/players/${item.player.id}`} prefetch={false} className={`min-w-0 p-3 text-center ${tile} ${focus}`}><Portrait player={item.player} className="mx-auto h-14 w-14 rounded-2xl" /><b className="mt-2 block truncate text-sm font-black">{item.player.name}</b><span className="block truncate text-[11px] text-muted">{team(item)}</span><span className="mt-3 flex justify-center gap-5 text-[11px] text-muted"><Cell value={item.form.goals} label={item.form.goals > 1 ? "buts" : "but"} /><Cell value={item.form.assists} label={item.form.assists > 1 ? "passes" : "passe"} /></span></Link>)}</div>}
    </div>
  </section>;
}

function Boards({ items, scope }) {
  const tops = useMemo(() => highlights(items, 4), [items]);
  const boards = BOARDS.filter((board) => tops[board.key].length);
  if (!boards.length) return null;
  const value = (board, item) => board.key === "decisive" ? decisive(item.totals) : `${item.totals.minutes.toLocaleString("fr-BE")} min`;
  return <section aria-labelledby="chiffres" className="min-w-0">
    <Heading id="chiffres" icon={Trophy} color="text-pink-400" title="La relève en chiffres" text="Depuis le début de la saison." suffix={scopeName(scope)} />
    <div className="grid gap-3">{boards.map((board) => <div key={board.key} className="rounded-2xl border border-line/10 bg-surface/60 p-3"><h3 className="mb-1.5 px-1.5 text-sm font-black text-muted">{board.title}</h3><ol>{tops[board.key].map((item, index) => <li key={item.player.id}><Link href={`/players/${item.player.id}`} prefetch={false} className={`flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition hover:bg-line/[0.06] ${focus}`}><span className={`w-4 text-center text-xs font-black ${index ? "text-muted" : "text-amber-500"}`}>{index + 1}</span><Portrait player={item.player} className="h-9 w-9 rounded-xl text-[11px]" /><span className="min-w-0 flex-1"><b className="block truncate text-sm">{item.player.name}</b><span className="block text-[11px] leading-4 text-muted">{board.key === "decisive" ? item.club.name : minutesByTeam(item)}</span></span><b className="shrink-0 text-sm tabular-nums">{value(board, item)}</b></Link></li>)}</ol></div>)}</div>
  </section>;
}

/* Cartes */

function PlayerCard({ item }) {
  const tag = selectionTag(item);
  const { appearances, minutes, goals = 0, assists = 0 } = item.totals;
  const keeper = positionGroup(item.player.position).key === "GK";
  return <Link href={`/players/${item.player.id}`} prefetch={false} className={`flex min-w-0 flex-col p-3 sm:p-4 ${tile} ${focus}`}>
    <span className="flex items-start justify-between gap-2"><Portrait player={item.player} className="h-16 w-16 rounded-2xl text-lg" />{(item.age ?? item.maxAge) != null && <span className="text-right leading-none"><b className="block text-2xl font-black tabular-nums">{item.age ?? item.maxAge}</b><span className="text-[11px] text-muted">{item.age == null ? "ans max." : "ans"}</span></span>}</span>
    <b className="mt-3 block text-[15px] font-black leading-5">{item.player.name}</b>
    <span className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Logo url={item.club.logo_url} /><span className="truncate">{item.club.name}{item.clubNeedsConfirmation ? " (à confirmer)" : ""}</span></span>
    <span className="mt-0.5 block text-xs text-muted">{ROLE_LABELS[item.place?.role] || positionLabel(item.player.position) || "Poste inconnu"}</span>
    {tag && <span className={`mt-2 max-w-full self-start truncate rounded-full px-2 py-0.5 text-[11px] font-bold ${tag.tone}`}>{tag.text}</span>}
    <span className="mt-auto block pt-3">{minutes > 0
      ? <span className="grid grid-cols-[2fr_3fr] gap-x-2 gap-y-0.5 border-t border-line/10 pt-2.5"><Figure value={appearances ?? "–"} label={appearances > 1 ? "matchs" : "match"} /><Figure value={minutes.toLocaleString("fr-BE")} label="min" />{!keeper && <><Figure value={goals} label={goals > 1 ? "buts" : "but"} /><Figure value={assists} label={assists > 1 ? "passes" : "passe"} /></>}</span>
      : item.youth ? <span className="grid grid-cols-[2fr_3fr] gap-x-2 gap-y-0.5 border-t border-line/10 pt-2.5"><Figure value={item.youth.appearances} label={item.youth.appearances > 1 ? "matchs" : "match"} /><Figure value={item.youth.minutes.toLocaleString("fr-BE")} label="min" />{!keeper && <><Figure value={item.youth.goals} label={item.youth.goals > 1 ? "buts" : "but"} /><Figure value={item.youth.assists} label={item.youth.assists > 1 ? "passes" : "passe"} /></>}</span>
      : <span className="block border-t border-line/10 pt-2.5 text-xs leading-5 text-muted">{item.benched ? `Dans le groupe ${item.benched} fois récemment, sans entrer en jeu` : "Pas de minute dans les matchs que nous suivons"}</span>}</span>
    {item.otherTeam && <span className="mt-1.5 block text-[11px] leading-4 text-muted">{item.otherTeam.minutes >= minutes ? "Toutes" : item.otherTeam.minutes.toLocaleString("fr-BE")} avec {item.otherTeam.name}</span>}
    {item.youth && <span className="mt-1.5 block text-[11px] leading-4 text-muted">{minutes > 0 ? `Aussi ${item.youth.minutes.toLocaleString("fr-BE")} min en ${item.youth.league}` : `En ${item.youth.league}, avec ${item.youth.team || "les jeunes"}`}</span>}
  </Link>;
}

function Figure({ value, label }) {
  return <span className="whitespace-nowrap text-xs text-muted"><b className="text-sm font-black tabular-nums text-content">{value}</b> {label}</span>;
}

// Les derniers buts et passes, limités aux joueurs du championnat choisi.
function LatestDecisive({ data, items, scope }) {
  const [all, setAll] = useState(false);
  const players = new Map(items.filter((item) => !item.otherCountry).map((item) => [item.player.id, item]));
  const rows = (data.latest || []).filter((row) => players.has(row.playerId));
  if (!rows.length) return null;
  return <section aria-labelledby="derniers-buts">
    <Heading id="derniers-buts" icon={Clock3} color="text-violet-400" title="Derniers buts et passes" text="Les espoirs décisifs ces dix derniers jours." suffix={scopeName(scope)}>{rows.length > 4 && !all && <button type="button" onClick={() => setAll(true)} className={`min-h-11 rounded-lg border border-line/15 px-3 py-2 text-xs font-bold hover:border-accent/50 ${focus}`}>Voir les {Math.min(rows.length, 30)}</button>}</Heading>
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{rows.slice(0, all ? 30 : 8).map((row, index) => {
      const { player } = players.get(row.playerId);
      return <li key={`${row.playerId}${row.matchId}`} className={`min-w-0 ${index > 3 && !all ? "hidden sm:block" : ""}`}><Link href={`/matchs/${row.matchId}`} prefetch={false} className={`block p-3 sm:p-4 ${tile} ${focus}`}>
        <span className="flex items-center gap-3"><Portrait player={player} className="h-12 w-12 rounded-2xl text-sm" /><span className="min-w-0"><b className="block truncate text-sm font-black">{player.name}</b><span className="block truncate text-[11px] text-muted">{row.home} {row.score} {row.away}</span></span></span>
        <span className="mt-3 flex justify-between border-t border-line/10 pt-3 text-xs"><b>{decisive(row)}</b><span className="text-muted">{new Date(row.kickoff).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels", weekday: "short", day: "numeric", month: "short" })}</span></span>
      </Link></li>;
    })}</ul>
  </section>;
}

// Prochains matchs où un joueur affiché peut jouer. Le calcul date de la nuit : un match
// commencé depuis s'efface dès que l'heure du visiteur est connue.
function nextMatches(data, items, now) {
  const byClub = new Map();
  for (const item of items) if (item.club.id) byClub.set(item.club.id, [...(byClub.get(item.club.id) || []), item]);
  return data.matches.filter((match) => !now || Date.parse(match.kickoff) > now).map((match) => ({ match, players: [...(byClub.get(match.home_club_id) || []), ...(byClub.get(match.away_club_id) || [])] })).filter(({ players }) => players.length);
}
const playerNames = (players) => players.slice(0, 3).map((item) => shortName(item.player.name)).join(", ") + (players.length > 3 ? ` et ${players.length - 3} de plus` : "");
const matchDay = (value) => new Date(value).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels", weekday: "short", day: "numeric", month: "short" });

function NextMatches({ data, rows, scope }) {
  if (!rows.length) return null;
  const side = (id) => { const club = data.clubs[id]; return <span className="min-w-0"><span className="flex h-10 items-center justify-center"><Logo url={club?.logo_url} className="h-10 w-10" /></span><b className="mt-2 block truncate text-xs">{club?.name || "Club"}</b></span>; };
  return <section aria-labelledby="prochains">
    <Heading id="prochains" icon={CalendarDays} color="text-amber-400" title="À suivre" text="Leurs prochains matchs. La présence des joueurs reste à confirmer." suffix={scopeName(scope)} />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{rows.slice(0, 4).map(({ match, players }, index) => <Link key={match.id} href={`/matchs/${match.id}`} prefetch={false} className={`min-w-0 p-4 ${index > 2 ? "hidden sm:block" : ""} ${tile} ${focus}`}>
      <span className="flex justify-between text-xs text-muted"><span>{matchDay(match.kickoff)}</span><b className="text-content">{new Date(match.kickoff).toLocaleTimeString("fr-BE", { timeZone: "Europe/Brussels", hour: "2-digit", minute: "2-digit" })}</b></span>
      <span className="my-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">{side(match.home_club_id)}<span className="text-xs text-muted">vs</span>{side(match.away_club_id)}</span>
      <MatchPlayers players={players.map((item) => item.player)} />
    </Link>)}</div>
  </section>;
}

function Unlisted({ people, teams }) {
  if (!people?.length) return null;
  const groups = ["u21", "u19", "u18", "u17"].map((level) => ({ level, team: teams.find((team) => team.level === level), rows: people.filter((person) => person.level === level) })).filter((group) => group.rows.length);
  return <section aria-labelledby="aussi"><Heading id="aussi" icon={Flag} color="text-cyan-400" title="Aussi appelés chez les jeunes Diables" text="Ils figurent dans la dernière liste de la fédération, mais n’ont pas encore de statistiques chez nous." /><dl className="space-y-3 rounded-2xl border border-line/10 bg-surface/60 p-4">{groups.map(({ level, team, rows }) => <div key={level} className="gap-4 sm:grid sm:grid-cols-[4rem_1fr]"><dt className="font-black">{team && level !== "u18" ? <Link href={`/diables-rouges?equipe=${encodeURIComponent(team.id)}`} prefetch={false} className="underline underline-offset-4">{LEVELS[level]}</Link> : LEVELS[level]}</dt><dd className="text-sm leading-6">{rows.map((person) => `${person.name}${person.club ? ` (${person.club})` : ""}`).join(", ")}</dd></div>)}</dl></section>;
}

// Réglages de la page, gardés dans l'adresse : on les retrouve en revenant d'une fiche,
// et un lien partagé ouvre la même vue.
const DEFAULTS = { scope: "all", mode: "form", view: "all", position: "all", selection: "all", sort: "minutes", query: "", limit: 24 };
const PARAMS = { scope: "championnat", mode: "onze", view: "groupe", position: "poste", selection: "selection", sort: "tri", query: "recherche", limit: "nombre" };

function readSettings(search) {
  const params = new URLSearchParams(search);
  const found = Object.fromEntries(Object.entries(PARAMS).filter(([, name]) => params.get(name)).map(([key, name]) => [key, params.get(name).slice(0, 80)]));
  if (!PROSPECT_VIEWS.some((view) => view.key === found.view)) delete found.view;
  if (found.limit) found.limit = Math.min(480, Math.max(24, Number.parseInt(found.limit, 10) || 24));
  return { ...DEFAULTS, ...found };
}

function settingsUrl(settings) {
  const params = new URLSearchParams();
  for (const [key, name] of Object.entries(PARAMS)) if (settings[key] !== DEFAULTS[key]) params.set(name, settings[key]);
  return `${window.location.pathname}${params.size ? `?${params}` : ""}`;
}

export default function ProspectsExplorer({ initial = null, children = null }) {
  const [data, setData] = useState({ ...EMPTY, ...(initial || {}), loading: !initial, error: "" });
  const [settings, setSettings] = useState(DEFAULTS);
  const { mode, view, position, selection, sort, query, limit } = settings;
  // Championnat inconnu dans une adresse : toute la page.
  const scope = ["all", "abroad"].includes(settings.scope) || data.prospects.some((item) => item.competition === settings.scope) ? settings.scope : "all";
  const search = useRef(null);
  const [now, setNow] = useState(null);
  useEffect(() => { const timer = setTimeout(() => setNow(Date.now()), 0); return () => clearTimeout(timer); }, []);
  // Avant l'affichage, pour que la page reprenne sa hauteur et sa place au retour.
  useLayoutEffect(() => { if (window.location.search) setSettings(readSettings(window.location.search)); }, []);
  // Un réglage modifié ramène la liste à ses premiers joueurs.
  const change = (patch) => {
    const next = { ...settings, limit: DEFAULTS.limit, ...patch };
    setSettings(next);
    window.history.replaceState(window.history.state, "", settingsUrl(next));
  };
  // Un seul calcul, partagé par tous les visiteurs (lib/sharedProspects.js).
  useEffect(() => followSharedJson("/api/public/espoirs", {
    initial,
    onData: (payload) => setData({ ...EMPTY, ...payload, loading: false, error: "" }),
    onError: () => setData((state) => ({ ...state, loading: false, error: state.prospects.length ? "" : "Les joueurs n’ont pas pu être chargés. Rechargez la page dans un instant." })),
  }), [initial]);

  const items = useMemo(() => data.prospects.filter((item) => inScope(item, scope)), [data.prospects, scope]);
  const leagues = useMemo(() => {
    const totals = new Map();
    for (const { competition, abroad } of data.prospects) if (competition) totals.set(competition, { name: competition, abroad, total: (totals.get(competition)?.total || 0) + 1 });
    return [...totals.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "fr"));
  }, [data.prospects]);
  const foreign = leagues.filter((league) => league.abroad);
  const abroad = scope === "abroad" || foreign.some((league) => league.name === scope);
  const scopes = [{ key: "all", label: "Tous", count: data.prospects.length }, ...leagues.filter((league) => MAIN_LEAGUES.includes(league.name)).map((league) => ({ key: league.name, label: league.name.replace(" Pro League", ""), count: league.total })), { key: "abroad", label: "À l’étranger", count: data.prospects.filter((item) => item.abroad === true).length }];
  const views = PROSPECT_VIEWS.map((tab) => ({ ...tab, count: items.filter((item) => inView(item, tab.key)).length })).filter((tab) => tab.key === "all" || tab.key === view || tab.count);
  const levels = ["u21", "u19", "u18", "u17"].filter((level) => data.prospects.some((item) => item.selection?.current && item.selection.level === level));
  const filtered = items.filter((item) => searchText(`${item.player.name} ${item.club.name}`).includes(searchText(query)) && inView(item, view)
    && (selection === "all" || (selection === "worldCup" ? item.selection?.worldCup : item.selection?.current && item.selection.level === selection))
    && (position === "all" || positionGroup(item.player.position).key === position))
    .sort((a, b) => (sort === "goals" ? involvement(b.totals) - involvement(a.totals) : sort === "age" ? (a.age ?? a.maxAge ?? 99) - (b.age ?? b.maxAge ?? 99) : 0) || b.totals.minutes - a.totals.minutes);
  const filtering = scope !== "all" || query || view !== "all" || position !== "all" || selection !== "all";
  // Le haut de la page change de hauteur : garder le menu sous le doigt.
  const keepInPlace = (event, action) => {
    const { currentTarget: element } = event;
    const { top } = element.getBoundingClientRect();
    action();
    requestAnimationFrame(() => { if (element.isConnected) window.scrollBy(0, element.getBoundingClientRect().top - top); });
  };
  const reset = (event) => keepInPlace(event, () => change({ scope: "all", query: "", view: "all", position: "all", selection: "all" }));
  const viewText = PROSPECT_VIEWS.find((tab) => tab.key === view).text;

  const upcoming = nextMatches(data, data.prospects, now);
  const scopedUpcoming = nextMatches(data, items);
  const ready = data.prospects.length > 0;
  const stats = [
    { label: "joueurs", value: data.prospects.length, icon: Users },
    { label: "18 ans et moins", value: data.prospects.filter((item) => inView(item, "gems")).length, icon: Sparkles },
    { label: "à l’étranger", value: data.prospects.filter((item) => item.abroad === true).length, icon: MapPin },
    { label: "Diables Rouges", value: data.prospects.filter((item) => inView(item, "devils")).length, icon: Trophy },
    { label: "autre sélection", value: data.prospects.filter((item) => inView(item, "colors")).length, icon: Flag },
  ];
  const explore = () => { search.current?.focus({ preventScroll: true }); document.getElementById("joueurs")?.scrollIntoView({ block: "start" }); };

  return <main className="relative space-y-9 pb-12 text-content">
    <header>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-8 -z-10 h-72 bg-[radial-gradient(circle_at_top,rgba(227,6,19,0.14),transparent_68%)]" />
      <nav aria-label="Pages des joueurs belges" className="mb-5 flex flex-wrap gap-2"><Link href="/belges-a-l-etranger" className={`rounded-xl border border-line/10 bg-surface px-4 py-2 text-sm font-bold text-muted hover:border-accent/50 ${focus}`}>Belges à l’étranger</Link><span aria-current="page" className="rounded-xl border border-accent/50 bg-accent/10 px-4 py-2 text-sm font-bold">Espoirs & relève</span></nav>
      <div className="relative overflow-hidden rounded-3xl border border-line/10 bg-gradient-to-br from-surface via-surface2/80 to-bg shadow-[0_24px_70px_-45px_rgba(0,0,0,0.95)] lg:grid lg:grid-cols-[3fr_2fr]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] [background-size:38px_38px]" />
        <div className="relative px-6 py-7 sm:px-8 sm:py-9">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-accent">La relève</p>
          <h1 className="mt-2 text-3xl font-black sm:text-5xl">Espoirs belges</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted sm:text-base">Les Belges de 23 ans et moins qui jouent ou poussent à la porte, en club et chez les jeunes Diables.</p>
          {ready && <button type="button" onClick={explore} className={`mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white hover:opacity-90 ${focus}`}><Search className="h-4 w-4" aria-hidden="true" />Chercher un joueur</button>}
          <dl className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">{stats.map(({ label, value, icon: Icon }) => <div key={label} className="flex flex-col rounded-2xl border border-line/10 bg-bg/50 p-3"><Icon className="mb-2 h-4 w-4 text-accent" aria-hidden="true" /><dd className="text-xl font-black tabular-nums">{ready ? value : "—"}</dd><dt className="text-[11px] leading-4 text-muted">{label}</dt></div>)}</dl>
        </div>
        <aside aria-label="Prochains matchs" className="relative hidden flex-col justify-center gap-2 border-l border-line/10 bg-gradient-to-br from-line/[0.04] via-transparent to-accent/[0.07] px-7 lg:flex">
          <p className="mb-1 flex items-center gap-2 text-sm font-black text-amber-500"><CalendarDays className="h-4 w-4" aria-hidden="true" />À suivre prochainement</p>
          {upcoming.slice(0, 3).map(({ match, players }) => <Link key={match.id} href={`/matchs/${match.id}`} prefetch={false} className={`block rounded-xl border border-line/10 bg-bg/50 px-3 py-2.5 transition hover:border-accent/40 ${focus}`}><span className="block text-xs text-muted">{matchDay(match.kickoff)}</span><b className="mt-0.5 block truncate text-sm">{data.clubs[match.home_club_id]?.name || "Club"} – {data.clubs[match.away_club_id]?.name || "Club"}</b><span className="mt-0.5 block truncate text-xs font-bold text-amber-300 [[data-theme=light]_&]:text-amber-800">{playerNames(players)}</span></Link>)}
        </aside>
      </div>
    </header>
    {data.loading && <div aria-label="Chargement des joueurs" className="grid gap-4 sm:grid-cols-2"><div className="h-48 animate-pulse rounded-2xl bg-surface" /><div className="h-48 animate-pulse rounded-2xl bg-surface" /></div>}
    {!data.loading && data.error && <p role="alert" className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm">{data.error}</p>}
    {ready && <>
      <section aria-labelledby="championnat" className="rounded-2xl border border-line/15 bg-surface/35 p-3.5 sm:p-5">
        <h2 id="championnat" className="mb-3 text-xl font-black sm:text-2xl">Où jouent-ils ?</h2>
        <Choices label="Championnat affiché" options={scopes} value={abroad ? "abroad" : scope} onChange={(value) => change({ scope: value })} className="grid grid-cols-2 gap-2 sm:grid-cols-4" />
        {abroad && <select aria-label="Championnat étranger" value={scope} onChange={(event) => change({ scope: event.target.value })} className={`${field} mt-2`}><option value="abroad">Tous les championnats étrangers</option><LeagueOptions leagues={foreign} /></select>}
        <p className="mt-2 text-xs text-muted">Votre choix s’applique à toute la page.</p>
      </section>
      <InForm items={items} scope={scope} />
      <div className="grid grid-cols-1 items-start gap-9 lg:grid-cols-[1.2fr_1fr] lg:gap-6"><Eleven items={items} scope={scope} mode={mode} onMode={(value) => change({ mode: value, limit })} /><Boards items={items} scope={scope} /></div>
      <LatestDecisive data={data} items={items} scope={scope} />
      <NextMatches data={data} rows={scopedUpcoming} scope={scope} />
      <section aria-labelledby="joueurs">
        <Heading id="joueurs" icon={Users} color="text-accent" title="Tous les espoirs" text={viewText || "Classés par temps de jeu, club et réserve compris."} suffix={scopeName(scope)}><span aria-live="polite" className="rounded-full border border-line/15 bg-surface px-3 py-1 text-xs font-bold text-muted">{count(filtered.length, "joueur")}</span></Heading>
        <Choices label="Âge et sélection" options={views} value={view} onChange={(value) => change({ view: value })} className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" />
        <div className="mb-4 mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-line/10 bg-surface/70 p-3 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
          <label className="col-span-2 flex min-w-0 items-center gap-2 rounded-xl border border-line/10 bg-bg/50 px-3 lg:col-span-1"><Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" /><input ref={search} aria-label="Rechercher un joueur ou un club" placeholder="Joueur ou club…" value={query} onChange={(event) => change({ query: event.target.value })} className="min-h-11 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted" /></label>
          <select aria-label="Championnat" value={scope} onChange={(event) => keepInPlace(event, () => change({ scope: event.target.value }))} className={field}><option value="all">Championnat</option><option value="abroad">À l’étranger</option><LeagueOptions leagues={leagues} /></select>
          <select aria-label="Poste" value={position} onChange={(event) => change({ position: event.target.value })} className={field}><option value="all">Poste</option>{[["GK", "Gardiens"], ["DEF", "Défenseurs"], ["MID", "Milieux"], ["FWD", "Attaquants"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <select aria-label="Sélection" value={selection} onChange={(event) => change({ selection: event.target.value })} className={field}><option value="all">Sélection</option>{levels.map((level) => <option key={level} value={level}>{LEVELS[level]} du moment</option>)}{data.prospects.some((item) => item.selection?.worldCup) && <option value="worldCup">Mondial U17 2026</option>}</select>
          <select aria-label="Trier" value={sort} onChange={(event) => change({ sort: event.target.value })} className={field}><option value="minutes">Tri : temps de jeu</option><option value="goals">Tri : buts et passes</option><option value="age">Tri : plus jeunes</option></select>
          {filtering && <button type="button" onClick={reset} className={`col-span-2 min-h-11 rounded-xl border border-line/15 px-3 py-2 text-xs font-bold text-muted hover:text-content lg:col-span-5 ${focus}`}>Effacer les filtres</button>}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{filtered.slice(0, limit).map((item) => <PlayerCard key={item.player.id} item={item} />)}</div>
        {!filtered.length && <p className="rounded-2xl border border-line/10 bg-surface p-5 text-sm text-muted">Aucun joueur ne correspond. Essayez un autre nom ou effacez les filtres.</p>}
        {filtered.length > limit && <button type="button" onClick={() => change({ limit: limit + 24 })} className={`mt-4 min-h-11 w-full rounded-xl border border-line/15 px-3 py-2.5 text-sm font-bold text-muted transition hover:border-accent/40 hover:text-content ${focus}`}>Voir plus de joueurs ({filtered.length - limit} restant{filtered.length - limit > 1 ? "s" : ""})</button>}
      </section>
      <Unlisted people={data.unlisted} teams={data.teams || []} />
      {children}
      <p className="max-w-prose text-xs leading-5 text-muted">« Passes » : passes décisives. Les minutes comptent les matchs avec le club et sa réserve{data.generatedAt ? `, jusqu’au ${day(data.generatedAt)}` : ""}. Les matchs de catégories d’âge en club n’en font pas partie. Le onze des 30 derniers jours classe par temps de jeu, un but ou une passe décisive valant une heure ; les deuxièmes divisions et la réserve comptent un peu moins. Celui de la saison ne regarde que les minutes avec l’équipe indiquée. Pour y figurer, il faut au moins deux titularisations récentes au même poste.</p>
    </>}
  </main>;
}
