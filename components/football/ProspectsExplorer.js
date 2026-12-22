"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { followSharedJson } from "@/lib/sharedPublicJson";
import { positionGroup, positionLabel } from "@/lib/positions";
import { ROLE_LABELS } from "@/lib/pitchRole";
import { searchText } from "@/lib/abroadExperience";
import { PROSPECT_VIEWS, bestEleven, highlights, inScope, inView, involvement, ownMinutes } from "@/lib/prospectViews";

const LEVELS = { senior: "Diables Rouges", u21: "U21", u19: "U19", u18: "U18", u17: "U17" };
const HIGHLIGHTS = [
  { key: "form", label: "En forme", text: "Le plus de buts et de passes décisives ces 30 derniers jours." },
  { key: "minutes", label: "Temps de jeu", text: "Ceux qui ont le plus joué depuis le début de la saison." },
  { key: "decisive", label: "Buts et passes", text: "Le plus de buts et de passes décisives depuis le début de la saison." },
  { key: "gems", label: "18 ans et moins", text: "Les plus jeunes qui ont le plus joué cette saison." },
];
const ELEVEN_MODES = [
  { key: "form", label: "30 derniers jours", text: "Ceux qui jouent et marquent en ce moment, chacun à son poste en club." },
  { key: "season", label: "Toute la saison", text: "Ceux qui ont joué le plus de minutes à chaque poste." },
];
const MAIN_LEAGUES = ["Pro League", "Challenger Pro League"];
const EMPTY = { prospects: [], matches: [], clubs: {}, teams: [], unlisted: [], latest: [] };
const field = "w-full min-w-0 truncate rounded-lg border border-white/15 bg-[#071527] px-2.5 py-2.5 text-sm text-white min-h-11";
const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400";

const count = (value, word, words = `${word}s`) => `${value.toLocaleString("fr-BE")} ${value > 1 ? words : word}`;
const day = (value) => new Date(value).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "long" });
const ageText = ({ age, maxAge }) => age != null ? `${age} ans` : maxAge ? `${maxAge} ans ou moins` : "Âge non communiqué";
// Nom de famille seul, pour les petites places : « M. Delorge-Knieper » → « Delorge-Knieper ».
const shortName = (name) => String(name || "").split(/\s+/).slice(1).join(" ") || name;
const decisive = ({ goals = 0, assists = 0 }) => [goals > 0 && count(goals, "but"), assists > 0 && count(assists, "passe")].filter(Boolean).join(", ");
const scopeName = (scope) => scope === "abroad" ? "à l’étranger" : scope;

