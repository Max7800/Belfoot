"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { followSharedJson } from "@/lib/sharedPublicJson";
import { positionGroup, positionLabel } from "@/lib/positions";
import { ROLE_LABELS } from "@/lib/pitchRole";
import { searchText } from "@/lib/abroadExperience";
import { PROSPECT_VIEWS, bestEleven, highlights, inView, involvement } from "@/lib/prospectViews";

const LEVELS = { senior: "Diables Rouges", u21: "U21", u19: "U19", u18: "U18", u17: "U17" };
const HIGHLIGHTS = [
  { key: "form", label: "En forme", text: "Le plus de buts et de passes décisives en club ces 30 derniers jours." },
  { key: "decisive", label: "Décisifs", text: "Le plus de buts et de passes décisives depuis le début de la saison." },
  { key: "gems", label: "Pépites", text: "Les 18 ans et moins qui jouent le plus." },
  { key: "minutes", label: "Indispensables", text: "Ceux qui ont le plus joué cette saison." },
];
const EMPTY = { prospects: [], matches: [], clubs: {}, teams: [], unlisted: [] };
const field = "w-full min-w-0 rounded-lg border border-white/15 bg-[#071527] px-3 py-2.5 text-sm text-white";
const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400";

const count = (value, word, words = `${word}s`) => `${value.toLocaleString("fr-BE")} ${value > 1 ? words : word}`;
const day = (value) => new Date(value).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "long" });
const ageText = ({ age, maxAge }) => age != null ? `${age} ans` : maxAge ? `${maxAge} ans ou moins` : "Âge non communiqué";
// Nom de famille seul, pour les petites places : « M. Delorge-Knieper » → « Delorge-Knieper ».
const shortName = (name) => String(name || "").split(/\s+/).slice(1).join(" ") || name;
const decisive = ({ goals = 0, assists = 0 }) => [goals > 0 && count(goals, "but"), assists > 0 && count(assists, "passe décisive", "passes décisives")].filter(Boolean).join(" et ");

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

/* Le onze de la relève */

const PITCH_LINES = "pointer-events-none absolute border-white/25";

function Eleven({ lines }) {
  const shown = [...lines].reverse();
  return <section aria-labelledby="onze-releve" className="overflow-hidden rounded-3xl bg-[#0f4a37] text-white">
    <div className="px-5 pt-5 sm:px-7 sm:pt-7">
      <h2 id="onze-releve" className="text-2xl font-black tracking-tight sm:text-3xl">Le onze de la relève</h2>
      <p className="mt-1 max-w-prose text-sm leading-6 text-emerald-100/85">Ceux qui jouent et qui pèsent ces 30 derniers jours, chacun au poste qu’il occupe en club.</p>
    </div>
    <div className="relative mt-4 px-2 pb-6 pt-7 sm:px-6">
      <span aria-hidden="true" className={`${PITCH_LINES} inset-x-2 sm:inset-x-4 bottom-4 top-2 rounded-sm border-2`} />
      <span aria-hidden="true" className={`${PITCH_LINES} inset-x-2 sm:inset-x-4 top-1/2 border-t-2`} />
      <span aria-hidden="true" className={`${PITCH_LINES} left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2`} />
      <span aria-hidden="true" className={`${PITCH_LINES} bottom-4 left-1/2 h-16 w-44 -translate-x-1/2 border-2 border-b-0`} />
      <span aria-hidden="true" className={`${PITCH_LINES} left-1/2 top-2 h-16 w-44 -translate-x-1/2 border-2 border-t-0`} />
      <div className="relative space-y-5 sm:space-y-6">{shown.map((line) => <ul key={line.map(({ slot }) => slot).join()} className="flex justify-around gap-1">{line.map(({ slot, item }) => <li key={item.player.id} className={`min-w-0 flex-1 ${/^[LR]B$/.test(slot) ? "-mt-3 sm:-mt-5" : /^[LR]W$/.test(slot) ? "mt-3 sm:mt-5" : ""}`}>
        <Link href={`/players/${item.player.id}`} prefetch={false} className={`mx-auto flex max-w-[7.5rem] sm:max-w-[9.5rem] flex-col items-center rounded-lg text-center ${focus}`}>
          <Portrait player={item.player} className="h-14 w-14 rounded-full text-sm ring-2 ring-white/80 sm:h-[4.5rem] sm:w-[4.5rem]" />
          <b className="mt-1.5 max-w-full truncate rounded bg-[#0a2f24] px-1.5 text-[11px] leading-5 sm:text-sm sm:leading-6">{shortName(item.player.name)}</b>
          <span className="max-w-full truncate text-[10px] text-emerald-100/85 sm:text-xs">{item.form.team || item.club.name}</span><span className="sr-only">, {ROLE_LABELS[slot]}</span>
        </Link>
      </li>)}</ul>)}</div>
    </div>
  </section>;
}

