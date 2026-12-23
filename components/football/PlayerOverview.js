"use client";

import Link from "next/link";
import { BarChart3, MapPin, Target, TrendingUp, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { isNationalSelectionClub } from "@/lib/nationalities";
import { performanceDisplay } from "@/lib/playerPerformanceDisplay";
import { ownFigures, rankTone } from "@/lib/playerProfile";
import { ROLE_LABELS, pitchRole, usualRole } from "@/lib/pitchRole";
import { Heading, Logo, Portrait, focus, tile } from "./BelgianTiles";

const zone = "Europe/Brussels";
const decimal = (value, digits = 1) => value.toLocaleString("fr-BE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const ordinal = (rank) => rank === 1 ? "1er" : `${rank}e`;
const plural = (value, word) => `${value} ${word}${value > 1 ? "s" : ""}`;
const panel = "rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/60 text-content";
const RANK_TONES = { high: "bg-emerald-500/15 text-emerald-300 [[data-theme=light]_&]:text-emerald-700", middle: "bg-line/[0.07] text-muted", low: "bg-orange-500/15 text-orange-300 [[data-theme=light]_&]:text-orange-700" };

/* Poste habituel : système de jeu et place sur chaque feuille */

// Le système de chaque match, lu à part : la fiche s'affiche sans l'attendre.
export function usePlayedRole({ player, performances, clubs }) {
  const starts = useMemo(() => performances.filter((row) => row.starter && row.grid && row.club_id && Number(row.minutes) > 0 && !isNationalSelectionClub(clubs[row.club_id], player?.nationality)), [performances, clubs, player?.nationality]);
  const key = starts.map((row) => row.match_id).sort().join(",");
  const [formations, setFormations] = useState({});
  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    supabase.from("match_lineups").select("match_id,club_id,formation").in("match_id", key.split(",").slice(0, 80)).then(({ data }) => {
      if (active && data) setFormations(Object.fromEntries(data.map((row) => [`${row.match_id}:${row.club_id}`, row.formation])));
    });
    return () => { active = false; };
  }, [key]);
  return useMemo(() => {
    const placed = starts.map((row) => ({ formation: formations[`${row.match_id}:${row.club_id}`], grid: row.grid, minutes: row.minutes }));
    const counts = new Map();
    for (const start of placed) { const found = pitchRole(start.formation, start.grid)?.role; if (found) counts.set(found, (counts.get(found) || 0) + 1); }
    return { role: usualRole(placed, player?.position)?.role || null, counts: [...counts].sort((a, b) => b[1] - a[1]), total: [...counts.values()].reduce((sum, value) => sum + value, 0) };
  }, [starts, formations, player?.position]);
}

const SPOTS = { GK: [75, 181], LB: [27, 146], CB: [75, 154], RB: [123, 146], LWB: [24, 122], RWB: [126, 122], CM: [75, 108], AM: [75, 70], LW: [30, 46], RW: [120, 46], ST: [75, 28] };

function Playground({ played }) {
  const label = ROLE_LABELS[played.role] || "Plusieurs postes";
  const top = played.counts[0]?.[1] || 0;
  return <div className={`flex min-w-0 flex-col p-3.5 ${panel}`}>
    <h3 className="text-sm font-black">Où il joue</h3>
    <svg viewBox="0 0 150 200" role="img" aria-label={played.counts.map(([role, count]) => `${ROLE_LABELS[role]} : ${plural(count, "match")}`).join(", ")} className="mx-auto my-3 w-28">
      <rect x="2" y="2" width="146" height="196" rx="6" fill="#0f4a37" stroke="#ffffff55" strokeWidth="2" />
      <path d="M2 100h146M40 2v28h70V2M40 198v-28h70v28" fill="none" stroke="#ffffff55" strokeWidth="2" /><circle cx="75" cy="100" r="20" fill="none" stroke="#ffffff55" strokeWidth="2" />
      {played.counts.slice(0, 4).reverse().map(([role, count]) => { const [x, y] = SPOTS[role]; const main = count === top; return <g key={role}><circle cx={x} cy={y} r={main ? 17 : 12} fill={main ? "#e30613" : "#475569"} stroke="#fff" strokeWidth="2" /><text x={x} y={y + 5} textAnchor="middle" fill="#fff" fontSize="14" fontWeight="800">{count}</text></g>; })}
    </svg>
    <b className="mt-auto text-sm">{label}</b>
    <span className="text-xs leading-4 text-muted">{played.role ? `${played.counts.find(([role]) => role === played.role)?.[1] || top} fois sur ${plural(played.total, "titularisation")}` : `${plural(played.total, "titularisation")} connue${played.total > 1 ? "s" : ""}`}</span>
  </div>;
}

