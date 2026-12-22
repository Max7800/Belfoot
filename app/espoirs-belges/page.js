"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarDays, Search, Sparkles, Users } from "lucide-react";
import { followSharedJson } from "@/lib/sharedPublicJson";
import { positionGroup, positionLabel } from "@/lib/positions";
import { searchText } from "@/lib/abroadExperience";
import { PROSPECT_VIEWS, highlights, inView, involvement } from "@/lib/prospectViews";

const selectStyle = "w-full min-w-0 rounded-xl border border-white/10 bg-[#071527] px-3 py-2.5 text-sm text-white";
function Photo({ player }) {
  const initials = (player.name || "BF").split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  return <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-red-900/50 to-slate-700 font-black text-white"><span>{initials}</span>{player.photo_url && <img src={player.photo_url} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(event) => event.currentTarget.remove()} />}</span>;
}
const LEVELS = { senior: "Diables Rouges", u21: "U21", u19: "U19", u18: "U18", u17: "U17" };
const shortDate = (value) => new Date(value).toLocaleDateString("fr-BE", { timeZone: "Europe/Brussels", day: "numeric", month: "short" });
const plural = (count, word, words = `${word}s`) => `${count.toLocaleString("fr-BE")} ${count > 1 ? words : word}`;

// « Déjà repris » : effectif de jeunes connu, mais absent de la dernière liste officielle.
function SelectionBadges({ selection, otherCountry, otherYouth }) {
  if (!selection?.level && !selection?.worldCup && !otherCountry && !otherYouth) return null;
  const badge = "rounded-md px-1.5 py-0.5 text-[10px] font-bold";
  return <span className="mt-1.5 flex flex-wrap gap-1">
    {selection?.level && <span className={`${badge} ${selection.current ? "bg-amber-300/15 text-amber-200" : "bg-white/10 text-slate-300"}`}>{selection.current ? LEVELS[selection.level] : `Déjà repris en ${LEVELS[selection.level]}`}</span>}
    {selection?.worldCup && <span className={`${badge} bg-rose-400/15 text-rose-200`}>Mondial U17 2026</span>}
    {otherCountry && <span className={`${badge} bg-sky-300/15 text-sky-200`}>A choisi : {otherCountry}</span>}
    {otherYouth && !selection?.current && <span className={`${badge} bg-white/10 text-slate-300`}>Passé par : {otherYouth}</span>}
  </span>;
}

function seasonLine({ appearances = 0, minutes = 0, goals = 0, assists = 0 }) {
  if (!minutes) return "Pas encore de minute en club cette saison";
  return [appearances > 0 && plural(appearances, "match", "matchs"), `${minutes.toLocaleString("fr-BE")} min`, goals > 0 && plural(goals, "but"), assists > 0 && plural(assists, "passe")].filter(Boolean).join(" · ");
}

const ageLabel = ({ age, maxAge }) => age !== null ? `${age} ans` : maxAge ? `${maxAge} ans ou moins` : "Âge non communiqué";

function formLine({ appearances, goals, assists }) {
  return `30 derniers jours : ${[plural(appearances, "match", "matchs"), goals > 0 && plural(goals, "but"), assists > 0 && plural(assists, "passe")].filter(Boolean).join(" · ")}`;
}

