"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarDays, Search, Sparkles, TrendingUp, Users } from "lucide-react";
import { loadBelgianProspects } from "@/lib/belgianProspects";
import { positionGroup, positionLabel } from "@/lib/positions";
import { supabase } from "@/lib/supabaseClient";
import { searchText } from "@/lib/abroadExperience";

const selectStyle = "w-full rounded-xl border border-white/10 bg-[#071527] px-3 py-2.5 text-sm text-white";
function Photo({ player }) {
  const initials = (player.name || "BF").split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  return <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-red-900/50 to-slate-700 font-black text-white"><span>{initials}</span>{player.photo_url && <img src={player.photo_url} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(event) => event.currentTarget.remove()} />}</span>;
}
function ProspectCard({ item }) {
  return <Link href={`/players/${item.player.id}`} prefetch={false} className="group flex items-center gap-3 rounded-xl border border-white/10 bg-[#071527]/80 p-3 transition hover:border-red-400/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-400"><Photo player={item.player} /><span className="min-w-0 flex-1"><b className="block truncate text-sm text-white group-hover:text-rose-200">{item.player.name}</b><span className="mt-1 block truncate text-xs text-slate-300">{item.club.name}{item.competition ? ` · ${item.competition}` : ""}</span>{item.otherColors && <span className="mt-1 block text-[10px] font-bold text-amber-200">Sélection : {item.nationalTeam}</span>}{item.clubNeedsConfirmation && <span className="mt-1 block text-[10px] text-amber-200">Club à confirmer</span>}<span className="mt-1 block text-xs text-slate-400">{item.age} ans · {positionLabel(item.player.position) || "Poste non renseigné"}</span><span className="mt-1 block text-xs text-rose-200">{item.totals.minutes > 0 ? `${item.totals.minutes.toLocaleString("fr-BE")} min enregistrées` : "Aucune minute enregistrée"}</span>{item.official && <span className="mt-1 inline-block text-[10px] font-bold text-amber-200">Sélection jeune officielle enregistrée</span>}</span><ArrowRight className="h-4 w-4 shrink-0 text-slate-400" /></Link>;
}
function Box({ title, icon: Icon, children, className = "" }) {
  return <section className={`flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#08192d]/85 ${className}`}><h2 className="flex items-center gap-2 border-b border-white/10 px-4 py-3 text-lg font-black"><Icon className="h-5 w-5 text-rose-400" />{title}</h2><div className="flex-1 p-3 sm:p-4">{children}</div></section>;
}