function NextMatch({ match, clubs, competitions }) {
  const side = (id) => clubs[id]?.logo_url ? <Logo url={clubs[id].logo_url} className="h-10 w-10" /> : <span className="h-10 w-10 rounded-xl bg-line/[0.08]" />;
  if (!match) return <div className={`flex min-w-0 flex-col p-3.5 ${panel}`}><h3 className="text-sm font-black">Prochain match</h3><p className="my-auto py-6 text-center text-xs leading-5 text-muted">Aucun match programmé pour le moment.</p></div>;
  const date = new Date(match.kickoff);
  return <Link href={`/matchs/${match.id}`} prefetch={false} className={`flex min-w-0 flex-col p-3.5 ${tile} ${focus}`}>
    <h3 className="text-sm font-black">Prochain match</h3>
    <span className="my-auto block py-3 text-center"><span className="flex items-center justify-center gap-3">{side(match.home_club_id)}<span className="text-xs text-muted">vs</span>{side(match.away_club_id)}</span>
      <b className="mt-3 block text-sm leading-5">{clubs[match.home_club_id]?.name || "Club"}<br />{clubs[match.away_club_id]?.name || "Club"}</b></span>
    <span className="text-xs leading-5 text-muted">{date.toLocaleDateString("fr-BE", { timeZone: zone, weekday: "long", day: "numeric", month: "long" })}, {date.toLocaleTimeString("fr-BE", { timeZone: zone, hour: "2-digit", minute: "2-digit" })}<br />{competitions[match.competition_id]?.name || ""}</span>
  </Link>;
}

/* Ses derniers matchs */

// Couleur d'après la note affichée : 6,97 s'écrit 7,0 et se colore comme 7.
const barTone = (rating) => rating == null ? "bg-line/20" : rating >= 7 ? "bg-emerald-500" : rating >= 6.5 ? "bg-amber-500" : "bg-orange-600";

function RecentForm({ rows, clubs }) {
  const played = rows.filter(({ performance }) => Number(performance.minutes) > 0).slice(0, 10).reverse();
  return <section aria-labelledby="derniers-matchs" className="min-w-0">
    <Heading id="derniers-matchs" icon={TrendingUp} color="text-violet-400" title={played.length > 1 ? `Ses ${played.length} derniers matchs` : "Son dernier match"} text="La note de chaque match, buts et passes au-dessus." />
    <ol className={`flex justify-between gap-0.5 px-2 pb-3 pt-4 sm:px-5 ${panel} ${played.length < 7 ? "justify-around" : ""}`}>{played.map(({ performance, match }) => {
      const { rating, minutes } = performanceDisplay(performance);
      const opponent = clubs[performance.club_id === match.home_club_id ? match.away_club_id : match.home_club_id];
      const [goals, assists] = [Number(performance.goals) || 0, Number(performance.assists) || 0];
      const date = new Date(match.kickoff);
      return <li key={performance.id} className="min-w-0 flex-1"><Link href={`/matchs/${match.id}`} prefetch={false} className={`flex flex-col items-center rounded-lg py-1 hover:bg-line/[0.06] ${focus}`}
        aria-label={`${date.toLocaleDateString("fr-BE", { timeZone: zone, day: "numeric", month: "long" })} contre ${opponent?.name || "adversaire inconnu"} : ${rating == null ? "sans note" : `note ${decimal(rating)}`}, ${plural(minutes ?? 0, "minute")}, ${plural(goals, "but")}, ${plural(assists, "passe")}`}>
        <span className="flex h-24 flex-col items-center justify-end">
          <span className="text-center text-[10px] font-black leading-3 text-amber-500">{goals > 0 && <span className="block whitespace-nowrap">{plural(goals, "but")}</span>}{assists > 0 && <span className="block whitespace-nowrap">{assists} p.</span>}</span>
          <b className="text-xs tabular-nums">{rating == null ? "–" : decimal(rating)}</b>
          <span aria-hidden="true" className={`mt-1 w-5 rounded-md sm:w-7 ${barTone(rating == null ? null : Math.round(rating * 10) / 10)}`} style={{ height: rating == null ? 6 : Math.max(8, Math.min(54, (rating - 5) * 15)) }} />
        </span>
        <span className="mt-2 flex h-5 items-center">{opponent?.logo_url ? <Logo url={opponent.logo_url} className="h-5 w-5" /> : <span className="text-[10px] font-bold">{opponent?.name?.slice(0, 3)}</span>}</span>
        <span className="mt-1 text-[10px] tabular-nums text-muted">{date.toLocaleDateString("fr-BE", { timeZone: zone, day: "numeric", month: "numeric" })}</span>
      </Link></li>;
    })}</ol>
  </section>;
}