function ProspectCard({ item, showForm = false }) {
  return <Link href={`/players/${item.player.id}`} prefetch={false} className="group flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-[#071527]/80 p-3 transition hover:border-red-400/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-400"><Photo player={item.player} /><span className="min-w-0 flex-1">
    <b className="block truncate text-sm text-white group-hover:text-rose-200">{item.player.name}</b>
    <span className="mt-1 block truncate text-xs text-slate-300">{item.club.name}{item.competition ? ` · ${item.competition}` : ""}</span>
    {item.clubNeedsConfirmation && <span className="mt-1 block text-[10px] text-amber-200">Club à confirmer</span>}
    <span className="mt-1 block text-xs text-slate-400">{ageLabel(item)} · {positionLabel(item.player.position) || "Poste non renseigné"}</span>
    {showForm && item.form && <span className="mt-1 block text-xs font-bold text-emerald-300">{formLine(item.form)}</span>}
    <span className="mt-1 block text-xs text-rose-200">{seasonLine(item.totals)}</span>
    {item.otherTeam && <span className="mt-0.5 block text-[11px] text-slate-400">{item.otherTeam.minutes >= item.totals.minutes ? "avec" : `dont ${item.otherTeam.minutes.toLocaleString("fr-BE")} min avec`} {item.otherTeam.name}</span>}
    {item.lastMatch && <span className="mt-0.5 block text-[11px] text-slate-400">Dernier match : {shortDate(item.lastMatch.kickoff)}, {item.lastMatch.minutes} min</span>}
    <SelectionBadges selection={item.selection} otherCountry={item.otherCountry} otherYouth={item.otherYouth} />
  </span><ArrowRight className="h-4 w-4 shrink-0 text-slate-400" /></Link>;
}
function Box({ title, icon: Icon, children, className = "" }) {
  return <section className={`flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#08192d] text-white ${className}`}><h2 className="flex items-center gap-2 border-b border-white/10 px-4 py-3 text-lg font-black"><Icon className="h-5 w-5 text-rose-400" />{title}</h2><div className="flex-1 p-3 sm:p-4">{children}</div></section>;
}

const HIGHLIGHTS = [
  { key: "form", label: "En forme", text: "Buts et passes décisives en club sur les 30 derniers jours." },
  { key: "minutes", label: "Temps de jeu", text: "Le plus de minutes en club cette saison, réserve comprise." },
  { key: "decisive", label: "Décisifs", text: "Le plus de buts et de passes décisives cette saison." },
  { key: "gems", label: "Pépites", text: "Les 18 ans et moins qui jouent le plus." },
];