export default function BelgianProspectsPage() {
  const [data, setData] = useState({ prospects: [], matches: [], clubs: {}, loading: true, error: "" });
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState("all");
  const [age, setAge] = useState("all");
  const [competition, setCompetition] = useState("all");
  const [minutes, setMinutes] = useState("all");
  const [limit, setLimit] = useState(24);
  useEffect(() => {
    let mounted = true;
    loadBelgianProspects(supabase).then((result) => { if (mounted) setData({ ...result, loading: false, error: "" }); }).catch(() => { if (mounted) setData((state) => ({ ...state, loading: false, error: "Les données sont momentanément indisponibles." })); });
    return () => { mounted = false; };
  }, []);
  useEffect(() => { setLimit(24); }, [query, position, competition, minutes, age]);
  const leagues = useMemo(() => [...new Set(data.prospects.map((item) => item.competition).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [data.prospects]);
  const filtered = data.prospects.filter((item) => {
    const text = searchText(`${item.player.name} ${item.club.name}`);
    return text.includes(searchText(query)) && (age === "all" || item.age <= Number(age)) && (position === "all" || positionGroup(item.player.position).key === position) && (competition === "all" || item.competition === competition) && (minutes === "all" || item.totals.minutes >= Number(minutes));
  });
  const playing = data.prospects.filter((item) => !item.otherColors && item.totals.minutes > 0).sort((a, b) => b.totals.minutes - a.totals.minutes).slice(0, 3);
  const highlightPlayers = data.prospects.filter((item) => !item.otherColors);
  const highlightedMatches = data.matches.filter((match) => highlightPlayers.some((item) => item.club.id === match.home_club_id || item.club.id === match.away_club_id)).slice(0, 3);
  const playingIds = new Set(playing.map((item) => item.player.id));
  const candidates = data.prospects.filter((item) => !item.otherColors && !playingIds.has(item.player.id));
  const featured = [...candidates.filter((item) => item.official), ...candidates.filter((item) => !item.official)].slice(0, 2);
  return <main className="space-y-6 pb-12">
    <nav aria-label="Pages des joueurs belges" className="flex flex-wrap gap-2"><Link href="/belges-a-l-etranger" className="rounded-xl border border-white/10 bg-surface px-4 py-2 text-sm font-bold text-slate-300 hover:border-red-400/50">Belges à l’étranger</Link><span aria-current="page" className="rounded-xl border border-red-400/50 bg-red-500/10 px-4 py-2 text-sm font-bold text-white">Espoirs & relève</span></nav>
    <header className="relative flex flex-wrap items-end justify-between gap-5 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#11233d] via-[#08192d] to-[#170f22] px-5 py-6 shadow-[0_24px_70px_-45px_rgba(0,0,0,0.9)] sm:px-8 sm:py-8"><div><p className="text-xs font-black uppercase tracking-[.18em] text-rose-400">Belfoot · Les joueurs à suivre</p><h1 className="mt-2 border-l-4 border-red-500 pl-4 text-3xl font-black sm:text-5xl">Espoirs & relève</h1><p className="mt-3 text-sm text-slate-300">Les Belges de 21 ans maximum, en Belgique et à l’étranger.</p></div><div className="flex gap-6 rounded-2xl border border-white/10 bg-[#08192d] px-6 py-4 text-center"><div><b className="block text-xl">{data.loading || data.error ? "—" : data.prospects.length}</b><span className="text-xs text-slate-400">joueurs repérés</span></div><div><b className="block text-xl">21 ans</b><span className="text-xs text-slate-400">maximum</span></div></div></header>
    {data.loading && <div className="rounded-xl bg-surface p-8 text-sm text-muted">Chargement des joueurs…</div>}
    {!data.loading && data.error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{data.error}</p>}
    {!data.loading && !data.error && <>
      <p className="text-xs leading-5 text-slate-400">Repérage indicatif : joueurs avec une convocation officielle enregistrée, au moins 450 minutes en club, ou déjà suivis par Belfoot avec du temps de jeu cette saison. Couverture partielle : les talents sans date de naissance ou statistiques disponibles peuvent manquer. Une convocation ne prédit pas une future sélection.</p>
      <div className="grid items-stretch gap-4 lg:grid-cols-[1.4fr_1fr_1fr]">
        <Box title="Ils prennent leur place" icon={TrendingUp}><p className="mb-3 text-xs text-slate-400">Temps de jeu enregistré cette saison, toutes compétitions de club disponibles.</p><div className="space-y-2">{playing.length ? playing.map((item) => <ProspectCard key={item.player.id} item={item} />) : <p className="text-sm text-slate-400">Pas encore de minutes disponibles.</p>}</div></Box>
        <Box title="À suivre" icon={CalendarDays}><p className="mb-3 text-xs text-slate-400">Prochains matchs des clubs : présence des joueurs non garantie.</p><div className="space-y-2">{highlightedMatches.length ? highlightedMatches.map((match) => <Link key={match.id} href={`/matchs/${match.id}`} className="block rounded-xl border border-white/10 p-3 hover:border-red-400/50"><b className="block text-sm">{data.clubs[match.home_club_id]?.name || "Club"} – {data.clubs[match.away_club_id]?.name || "Club"}</b><span className="mt-1 block text-xs text-slate-400">{new Date(match.kickoff).toLocaleString("fr-BE", { timeZone: "Europe/Brussels", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span><span className="mt-1 block text-xs text-rose-200">{data.prospects.filter((item) => !item.otherColors && (item.club.id === match.home_club_id || item.club.id === match.away_club_id)).slice(0, 3).map((item) => item.player.name).join(" · ")}</span></Link>) : <p className="text-sm text-slate-400">{data.matchesUnavailable ? "Les prochains matchs sont momentanément indisponibles." : "Aucun prochain match connu."}</p>}</div></Box>
        <Box title="Découvrir" icon={Sparkles}>{featured.length ? <div className="space-y-2">{featured.map((item) => <ProspectCard key={item.player.id} item={item} />)}</div> : <p className="text-sm text-slate-400">Les profils apparaîtront lorsque les données nécessaires seront disponibles.</p>}</Box>
      </div>
      <Box title="Joueurs à suivre" icon={Users}><div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5"><label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#071527] px-3"><Search className="h-4 w-4 text-slate-400" /><input aria-label="Rechercher un joueur ou un club" placeholder="Joueur ou club…" value={query} onChange={(event) => setQuery(event.target.value)} className="w-full bg-transparent py-2.5 text-sm outline-none" /></label><select aria-label="Âge maximum" value={age} onChange={(event) => setAge(event.target.value)} className={selectStyle}><option value="all">Tous les âges</option><option value="17">17 ans maximum</option><option value="19">19 ans maximum</option><option value="21">21 ans maximum</option></select><select aria-label="Poste" value={position} onChange={(event) => setPosition(event.target.value)} className={selectStyle}><option value="all">Tous les postes</option>{[["GK", "Gardiens"], ["DEF", "Défenseurs"], ["MID", "Milieux"], ["FWD", "Attaquants"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><select aria-label="Championnat" value={competition} onChange={(event) => setCompetition(event.target.value)} className={selectStyle}><option value="all">Tous les championnats</option>{leagues.map((league) => <option key={league}>{league}</option>)}</select><select aria-label="Minutes minimum" value={minutes} onChange={(event) => setMinutes(event.target.value)} className={selectStyle}><option value="all">Toutes les minutes</option><option value="1">Au moins 1 minute</option><option value="500">Au moins 500 minutes</option><option value="1000">Au moins 1 000 minutes</option></select></div><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p aria-live="polite" className="text-xs text-slate-400">{filtered.length} joueur{filtered.length === 1 ? "" : "s"} · données de saison disponibles, parfois partielles</p>{(query || age !== "all" || position !== "all" || competition !== "all" || minutes !== "all") && <button type="button" onClick={() => { setQuery(""); setAge("all"); setPosition("all"); setCompetition("all"); setMinutes("all"); }} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-red-400/50 hover:text-white">Effacer les filtres</button>}</div><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{filtered.slice(0, limit).map((item) => <ProspectCard key={item.player.id} item={item} />)}</div>{!filtered.length && <p className="py-4 text-sm text-slate-400">Aucun joueur ne correspond à ces critères.</p>}{filtered.length > limit && <button type="button" onClick={() => setLimit((value) => value + 24)} className="mt-4 rounded-xl border border-white/15 px-4 py-2 text-sm font-bold hover:border-red-400/50">Voir plus de joueurs</button>}</Box>
    </>}
  </main>;
}