/* Son style de jeu */

const CENTER = [180, 165];
const RADIUS = 100;
const point = (index, count, distance) => { const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count; return [CENTER[0] + Math.cos(angle) * RADIUS * distance, CENTER[1] + Math.sin(angle) * RADIUS * distance]; };
const polygon = (distances) => distances.map((distance, index) => point(index, distances.length, distance).map((value) => value.toFixed(1)).join(",")).join(" ");
// Premier au bord, dernier près du centre.
const reach = (rank, count) => 0.08 + 0.92 * (1 - (rank - 1) / Math.max(1, count - 1));

function StyleRadar({ profile, name, other }) {
  const { axes, group } = profile;
  const ring = (distance) => axes.map(() => distance);
  const own = axes.map((axis) => reach(axis.rank, group.count));
  const summary = axes.map((axis) => `${axis.label} : ${ordinal(axis.rank)} sur ${group.count}`).join(", ");
  return <div className={`pt-2 ${panel}`}>
    <svg viewBox="0 0 360 330" role="img" aria-label={summary} className="mx-auto block w-full max-w-md">
      {[1, 0.77, 0.31].map((distance) => <polygon key={distance} points={polygon(ring(distance))} className="fill-line/[0.02] stroke-line/20" strokeWidth="1.2" />)}
      {axes.map((axis, index) => { const [x, y] = point(index, axes.length, 1); return <line key={axis.label} x1={CENTER[0]} y1={CENTER[1]} x2={x} y2={y} className="stroke-line/10" />; })}
      <polygon points={polygon(ring(0.54))} fill="none" className="stroke-muted" strokeWidth="1.5" strokeDasharray="4 4" />
      {other && <polygon points={polygon(other.axes.map((rank) => reach(rank, group.count)))} fill="#38bdf8" fillOpacity=".18" stroke="#38bdf8" strokeWidth="2.5" strokeLinejoin="round" />}
      <polygon points={polygon(own)} fill="#e30613" fillOpacity=".28" stroke="#f43f4e" strokeWidth="2.5" strokeLinejoin="round" />
      {own.map((distance, index) => { const [x, y] = point(index, axes.length, distance); return <circle key={axes[index].label} cx={x} cy={y} r="4.5" fill="#fff" stroke="#e30613" strokeWidth="2.5" />; })}
      {axes.map((axis, index) => {
        const [x, y] = point(index, axes.length, 1.12);
        const side = Math.abs(x - CENTER[0]) < 5 ? "middle" : x > CENTER[0] ? "start" : "end";
        const top = y < CENTER[1] - RADIUS ? y - 14 : side === "middle" ? y + 12 : y;
        const tone = { high: "fill-emerald-500", low: "fill-orange-500", middle: "fill-muted" }[rankTone(axis.rank, group.count)];
        return <g key={axis.label} textAnchor={side}><text x={x} y={top} fontSize="14" fontWeight="800" className="fill-content">{axis.label}</text><text x={x} y={top + 16} fontSize="13" fontWeight="800" className={tone}>{ordinal(axis.rank)}{other && <tspan fill="#38bdf8">{`  ${ordinal(other.axes[index])}`}</tspan>}</text></g>;
      })}
    </svg>
    <p className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-3 pb-3 text-xs text-muted">
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm border-2 border-[#f43f4e] bg-[#e30613]/30" />{name}</span>
      {other && <span className="flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm border-2 border-sky-400 bg-sky-400/20" />{other.name}</span>}
      <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-muted" />milieu du classement</span>
    </p>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-line/10 px-3.5 py-3 text-[11px] text-muted sm:grid-cols-3">{axes.map((axis) => <div key={axis.label}><dt className="inline font-bold text-content">{axis.label}</dt> <dd className="inline">{axis.detail}</dd></div>)}</dl>
  </div>;
}

function Figures({ figures, count, other }) {
  return <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">{figures.map((figure, index) => <div key={figure.label} className={`flex flex-col p-3.5 ${panel}`}>
    <dd className="flex items-baseline gap-2"><b className="text-2xl font-black leading-7 tabular-nums">{decimal(figure.value, figure.digits)}{figure.unit && ` ${figure.unit}`}</b>{other && <span className="text-sm font-bold tabular-nums text-sky-500">{decimal(other.figures[index], figure.digits)}{figure.unit && ` ${figure.unit}`}</span>}</dd>
    <dt className="order-first text-xs text-muted">{figure.label}</dt>
    {figure.rank && <dd className={`mt-2 self-start rounded-lg px-2 py-0.5 text-xs font-extrabold ${RANK_TONES[rankTone(figure.rank, count)]}`}>{ordinal(figure.rank)} sur {count}</dd>}
  </div>)}</dl>;
}