/* À la une */

function Spotlight({ tops }) {
  const tabs = HIGHLIGHTS.filter((tab) => tops[tab.key].length);
  const [key, setKey] = useState("form");
  const tab = tabs.find((item) => item.key === key) || tabs[0];
  if (!tab) return null;
  const [lead, ...others] = tops[tab.key];
  const figures = (item) => tab.key === "form" ? item.form : item.totals;
  const teamName = (item) => (tab.key === "form" && item.form.team) || item.club.name;
  const line = (item) => tab.key === "form" || tab.key === "decisive"
    ? `${decisive(figures(item))} en ${count(figures(item).appearances || 0, "match", "matchs")}`
    : `${count(item.totals.minutes, "minute")}${item.totals.appearances ? ` en ${count(item.totals.appearances, "match", "matchs")}` : ""}`;
  return <section aria-labelledby="a-la-une" className="flex flex-col rounded-3xl bg-[#08192d] p-5 text-white sm:p-7">
    <h2 id="a-la-une" className="text-2xl font-black tracking-tight sm:text-3xl">À la une</h2>
    <div role="group" aria-label="Changer de classement" className="mt-3 flex flex-wrap gap-x-5 gap-y-2">{tabs.map((item) => <button key={item.key} type="button" aria-pressed={item.key === tab.key} onClick={() => setKey(item.key)} className={`border-b-2 pb-1 text-sm font-bold ${focus} ${item.key === tab.key ? "border-rose-500 text-white" : "border-transparent text-slate-400 hover:text-white"}`}>{item.label}</button>)}</div>
    <p className="mt-3 text-sm leading-6 text-slate-300">{tab.text}</p>
    <Link href={`/players/${lead.player.id}`} prefetch={false} className={`mt-4 flex min-h-36 gap-4 overflow-hidden rounded-2xl bg-[#b1121d] sm:min-h-44 ${focus}`}>
      <Portrait player={lead.player} className="w-32 text-3xl sm:w-40" />
      <span className="min-w-0 flex-1 self-end py-4 pr-4"><b className="block text-2xl font-black leading-7 tracking-tight">{lead.player.name}</b><span className="mt-1 block text-sm text-rose-100">{teamName(lead)}, {ageText(lead)}</span><span className="mt-3 block text-base font-bold leading-6">{line(lead)}</span></span>
    </Link>
    <ul className="mt-3 flex-1 divide-y divide-white/10">{others.map((item) => <li key={item.player.id}><Link href={`/players/${item.player.id}`} prefetch={false} className={`flex items-center gap-3 rounded-lg py-3 ${focus}`}><Portrait player={item.player} className="h-12 w-12 rounded-full text-xs" /><span className="min-w-0"><b className="block truncate">{item.player.name}</b><span className="block text-sm text-slate-300">{teamName(item)}, {line(item)}</span></span></Link></li>)}</ul>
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
        ? <span className="flex justify-between gap-1 border-t border-white/10 pt-2"><Figure value={appearances ?? "–"} label={appearances > 1 ? "matchs" : "match"} /><Figure value={minutes.toLocaleString("fr-BE")} label="min" />{keeper ? <Figure value={item.lastMatch ? `${item.lastMatch.minutes}'` : "–"} label="dernier" /> : <Figure value={goals + assists} label={goals + assists > 1 ? "buts/passes" : "but/passe"} />}</span>
        : <span className="block border-t border-white/10 pt-2 text-xs leading-5 text-slate-400">Pas encore joué en club cette saison</span>}</span>
      {item.otherTeam && <span className="mt-1.5 block text-[11px] leading-4 text-slate-400">{item.otherTeam.minutes >= minutes ? "Toutes" : item.otherTeam.minutes.toLocaleString("fr-BE")} avec {item.otherTeam.name}</span>}
    </span>
  </Link>;
}

function Figure({ value, label }) {
  return <span className="min-w-0"><b className="block text-base font-black tabular-nums leading-5">{value}</b><span className="block text-[10px] text-slate-400">{label}</span></span>;
}