function Portrait({ player, className = "" }) {
  const [failed, setFailed] = useState(null);
  const url = player.photo_url;
  const initials = (player.name || "BF").split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  // Une photo en échec avant l'arrivée du JavaScript ne déclenche plus onError.
  const check = (image) => { if (image?.complete && !image.naturalWidth) setFailed(url); };
  return <span className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-[#1a2f4d] font-black text-white/70 ${className}`}><span aria-hidden="true">{initials}</span>{url && failed !== url && <img ref={check} src={url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-top" onError={() => setFailed(url)} />}</span>;
}

// Sélection : or pour la liste du moment, gris pour un passage plus ancien, bleu pour un autre pays.
function selectionTag({ selection, otherCountry, otherYouth }) {
  if (otherCountry) return { text: `Sélection : ${otherCountry}`, tone: "bg-sky-300 text-sky-950" };
  if (selection?.current && selection.level) return { text: LEVELS[selection.level], tone: "bg-amber-300 text-amber-950" };
  if (otherYouth) return { text: `Sélection : ${otherYouth}`, tone: "bg-sky-300 text-sky-950" };
  if (selection?.level) return { text: `Déjà repris en ${LEVELS[selection.level]}`, tone: "bg-slate-600 text-white" };
  return null;
}

// Boutons d'un même choix : un seul est actif.
function Choices({ label, options, value, onChange, active = "bg-[#b1121d] text-white", idle = "bg-[#122a4a] text-slate-200 hover:bg-[#1a3a63]", className = "" }) {
  return <div role="group" aria-label={label} className={className}>{options.map((option) => <button key={option.key} type="button" aria-pressed={value === option.key} onClick={() => onChange(option.key)} className={`min-h-11 rounded-full px-4 py-2 text-sm font-bold ${focus} ${value === option.key ? active : idle}`}>{option.label}{option.count != null && <span className="ml-1.5 font-normal opacity-75">{option.count}</span>}</button>)}</div>;
}

function LeagueOptions({ leagues }) {
  return leagues.map(({ name, total }) => <option key={name} value={name}>{name} ({total})</option>);
}

/* Le onze de la relève */

const PITCH_LINES = "pointer-events-none absolute border-white/25";

function Eleven({ items, scope, mode, onMode }) {
  const lines = useMemo(() => bestEleven(items, mode), [items, mode]);
  const current = ELEVEN_MODES.find((option) => option.key === mode);
  const minutes = (item) => mode === "season" ? ownMinutes(item) : item.form.minutes;
  const team = (item) => mode === "season" ? item.club.name : item.form.team || item.club.name;
  return <section aria-labelledby="onze-releve" className="min-w-0 overflow-hidden rounded-3xl bg-[#0f4a37] text-white">
    <div className="px-5 pt-5 sm:px-7 sm:pt-7">
      <h2 id="onze-releve" className="text-2xl font-black tracking-tight sm:text-3xl">Le onze de la relève{scope !== "all" && <span className="block text-base font-bold tracking-normal text-emerald-100/85 first-letter:uppercase">{scopeName(scope)}</span>}</h2>
      <Choices label="Période du onze" options={ELEVEN_MODES} value={mode} onChange={onMode} active="bg-white text-[#0a2f24]" idle="bg-[#0a2f24] text-emerald-50 hover:bg-[#0c3a2c]" className="mt-4 flex flex-wrap gap-2" />
      <p className="mt-3 max-w-prose text-sm leading-6 text-emerald-100/85">{current.text}</p>
    </div>
    {!lines ? <p className="px-5 pb-7 pt-4 text-sm font-bold sm:px-7">Trop peu de titulaires réguliers dans ce championnat pour former un onze.</p> : <div className="relative mt-4 px-2 pb-6 pt-7 sm:px-6">
      <span aria-hidden="true" className={`${PITCH_LINES} inset-x-2 bottom-4 top-2 rounded-sm border-2 sm:inset-x-4`} />
      <span aria-hidden="true" className={`${PITCH_LINES} inset-x-2 top-1/2 border-t-2 sm:inset-x-4`} />
      <span aria-hidden="true" className={`${PITCH_LINES} left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2`} />
      <span aria-hidden="true" className={`${PITCH_LINES} bottom-4 left-1/2 h-16 w-44 -translate-x-1/2 border-2 border-b-0`} />
      <span aria-hidden="true" className={`${PITCH_LINES} left-1/2 top-2 h-16 w-44 -translate-x-1/2 border-2 border-t-0`} />
      <div className="relative space-y-5 sm:space-y-6">{[...lines].reverse().map((line) => <ul key={line.map(({ slot }) => slot).join()} className="flex justify-around gap-1">{line.map(({ slot, item }, index) => <li key={item?.player.id || `${slot}${index}`} className={`min-w-0 flex-1 ${/^[LR]B$/.test(slot) ? "-mt-3 sm:-mt-5" : /^[LR]W$/.test(slot) ? "mt-3 sm:mt-5" : ""}`}>{item
        ? <Link href={`/players/${item.player.id}`} prefetch={false} className={`mx-auto flex max-w-[7.5rem] flex-col items-center rounded-lg text-center sm:max-w-[9.5rem] ${focus}`}>
          <Portrait player={item.player} className="h-14 w-14 rounded-full text-sm ring-2 ring-white/80 sm:h-[4.5rem] sm:w-[4.5rem]" />
          <b className="mt-1.5 max-w-full truncate rounded bg-[#0a2f24] px-1.5 text-[11px] leading-5 sm:text-sm sm:leading-6">{shortName(item.player.name)}</b><span className="sr-only">, {ROLE_LABELS[slot]}, </span>
          <span className="max-w-full truncate text-[10px] text-emerald-100/85 sm:text-xs">{team(item)}</span>
          <span className="text-[11px] font-bold tabular-nums sm:text-xs">{minutes(item).toLocaleString("fr-BE")} min</span>
        </Link>
        : <span className="mx-auto flex flex-col items-center text-center"><span aria-hidden="true" className="h-14 w-14 rounded-full border-2 border-dashed border-white/40 sm:h-[4.5rem] sm:w-[4.5rem]" /><span className="mt-1.5 text-[10px] leading-4 text-emerald-100/85 sm:text-xs">{ROLE_LABELS[slot]} : personne</span></span>}</li>)}</ul>)}</div>
    </div>}
  </section>;
}

/* À la une */

function Spotlight({ items, scope, ranking, onRanking }) {
  const tops = useMemo(() => highlights(items, 6), [items]);
  const tabs = HIGHLIGHTS.filter((tab) => tops[tab.key].length);
  const tab = tabs.find((item) => item.key === ranking) || tabs[0];
  if (!tab) return null;
  const [lead, ...others] = tops[tab.key];
  const form = tab.key === "form";
  const figures = (item) => form ? item.form : item.totals;
  const teamName = (item) => (form && item.form.team) || item.club.name;
  // Le niveau n'est connu que pour l'équipe principale du joueur.
  const level = (item) => scope !== item.competition && teamName(item) === item.club.name && item.competition ? `, ${item.competition.replace("Challenger Pro League", "Challenger")}` : "";
  const value = (item) => form || tab.key === "decisive" ? decisive(figures(item)) : `${item.totals.minutes.toLocaleString("fr-BE")} min`;
  const games = (item) => figures(item).appearances ? count(figures(item).appearances, "match", "matchs") : null;
  return <section aria-labelledby="a-la-une" className="min-w-0 rounded-3xl bg-[#08192d] p-5 text-white sm:p-7">
    <h2 id="a-la-une" className="text-2xl font-black tracking-tight sm:text-3xl">Classements{scope !== "all" && <span className="block text-base font-bold tracking-normal text-slate-300 first-letter:uppercase">{scopeName(scope)}</span>}</h2>
    <Choices label="Classement" options={tabs} value={tab.key} onChange={onRanking} active="bg-white text-[#08192d]" className="mt-4 flex flex-wrap gap-2" />
    <p className="mt-3 text-sm leading-6 text-slate-300">{tab.text}</p>
    <Link href={`/players/${lead.player.id}`} prefetch={false} className={`mt-4 flex min-h-36 gap-4 overflow-hidden rounded-2xl bg-[#b1121d] sm:min-h-44 ${focus}`}>
      <Portrait player={lead.player} className="w-32 text-3xl sm:w-40" />
      <span className="min-w-0 flex-1 self-end py-4 pr-4"><b className="block text-2xl font-black leading-7 tracking-tight">{lead.player.name}</b><span className="mt-1 block text-sm text-rose-100">{teamName(lead)}, {ageText(lead)}</span><span className="mt-3 block text-xl font-black leading-6">{value(lead)}</span>{games(lead) && <span className="block text-sm text-rose-100">en {games(lead)}</span>}</span>
    </Link>
    <ol start={2} className="mt-3 divide-y divide-white/10">{others.map((item, index) => <li key={item.player.id}><Link href={`/players/${item.player.id}`} prefetch={false} className={`flex items-center gap-2.5 rounded-lg py-2.5 ${focus}`}><span className="w-4 shrink-0 text-center text-sm font-bold tabular-nums text-slate-400">{index + 2}</span><Portrait player={item.player} className="h-11 w-11 rounded-full text-xs" /><span className="min-w-0 flex-1"><b className="block truncate text-[15px] sm:text-base">{item.player.name}</b><span className="block truncate text-[13px] text-slate-300 sm:text-sm">{teamName(item)}{level(item)}</span></span><span className="shrink-0 text-right"><b className="block text-sm">{value(item)}</b><span className="block text-xs text-slate-400">{games(item)}</span></span></Link></li>)}</ol>
  </section>;
}

/* Cartes */

function PlayerCard({ item }) {
  const tag = selectionTag(item);
  const { appearances, minutes, goals = 0, assists = 0 } = item.totals;
  const keeper = positionGroup(item.player.position).key === "GK";
  return <Link href={`/players/${item.player.id}`} prefetch={false} className={`group flex min-w-0 flex-col overflow-hidden rounded-xl bg-[#08192d] text-white transition-colors hover:bg-[#0d2340] ${focus}`}>
    <span className="relative flex h-32 items-end justify-end overflow-hidden bg-[#122a4a] sm:h-36">
      <span className="absolute left-3 top-3 leading-none">{item.age ?? item.maxAge ? <><b className="block text-5xl font-black leading-[.85] tracking-tighter">{item.age ?? item.maxAge}</b><span className="mt-1.5 block text-xs text-slate-300">{item.age == null ? "ans max." : "ans"}</span></> : <span className="block w-16 text-xs leading-4 text-slate-300">Âge non communiqué</span>}</span>
      <Portrait player={item.player} className="h-full w-[54%] text-2xl" />
      {tag && <span className={`absolute bottom-0 left-0 max-w-full truncate rounded-tr-lg px-2 py-1 text-[11px] font-bold leading-4 ${tag.tone}`}>{tag.text}</span>}
    </span>
    <span className="flex flex-1 flex-col p-3">
      <b className="block text-[15px] font-black leading-5">{item.player.name}</b>
      <span className="mt-0.5 block text-xs leading-5 text-slate-300">{item.club.name}{item.clubNeedsConfirmation ? " (à confirmer)" : ""}<span className="block text-slate-400">{ROLE_LABELS[item.place?.role] || positionLabel(item.player.position) || "Poste inconnu"}</span></span>
      <span className="mt-auto block pt-3">{minutes > 0
        ? <span className="grid grid-cols-[2fr_3fr] gap-x-2 gap-y-0.5 border-t border-white/10 pt-2"><Figure value={appearances ?? "–"} label={appearances > 1 ? "matchs" : "match"} /><Figure value={minutes.toLocaleString("fr-BE")} label="min" />{!keeper && <><Figure value={goals} label={goals > 1 ? "buts" : "but"} /><Figure value={assists} label={assists > 1 ? "passes" : "passe"} /></>}</span>
        : <span className="block border-t border-white/10 pt-2 text-xs leading-5 text-slate-400">Pas encore joué en club cette saison</span>}</span>
      {item.otherTeam && <span className="mt-1.5 block text-[11px] leading-4 text-slate-400">{item.otherTeam.minutes >= minutes ? "Toutes" : item.otherTeam.minutes.toLocaleString("fr-BE")} avec {item.otherTeam.name}</span>}
    </span>
  </Link>;
}

function Figure({ value, label }) {
  return <span className="whitespace-nowrap text-xs text-slate-400"><b className="text-sm font-black tabular-nums text-white">{value}</b> {label}</span>;
}

// Les derniers buts et passes, limités aux joueurs du championnat choisi.
function LatestDecisive({ data, items }) {
  const [all, setAll] = useState(false);
  const players = new Map(items.filter((item) => !item.otherCountry).map((item) => [item.player.id, item]));
  const rows = (data.latest || []).filter((row) => players.has(row.playerId));
  if (!rows.length) return null;
  return <section aria-labelledby="derniers-buts" className="min-w-0 text-fg">
    <h2 id="derniers-buts" className="text-xl font-black tracking-tight">Derniers buts et passes</h2>
    <ul className="mt-3 divide-y divide-line/15 border-y border-line/15">{rows.slice(0, all ? 30 : 5).map((row) => {
      const { player } = players.get(row.playerId);
      return <li key={`${row.playerId}${row.matchId}`} className="flex items-center gap-3 py-2.5">
        <Portrait player={player} className="h-11 w-11 rounded-full text-xs" />
        <span className="min-w-0 flex-1"><Link href={`/players/${player.id}`} prefetch={false} className={`block truncate font-bold ${focus}`}>{player.name}</Link><Link href={`/matchs/${row.matchId}`} prefetch={false} className={`block truncate text-[13px] text-muted underline decoration-line/30 underline-offset-4 sm:text-sm ${focus}`}>{row.home} {row.score} {row.away}</Link></span>
        <span className="shrink-0 text-right"><b className="block text-sm">{decisive(row)}</b><span className="block text-xs text-muted">{new Date(row.kickoff).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels", weekday: "short", day: "numeric", month: "short" })}</span></span>
      </li>;
    })}</ul>
    {rows.length > 5 && !all && <button type="button" onClick={() => setAll(true)} className={`mt-2 min-h-11 text-sm font-bold underline underline-offset-4 ${focus}`}>Voir les {Math.min(rows.length, 30)} derniers</button>}
  </section>;
}

function NextMatches({ data, items }) {
  const clubIds = new Set(items.map((item) => item.club.id).filter(Boolean));
  const matches = data.matches.filter((match) => clubIds.has(match.home_club_id) || clubIds.has(match.away_club_id)).slice(0, 4);
  if (!matches.length) return null;
  const names = (match) => items.filter((item) => item.club.id && [match.home_club_id, match.away_club_id].includes(item.club.id)).slice(0, 3).map((item) => shortName(item.player.name));
  return <section aria-labelledby="prochains" className="min-w-0 text-fg"><h2 id="prochains" className="text-xl font-black tracking-tight">Leurs prochains matchs</h2><ul className="mt-3 divide-y divide-line/15 border-y border-line/15">{matches.map((match) => <li key={match.id}><Link href={`/matchs/${match.id}`} prefetch={false} className={`grid gap-y-0.5 py-3 ${focus}`}><span className="text-sm text-muted">{new Date(match.kickoff).toLocaleString("fr-BE", { timeZone: "Europe/Brussels", weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span><b>{data.clubs[match.home_club_id]?.name || "Club"} – {data.clubs[match.away_club_id]?.name || "Club"}</b><span className="text-sm text-muted">avec {names(match).join(", ")}</span></Link></li>)}</ul></section>;
}

function Unlisted({ people, teams }) {
  if (!people?.length) return null;
  const groups = ["u21", "u19", "u18", "u17"].map((level) => ({ level, team: teams.find((team) => team.level === level), rows: people.filter((person) => person.level === level) })).filter((group) => group.rows.length);
  return <section aria-labelledby="aussi" className="rounded-2xl border border-line/15 p-5 text-fg"><h2 id="aussi" className="text-xl font-black tracking-tight">Aussi appelés chez les jeunes Diables</h2><p className="mt-1 text-sm leading-6 text-muted">Ils figurent dans la dernière liste de la fédération, mais n’ont pas encore de statistiques chez nous.</p><dl className="mt-4 space-y-3">{groups.map(({ level, team, rows }) => <div key={level} className="gap-4 sm:grid sm:grid-cols-[4rem_1fr]"><dt className="font-black">{team && level !== "u18" ? <Link href={`/diables-rouges?equipe=${encodeURIComponent(team.id)}`} prefetch={false} className="underline underline-offset-4">{LEVELS[level]}</Link> : LEVELS[level]}</dt><dd className="text-sm leading-6">{rows.map((person) => `${person.name}${person.club ? ` (${person.club})` : ""}`).join(", ")}</dd></div>)}</dl></section>;
}

// Réglages de la page, gardés dans l'adresse : on les retrouve en revenant d'une fiche,
// et un lien partagé ouvre la même vue.
const DEFAULTS = { scope: "all", mode: "form", ranking: "form", view: "all", position: "all", selection: "all", sort: "minutes", query: "", limit: 24 };
const PARAMS = { scope: "championnat", mode: "onze", ranking: "classement", view: "groupe", position: "poste", selection: "selection", sort: "tri", query: "recherche", limit: "nombre" };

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
  const { mode, ranking, view, position, selection, sort, query, limit } = settings;
  // Championnat inconnu dans une adresse : toute la page.
  const scope = ["all", "abroad"].includes(settings.scope) || data.prospects.some((item) => item.competition === settings.scope) ? settings.scope : "all";
  const search = useRef(null);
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

  return <main className="space-y-10 pb-12">
    <header>
      <nav aria-label="Pages des joueurs belges" className="mb-5 flex gap-5 text-sm font-bold"><Link href="/belges-a-l-etranger" className={`border-b-2 border-transparent pb-1 text-muted hover:text-fg ${focus}`}>Belges à l’étranger</Link><span aria-current="page" className="border-b-2 border-rose-500 pb-1 text-fg">Espoirs et relève</span></nav>
      <h1 className="text-4xl font-black leading-[1.05] tracking-tight text-fg sm:text-6xl">Espoirs et relève belges</h1>
      <p className="mt-3 max-w-prose text-base leading-7 text-muted">Les Belges de 23 ans et moins qui jouent cette saison, en club ou chez les jeunes Diables.</p>
      {data.prospects.length > 0 && <div className="mt-6"><p id="championnat" className="text-sm font-bold text-fg">Où jouent-ils ?</p><Choices label="Où jouent-ils ?" options={scopes} value={abroad ? "abroad" : scope} onChange={(value) => change({ scope: value })} className="mt-2 flex flex-wrap gap-2" />
        {abroad && <select aria-label="Championnat étranger" value={scope} onChange={(event) => change({ scope: event.target.value })} className={`${field} mt-2 sm:max-w-xs`}><option value="abroad">Tous les championnats étrangers</option><LeagueOptions leagues={foreign} /></select>}
        <button type="button" onClick={() => { search.current?.focus({ preventScroll: true }); document.getElementById("joueurs")?.scrollIntoView({ block: "start" }); }} className={`mt-3 flex min-h-11 items-center gap-2 text-sm font-bold text-fg underline underline-offset-4 ${focus}`}><Search className="h-4 w-4" aria-hidden="true" />Chercher un joueur</button>
      </div>}
    </header>
    {data.loading && <p className="text-sm text-muted">Chargement des joueurs…</p>}
    {!data.loading && data.error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-fg">{data.error}</p>}
    {data.prospects.length > 0 && <>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.15fr_1fr]"><Eleven items={items} scope={scope} mode={mode} onMode={(value) => change({ mode: value, limit })} /><Spotlight items={items} scope={scope} ranking={ranking} onRanking={(value) => change({ ranking: value, limit })} /></div>
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-2"><LatestDecisive data={data} items={items} /><NextMatches data={data} items={items} /></div>
      <section aria-labelledby="joueurs">
        <h2 id="joueurs" className="text-3xl font-black tracking-tight text-fg">Tous les joueurs{scope !== "all" && <span className="block text-lg font-bold tracking-normal text-muted first-letter:uppercase">{scopeName(scope)}</span>}</h2>
        <Choices label="Âge et sélection" options={views} value={view} onChange={(value) => change({ view: value })} className="mt-4 flex flex-wrap gap-2" />
        {viewText && <p className="mt-3 text-sm text-muted">{viewText}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
          <label className="col-span-2 flex min-w-0 items-center gap-2 rounded-lg border border-white/15 bg-[#071527] px-3 text-white lg:col-span-1"><Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /><input ref={search} aria-label="Rechercher un joueur ou un club" placeholder="Chercher un joueur ou un club" value={query} onChange={(event) => change({ query: event.target.value })} className="w-full min-w-0 bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-400" /></label>
          <select aria-label="Championnat" value={scope} onChange={(event) => keepInPlace(event, () => change({ scope: event.target.value }))} className={field}><option value="all">Championnat : tous</option><option value="abroad">À l’étranger</option><LeagueOptions leagues={leagues} /></select>
          <select aria-label="Poste" value={position} onChange={(event) => change({ position: event.target.value })} className={field}><option value="all">Poste : tous</option>{[["GK", "Gardiens"], ["DEF", "Défenseurs"], ["MID", "Milieux"], ["FWD", "Attaquants"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <select aria-label="Sélection" value={selection} onChange={(event) => change({ selection: event.target.value })} className={field}><option value="all">Sélection : toutes</option>{levels.map((level) => <option key={level} value={level}>{LEVELS[level]} du moment</option>)}{data.prospects.some((item) => item.selection?.worldCup) && <option value="worldCup">Mondial U17 2026</option>}</select>
          <select aria-label="Trier" value={sort} onChange={(event) => change({ sort: event.target.value })} className={field}><option value="minutes">Tri : temps de jeu</option><option value="goals">Tri : buts et passes</option><option value="age">Tri : plus jeunes</option></select>
        </div>
        <div className="mt-4 flex min-h-6 flex-wrap items-center justify-between gap-2"><p aria-live="polite" className="text-sm text-muted">{count(filtered.length, "joueur")}</p>{filtering && <button type="button" onClick={reset} className={`text-sm font-bold text-fg underline underline-offset-4 ${focus}`}>Tout afficher</button>}</div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">{filtered.slice(0, limit).map((item) => <PlayerCard key={item.player.id} item={item} />)}</div>
        {!filtered.length && <p className="py-6 text-sm text-muted">Aucun joueur ne correspond. Essayez un autre nom, ou touchez « Tout afficher ».</p>}
        {filtered.length > limit && <button type="button" onClick={() => change({ limit: limit + 24 })} className={`mt-5 w-full rounded-lg bg-[#122a4a] px-5 py-3 text-sm font-bold text-white hover:bg-[#1a3a63] sm:w-auto ${focus}`}>Afficher 24 joueurs de plus</button>}
      </section>
      <Unlisted people={data.unlisted} teams={data.teams || []} />
      {children}
      <p className="max-w-prose text-xs leading-5 text-muted">« Passes » : passes décisives. Les minutes comptent les matchs avec le club et sa réserve{data.generatedAt ? `, jusqu’au ${day(data.generatedAt)}` : ""}. Les matchs de catégories d’âge en club n’en font pas partie. Le onze des 30 derniers jours classe par temps de jeu, un but ou une passe décisive valant une heure ; les deuxièmes divisions et la réserve comptent un peu moins. Celui de la saison ne regarde que les minutes avec l’équipe indiquée. Pour y figurer, il faut au moins deux titularisations récentes au même poste.</p>
    </>}
  </main>;
}