function NearProfiles({ profile, compared, onCompare }) {
  return <section aria-labelledby="profils-proches" className="min-w-0">
    <Heading id="profils-proches" icon={Users} color="text-pink-400" title="Profils proches" text={`Les ${profile.group.label} dont les chiffres ressemblent le plus aux siens.`} />
    <ul className="grid grid-cols-3 gap-2.5">{profile.near.map((item) => <li key={item.id} className={`flex min-w-0 flex-col items-center p-3 text-center ${tile}`}>
      <Link href={`/players/${item.id}`} prefetch={false} className={`flex w-full min-w-0 flex-col items-center rounded-lg ${focus}`}><Portrait player={item} className="h-14 w-14 rounded-2xl" /><b className="mt-2 line-clamp-2 min-h-8 text-xs leading-4">{item.name}</b><span className="mt-1 flex w-full items-center justify-center gap-1 text-[11px] text-muted"><Logo url={item.club.logo_url} className="h-3.5 w-3.5" /><span className="truncate">{item.club.name}</span></span></Link>
      <button type="button" aria-pressed={compared === item.id} aria-label={`Comparer avec ${item.name}`} onClick={() => onCompare(compared === item.id ? null : item.id)} className={`mt-2.5 min-h-9 w-full rounded-xl border px-1 text-xs font-bold transition ${focus} ${compared === item.id ? "border-sky-400/60 bg-sky-400/15" : "border-line/15 hover:border-accent/50"}`}>{compared === item.id ? "Comparé" : "Comparer"}</button>
    </li>)}</ul>
  </section>;
}