function Tabs({ label, tabs, value, onChange }) {
  return <div role="group" aria-label={label} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">{tabs.map((tab) => <button key={tab.key} type="button" aria-pressed={value === tab.key} onClick={() => onChange(tab.key)} className={`shrink-0 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-bold transition ${value === tab.key ? "border-red-400/60 bg-red-500/20 text-white" : "border-white/10 bg-[#071527] text-slate-300 hover:border-red-400/50"}`}>{tab.label}{tab.count !== undefined && <span className="ml-1.5 text-slate-400">{tab.count}</span>}</button>)}</div>;
}

export default function BelgianProspectsPage() {
  const [data, setData] = useState({ prospects: [], matches: [], clubs: {}, loading: true, error: "" });
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState("all");
  const [view, setView] = useState("all");
  const [highlight, setHighlight] = useState("form");
  const [competition, setCompetition] = useState("all");
  const [minutes, setMinutes] = useState("all");
  const [selection, setSelection] = useState("all");
  const [sort, setSort] = useState("minutes");
  const [limit, setLimit] = useState(24);
  // Un seul calcul, partagé par tous les visiteurs (lib/sharedProspects.js).
  useEffect(() => followSharedJson("/api/public/espoirs", {
    onData: (payload) => setData({ ...payload, loading: false, error: "" }),
    onError: () => setData((state) => ({ ...state, loading: false, error: "Les données sont momentanément indisponibles." })),
  }), []);
  useEffect(() => { setLimit(24); }, [query, position, competition, minutes, view, selection, sort]);
  const leagues = useMemo(() => [...new Set(data.prospects.map((item) => item.competition).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [data.prospects]);
  const filtered = data.prospects.filter((item) => {
    const text = searchText(`${item.player.name} ${item.club.name}`);
    return text.includes(searchText(query)) && inView(item, view) && (selection === "all" || (selection === "worldCup" ? item.selection?.worldCup : item.selection?.current && item.selection.level === selection)) && (position === "all" || positionGroup(item.player.position).key === position) && (competition === "all" || item.competition === competition) && (minutes === "all" || item.totals.minutes >= Number(minutes));
  }).sort((a, b) => (sort === "goals" ? involvement(b.totals) - involvement(a.totals) : sort === "age" ? (a.age ?? a.maxAge ?? 99) - (b.age ?? b.maxAge ?? 99) : 0) || b.totals.minutes - a.totals.minutes);
  const tops = useMemo(() => highlights(data.prospects), [data.prospects]);
  const highlightTabs = HIGHLIGHTS.filter((tab) => tops[tab.key].length);
  const shown = highlightTabs.find((tab) => tab.key === highlight) || highlightTabs[0];
  const viewTabs = PROSPECT_VIEWS.map((tab) => ({ ...tab, count: data.prospects.filter((item) => inView(item, tab.key)).length })).filter((tab) => tab.key === "all" || tab.count);
  const levels = ["u21", "u19", "u18", "u17"].filter((level) => data.prospects.some((item) => item.selection?.current && item.selection.level === level));
  const filtering = query || view !== "all" || position !== "all" || competition !== "all" || minutes !== "all" || selection !== "all";
  return <main className="space-y-6 pb-12">
    <nav aria-label="Pages des joueurs belges" className="flex flex-wrap gap-2"><Link href="/belges-a-l-etranger" className="rounded-xl border border-white/10 bg-[#08192d] px-4 py-2 text-sm font-bold text-slate-200 hover:border-red-400/50">Belges à l’étranger</Link><span aria-current="page" className="rounded-xl border border-red-400/50 bg-[#2a1426] px-4 py-2 text-sm font-bold text-white">Espoirs & relève</span></nav>
    <header className="relative flex text-white flex-wrap items-end justify-between gap-5 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#11233d] via-[#08192d] to-[#170f22] px-5 py-6 shadow-[0_24px_70px_-45px_rgba(0,0,0,0.9)] sm:px-8 sm:py-8"><div><p className="text-xs font-black uppercase tracking-[.18em] text-rose-400">Belfoot · Les joueurs à suivre</p><h1 className="mt-2 border-l-4 border-red-500 pl-4 text-3xl font-black sm:text-5xl">Espoirs & relève</h1><p className="mt-3 text-sm text-slate-300">Les Belges de 23 ans et moins, en Belgique et à l’étranger.</p></div><div className="flex gap-6 rounded-2xl border border-white/10 bg-[#08192d] px-6 py-4 text-center"><div><b className="block text-xl">{data.loading || data.error ? "—" : data.prospects.length}</b><span className="text-xs text-slate-400">joueurs repérés</span></div><div><b className="block text-xl">{data.loading || data.error ? "—" : data.prospects.filter((item) => item.selection?.current).length}</b><span className="text-xs text-slate-400">en sélection</span></div></div></header>
    {data.loading && <div className="rounded-xl bg-surface p-8 text-sm text-muted">Chargement des joueurs…</div>}
    {!data.loading && data.error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{data.error}</p>}
    {!data.loading && !data.error && <>
      <p className="text-xs leading-5 text-muted">Sont repris : les joueurs ayant joué au moins une minute avec leur club ou sa réserve cette saison, et ceux des sélections belges de jeunes. Couverture partielle : les matchs de catégories d’âge en club ne sont pas comptés, et certaines dates de naissance ne sont pas connues.</p>
      {shown && <Box title="À la une" icon={Sparkles}><Tabs label="Mises en avant" tabs={highlightTabs} value={shown.key} onChange={setHighlight} /><p className="mb-3 mt-2 text-xs text-slate-400">{shown.text}</p><div className="grid grid-cols-1 gap-2 lg:grid-cols-3">{tops[shown.key].map((item) => <ProspectCard key={item.player.id} item={item} showForm={shown.key === "form"} />)}</div></Box>}
      <Box title="Prochains matchs" icon={CalendarDays}><p className="mb-3 text-xs text-slate-400">Leurs clubs jouent : présence des joueurs non garantie.</p><div className="grid grid-cols-1 gap-2 lg:grid-cols-3">{data.matches.length ? data.matches.slice(0, 3).map((match) => <Link key={match.id} href={`/matchs/${match.id}`} className="block rounded-xl border border-white/10 p-3 hover:border-red-400/50"><b className="block text-sm">{data.clubs[match.home_club_id]?.name || "Club"} – {data.clubs[match.away_club_id]?.name || "Club"}</b><span className="mt-1 block text-xs text-slate-400">{new Date(match.kickoff).toLocaleString("fr-BE", { timeZone: "Europe/Brussels", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span><span className="mt-1 block text-xs text-rose-200">{data.prospects.filter((item) => item.club.id === match.home_club_id || item.club.id === match.away_club_id).slice(0, 3).map((item) => item.player.name).join(" · ")}</span></Link>) : <p className="text-sm text-slate-400">{"Aucun prochain match connu."}</p>}</div></Box>
      {data.teams?.length > 0 && <nav aria-label="Sélections belges de jeunes" className="flex flex-wrap items-center gap-2"><span className="text-xs font-bold text-muted">Sélections de jeunes</span>{["u21", "u19", "u17"].map((level) => data.teams.find((team) => team.level === level)).filter(Boolean).map((team) => <Link key={team.id} href={`/diables-rouges?equipe=${encodeURIComponent(team.id)}`} prefetch={false} className="rounded-xl border border-white/10 bg-[#08192d] px-3 py-2 text-xs font-bold text-white hover:border-amber-300/50">{LEVELS[team.level]}</Link>)}</nav>}
      <Box title="Joueurs à suivre" icon={Users}><Tabs label="Catégories" tabs={viewTabs} value={view} onChange={setView} /><p className="mb-3 mt-2 text-xs text-slate-400">{PROSPECT_VIEWS.find((tab) => tab.key === view).text}</p><div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-6"><label className="col-span-2 flex lg:col-span-1 items-center gap-2 rounded-xl border border-white/10 bg-[#071527] px-3"><Search className="h-4 w-4 text-slate-400" /><input aria-label="Rechercher un joueur ou un club" placeholder="Joueur ou club…" value={query} onChange={(event) => setQuery(event.target.value)} className="w-full bg-transparent py-2.5 text-sm outline-none" /></label><select aria-label="Sélection" value={selection} onChange={(event) => setSelection(event.target.value)} className={selectStyle}><option value="all">Toutes les sélections</option>{levels.map((level) => <option key={level} value={level}>{LEVELS[level]} actuels</option>)}{data.prospects.some((item) => item.selection?.worldCup) && <option value="worldCup">Mondial U17 2026</option>}</select><select aria-label="Poste" value={position} onChange={(event) => setPosition(event.target.value)} className={selectStyle}><option value="all">Tous les postes</option>{[["GK", "Gardiens"], ["DEF", "Défenseurs"], ["MID", "Milieux"], ["FWD", "Attaquants"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><select aria-label="Championnat" value={competition} onChange={(event) => setCompetition(event.target.value)} className={selectStyle}><option value="all">Tous les championnats</option>{leagues.map((league) => <option key={league}>{league}</option>)}</select><select aria-label="Minutes minimum" value={minutes} onChange={(event) => setMinutes(event.target.value)} className={selectStyle}><option value="all">Toutes les minutes</option><option value="1">Au moins 1 minute</option><option value="500">Au moins 500 minutes</option><option value="1000">Au moins 1 000 minutes</option></select><select aria-label="Trier" value={sort} onChange={(event) => setSort(event.target.value)} className={`${selectStyle} col-span-2 lg:col-span-1`}><option value="minutes">Tri : temps de jeu</option><option value="goals">Tri : buts et passes</option><option value="age">Tri : les plus jeunes</option></select></div><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p aria-live="polite" className="text-xs text-slate-400">{filtered.length} joueur{filtered.length === 1 ? "" : "s"} · données de saison disponibles, parfois partielles</p>{filtering && <button type="button" onClick={() => { setQuery(""); setView("all"); setPosition("all"); setCompetition("all"); setMinutes("all"); setSelection("all"); }} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-red-400/50 hover:text-white">Effacer les filtres</button>}</div><div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{filtered.slice(0, limit).map((item) => <ProspectCard key={item.player.id} item={item} />)}</div>{!filtered.length && <p className="py-4 text-sm text-slate-400">Aucun joueur ne correspond à ces critères.</p>}{filtered.length > limit && <button type="button" onClick={() => setLimit((value) => value + 24)} className="mt-4 rounded-xl border border-white/15 px-4 py-2 text-sm font-bold hover:border-red-400/50">Voir plus de joueurs</button>}</Box>
    </>}
  </main>;
}