function NextMatches({ data }) {
  if (!data.matches.length) return null;
  const names = (match) => data.prospects.filter((item) => item.club.id && [match.home_club_id, match.away_club_id].includes(item.club.id)).slice(0, 3).map((item) => shortName(item.player.name));
  return <section aria-labelledby="prochains" className="text-fg"><h2 id="prochains" className="text-xl font-black tracking-tight">Leurs prochains matchs</h2><ul className="mt-3 divide-y divide-line/15 border-y border-line/15">{data.matches.slice(0, 4).map((match) => <li key={match.id}><Link href={`/matchs/${match.id}`} prefetch={false} className={`grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[13rem_1fr_auto] ${focus}`}><span className="text-sm text-muted">{new Date(match.kickoff).toLocaleString("fr-BE", { timeZone: "Europe/Brussels", weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span><b>{data.clubs[match.home_club_id]?.name || "Club"} – {data.clubs[match.away_club_id]?.name || "Club"}</b><span className="text-sm text-muted">avec {names(match).join(", ")}</span></Link></li>)}</ul></section>;
}

function Unlisted({ people, teams }) {
  if (!people?.length) return null;
  const groups = ["u21", "u19", "u18", "u17"].map((level) => ({ level, team: teams.find((team) => team.level === level), rows: people.filter((person) => person.level === level) })).filter((group) => group.rows.length);
  return <section aria-labelledby="aussi" className="rounded-2xl border border-line/15 p-5 text-fg"><h2 id="aussi" className="text-xl font-black tracking-tight">Aussi appelés chez les jeunes Diables</h2><p className="mt-1 text-sm leading-6 text-muted">Ils figurent dans la dernière liste de la fédération, mais n’ont pas encore de statistiques chez nous.</p><dl className="mt-4 space-y-3">{groups.map(({ level, team, rows }) => <div key={level} className="gap-4 sm:grid sm:grid-cols-[4rem_1fr]"><dt className="font-black">{team && level !== "u18" ? <Link href={`/diables-rouges?equipe=${encodeURIComponent(team.id)}`} prefetch={false} className="underline underline-offset-4">{LEVELS[level]}</Link> : LEVELS[level]}</dt><dd className="text-sm leading-6">{rows.map((person) => `${person.name}${person.club ? ` (${person.club})` : ""}`).join(", ")}</dd></div>)}</dl></section>;
}

export default function ProspectsExplorer({ initial = null, children = null }) {
  const [data, setData] = useState({ ...EMPTY, ...(initial || {}), loading: !initial, error: "" });
  const [query, setQuery] = useState("");
  const [view, setView] = useState("all");
  const [position, setPosition] = useState("all");
  const [competition, setCompetition] = useState("all");
  const [selection, setSelection] = useState("all");
  const [sort, setSort] = useState("minutes");
  const [limit, setLimit] = useState(24);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Un seul calcul, partagé par tous les visiteurs (lib/sharedProspects.js).
  useEffect(() => followSharedJson("/api/public/espoirs", {
    onData: (payload) => setData({ ...EMPTY, ...payload, loading: false, error: "" }),
    onError: () => setData((state) => ({ ...state, loading: false, error: state.prospects.length ? "" : "Les joueurs n’ont pas pu être chargés. Rechargez la page dans un instant." })),
  }), []);
  useEffect(() => { setLimit(24); }, [query, view, position, competition, selection, sort]);

  const eleven = useMemo(() => bestEleven(data.prospects), [data.prospects]);
  const tops = useMemo(() => highlights(data.prospects, 5), [data.prospects]);
  const leagues = useMemo(() => [...new Set(data.prospects.map((item) => item.competition).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [data.prospects]);
  const views = PROSPECT_VIEWS.map((tab) => ({ ...tab, count: data.prospects.filter((item) => inView(item, tab.key)).length })).filter((tab) => tab.key === "all" || tab.count);
  const levels = ["u21", "u19", "u18", "u17"].filter((level) => data.prospects.some((item) => item.selection?.current && item.selection.level === level));
  const filtered = data.prospects.filter((item) => searchText(`${item.player.name} ${item.club.name}`).includes(searchText(query)) && inView(item, view)
    && (selection === "all" || (selection === "worldCup" ? item.selection?.worldCup : item.selection?.current && item.selection.level === selection))
    && (position === "all" || positionGroup(item.player.position).key === position) && (competition === "all" || item.competition === competition))
    .sort((a, b) => (sort === "goals" ? involvement(b.totals) - involvement(a.totals) : sort === "age" ? (a.age ?? a.maxAge ?? 99) - (b.age ?? b.maxAge ?? 99) : 0) || b.totals.minutes - a.totals.minutes);
  const active = [position, competition, selection].filter((value) => value !== "all").length;
  const current = PROSPECT_VIEWS.find((tab) => tab.key === view);
  const reset = () => { setQuery(""); setView("all"); setPosition("all"); setCompetition("all"); setSelection("all"); };

  return <main className="space-y-10 pb-12">
    <header>
      <nav aria-label="Pages des joueurs belges" className="mb-5 flex gap-5 text-sm font-bold"><Link href="/belges-a-l-etranger" className={`border-b-2 border-transparent pb-1 text-muted hover:text-fg ${focus}`}>Belges à l’étranger</Link><span aria-current="page" className="border-b-2 border-rose-500 pb-1 text-fg">Espoirs et relève</span></nav>
      <h1 className="text-4xl font-black leading-[1.05] tracking-tight text-fg sm:text-6xl">Espoirs et relève</h1>
      <p className="mt-3 max-w-prose text-base leading-7 text-muted">{data.prospects.length ? `${data.prospects.length} Belges de 23 ans et moins ont déjà joué cette saison ou portent le maillot des jeunes Diables.` : "Les Belges de 23 ans et moins, en Belgique et à l’étranger."}</p>
    </header>
    {data.loading && <p className="text-sm text-muted">Chargement des joueurs…</p>}
    {!data.loading && data.error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-fg">{data.error}</p>}
    {data.prospects.length > 0 && <>
      <div className="grid items-stretch gap-5 lg:grid-cols-[1.15fr_1fr]">{eleven && <Eleven lines={eleven} />}<Spotlight tops={tops} /></div>
      <NextMatches data={data} />
      <section aria-labelledby="joueurs">
        <h2 id="joueurs" className="text-3xl font-black tracking-tight text-fg">Tous les joueurs</h2>
        <div role="group" aria-label="Catégories" className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-2">{views.map((tab) => <button key={tab.key} type="button" aria-pressed={view === tab.key} onClick={() => setView(tab.key)} className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold ${focus} ${view === tab.key ? "bg-[#b1121d] text-white" : "bg-[#122a4a] text-slate-200 hover:bg-[#1a3a63]"}`}>{tab.label} <span className="font-normal opacity-75">{tab.count}</span></button>)}</div>
        <p className="mt-2 text-sm text-muted">{current.text}</p>
        <div className="mt-4 flex gap-2"><label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/15 bg-[#071527] px-3 text-white"><Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" /><input aria-label="Rechercher un joueur ou un club" placeholder="Chercher un joueur ou un club" value={query} onChange={(event) => setQuery(event.target.value)} className="w-full min-w-0 bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-400" /></label><button type="button" aria-expanded={filtersOpen} aria-controls="filtres" onClick={() => setFiltersOpen((open) => !open)} className={`flex shrink-0 items-center gap-2 rounded-lg bg-[#122a4a] px-4 text-sm font-bold text-white ${focus}`}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Filtres{active > 0 && ` (${active})`}</button></div>
        {filtersOpen && <div id="filtres" className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <select aria-label="Poste" value={position} onChange={(event) => setPosition(event.target.value)} className={field}><option value="all">Tous les postes</option>{[["GK", "Gardiens"], ["DEF", "Défenseurs"], ["MID", "Milieux"], ["FWD", "Attaquants"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <select aria-label="Sélection" value={selection} onChange={(event) => setSelection(event.target.value)} className={field}><option value="all">Toutes les sélections</option>{levels.map((level) => <option key={level} value={level}>{LEVELS[level]} du moment</option>)}{data.prospects.some((item) => item.selection?.worldCup) && <option value="worldCup">Mondial U17 2026</option>}</select>
          <select aria-label="Championnat" value={competition} onChange={(event) => setCompetition(event.target.value)} className={field}><option value="all">Tous les championnats</option>{leagues.map((league) => <option key={league}>{league}</option>)}</select>
          <select aria-label="Trier" value={sort} onChange={(event) => setSort(event.target.value)} className={field}><option value="minutes">Les plus utilisés</option><option value="goals">Les plus décisifs</option><option value="age">Les plus jeunes</option></select>
        </div>}
        <div className="mt-5 flex min-h-6 flex-wrap items-center justify-between gap-2"><p aria-live="polite" className="text-sm text-muted">{count(filtered.length, "joueur")}</p>{(active > 0 || query || view !== "all") && <button type="button" onClick={reset} className={`text-sm font-bold text-fg underline underline-offset-4 ${focus}`}>Effacer les filtres</button>}</div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">{filtered.slice(0, limit).map((item) => <PlayerCard key={item.player.id} item={item} />)}</div>
        {!filtered.length && <p className="py-6 text-sm text-muted">Aucun joueur ne correspond. Essayez un autre nom ou effacez les filtres.</p>}
        {filtered.length > limit && <button type="button" onClick={() => setLimit((value) => value + 24)} className={`mt-5 w-full rounded-lg bg-[#122a4a] px-5 py-3 text-sm font-bold text-white hover:bg-[#1a3a63] sm:w-auto ${focus}`}>Afficher 24 joueurs de plus</button>}
      </section>
      <Unlisted people={data.unlisted} teams={data.teams || []} />
      {children}
      <p className="max-w-prose text-xs leading-5 text-muted">Les minutes comptent les matchs avec le club et sa réserve{data.generatedAt ? `, jusqu’au ${day(data.generatedAt)}` : ""}. Les matchs de catégories d’âge en club n’en font pas partie. Dans le onze, un but ou une passe décisive vaut une heure de jeu, et les deuxièmes divisions comptent un peu moins.</p>
    </>}
  </main>;
}