function Career({ stints, clubs, onOpen }) {
  if (!stints.length) return null;
  return <section aria-labelledby="son-parcours" className="min-w-0">
    <Heading id="son-parcours" icon={MapPin} color="text-sky-400" title="Son parcours">{stints.length > 3 && <button type="button" onClick={onOpen} className={`min-h-10 rounded-xl border border-line/10 bg-surface px-3 text-xs font-bold hover:border-accent/50 ${focus}`}>Tout voir</button>}</Heading>
    <ul className="grid gap-2.5">{stints.slice(0, 3).map((stint) => <li key={stint.club_id || stint.id}><Link href={`/clubs/${stint.club_id}`} prefetch={false} className={`flex items-center gap-3 p-3 ${tile} ${focus}`}>
      <span className="grid h-10 w-10 shrink-0 place-items-center"><Logo url={clubs[stint.club_id]?.logo_url} className="h-10 w-10" /></span>
      <span className="min-w-0 flex-1"><b className="block truncate text-sm">{clubs[stint.club_id]?.name || "Club à préciser"}</b><span className="block text-xs text-muted">{stint.is_current && /^\d{4}/.test(stint.range) ? `Depuis ${stint.range.slice(0, 4)}` : stint.range.replace(" — ", " à ")}</span></span>
      {stint.is_current && <span className="rounded-full bg-accent/10 px-2 py-1 text-[11px] font-bold text-accent">Actuel</span>}
    </Link></li>)}</ul>
  </section>;
}

export default function PlayerOverview({ player, name, played, performances, performanceRows, upcoming, stints, clubs, competitions, onOpenCareer }) {
  const [state, setState] = useState({ id: null, profile: null, ready: false });
  const [compared, setCompared] = useState(null);
  useEffect(() => {
    let active = true;
    setCompared(null);
    fetch(`/api/public/profil-joueur/${player.id}`).then((response) => response.ok ? response.json() : { profile: null }).catch(() => ({ profile: null }))
      .then(({ profile }) => { if (active) setState({ id: player.id, profile, ready: true }); });
    return () => { active = false; };
  }, [player.id]);
  const profile = state.id === player.id ? state.profile : null;
  const own = useMemo(() => ownFigures(performances, player.position), [performances, player.position]);
  const other = profile?.near.find((item) => item.id === compared) || null;
  const compare = (id) => { setCompared(id); if (id) document.getElementById("style-de-jeu")?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  const family = name.split(/\s+/).slice(1).join(" ") || name;

  return <div className="space-y-8">
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-6">
      {performanceRows.some(({ performance }) => Number(performance.minutes) > 0) ? <RecentForm rows={performanceRows} clubs={clubs} />
        : <p className={`p-4 text-sm leading-6 text-muted ${panel}`}>Aucune minute relevée récemment dans les compétitions que nous suivons. Ses matchs avec une équipe de jeunes ou une réserve peuvent manquer.</p>}
      <div className={`grid min-w-0 gap-2.5 ${played.total ? "grid-cols-2" : ""}`}>{played.total > 0 && <Playground played={played} />}<NextMatch match={upcoming[0]} clubs={clubs} competitions={competitions} /></div>
    </div>
    {profile ? <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-6">
      <section aria-labelledby="style-de-jeu" className="min-w-0"><Heading id="style-de-jeu" icon={Target} color="text-rose-400" title="Son style de jeu" text={`Sa place parmi les ${profile.group.count} ${profile.group.label} de ${profile.league.name}. Plus la forme va vers le bord, mieux il est classé.`} /><StyleRadar profile={profile} name={family} other={other} /></section>
      <section aria-labelledby="ses-chiffres" className="min-w-0"><Heading id="ses-chiffres" icon={BarChart3} color="text-emerald-500" title="Ses chiffres" text={`${profile.league.name}, ${plural(profile.appearances, "match")}, moyenne pour 90 minutes. Son rang parmi les ${profile.group.count} ${profile.group.label} du championnat qui ont joué au moins 450 minutes.`} /><Figures figures={profile.figures} count={profile.group.count} other={other} /></section>
    </div> : own && state.ready && <section aria-labelledby="ses-chiffres"><Heading id="ses-chiffres" icon={BarChart3} color="text-emerald-500" title="Ses chiffres" text={`Moyenne pour 90 minutes, sur ${plural(own.appearances, "match")} de cette saison dont nous avons le détail.`} /><Figures figures={own.figures} /></section>}
    <div className={`grid grid-cols-1 items-start gap-8 ${profile && stints.length ? "lg:grid-cols-2 lg:gap-6" : ""}`}>
      {profile && <NearProfiles profile={profile} compared={compared} onCompare={compare} />}
      <Career stints={stints} clubs={clubs} onOpen={onOpenCareer} />
    </div>
  </div>;
}
