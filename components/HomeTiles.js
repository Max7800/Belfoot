"use client";

import Link from "next/link";
import { Trophy } from "lucide-react";
import ElevenPitch from "@/components/football/ElevenPitch";
import { Cell, Logo, Portrait, focus, shortName, tile } from "@/components/football/BelgianTiles";

const plural = (value, word) => value > 1 ? `${word}s` : word;
const zone = "Europe/Brussels";
const dayText = (value) => new Date(value).toLocaleDateString("fr-BE", { timeZone: zone, weekday: "short", day: "numeric", month: "short" });

// Sur téléphone, une rangée qui glisse au doigt au lieu d'une pile de tuiles : la suivante
// dépasse du bord. À partir de 640 px, la grille habituelle (colonnes dans className).
export function SwipeRow({ label, width, className, children }) {
  return <ul aria-label={label} className={`-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:overflow-visible sm:px-0 sm:pb-0 [&>li]:shrink-0 [&>li]:snap-start sm:[&>li]:w-auto sm:[&>li]:min-w-0 ${width} ${className}`}>{children}</ul>;
}

// « Belge du moment » et « Espoir du moment » : même carte, côte à côte.
export function MomentCard({ title, item, cells, note }) {
  return <Link href={`/players/${item.player.id}`} prefetch={false} className={`flex h-full min-w-0 flex-col justify-between gap-3 rounded-2xl border border-amber-300/30 bg-gradient-to-r from-amber-300/[0.14] via-surface to-surface p-4 text-content transition hover:border-amber-300/60 ${focus}`}>
    <span className="flex items-center gap-4"><Portrait player={item.player} className="h-20 w-20 rounded-2xl text-xl" />
      <span className="min-w-0"><span className="flex items-center gap-1.5 text-xs font-black text-amber-500"><Trophy className="h-3.5 w-3.5" aria-hidden="true" />{title}</span>
        <b className="mt-1 block text-xl font-black leading-6">{item.player.name}</b>
        <span className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Logo url={item.club?.logo_url} /><span className="truncate">{item.club?.name}{item.age != null ? `, ${item.age} ans` : ""}</span></span>
        {note && <span className="mt-1 line-clamp-2 text-xs leading-4 text-muted">{note}</span>}
      </span></span>
    <span className="grid grid-cols-4 border-t border-line/10 pt-3 text-center text-[11px] text-muted">{cells.map(([value, label]) => <Cell key={label} value={value} label={label} />)}</span>
  </Link>;
}

export const momentCells = (item) => [[item.appearances, plural(item.appearances, "match")], [item.minutes ?? item.rating?.toFixed(1) ?? "–", item.minutes != null ? "min" : "note"], [item.goals, plural(item.goals, "but")], [item.assists, plural(item.assists, "passe")]];

export function FormTile({ item }) {
  return <Link href={`/players/${item.player.id}`} prefetch={false} className={`block h-full min-w-0 p-3 text-center ${tile} ${focus}`}>
    <Portrait player={item.player} className="mx-auto h-14 w-14 rounded-2xl" />
    <b className="mt-2 block truncate text-sm font-black">{item.player.name}</b>
    <span className="block truncate text-[11px] text-muted">{item.club?.name}</span>
    <span className="mt-3 flex justify-center gap-5 text-[11px] text-muted"><Cell value={item.goals} label={plural(item.goals, "but")} /><Cell value={item.assists} label={plural(item.assists, "passe")} /></span>
  </Link>;
}

export function BelgianMatchTile({ match, players, clubs, live }) {
  const side = (id) => <span className="min-w-0"><span className="flex h-10 items-center justify-center"><Logo url={clubs[id]?.logo_url} className="h-10 w-10" /></span><b className="mt-2 block truncate text-xs">{clubs[id]?.name || "Club"}</b></span>;
  return <Link href={`/matchs/${match.id}`} prefetch={false} className={`block h-full min-w-0 p-3.5 sm:p-4 ${tile} ${focus}`}>
    <span className="flex justify-between text-xs text-muted"><span>{dayText(match.kickoff)}</span><b className={live ? "text-red-500" : "text-content"}>{live ? "En direct" : new Date(match.kickoff).toLocaleTimeString("fr-BE", { timeZone: zone, hour: "2-digit", minute: "2-digit" })}</b></span>
    <span className="my-3 grid grid-cols-[1fr_auto_1fr] sm:my-4 items-center gap-3 text-center">{side(match.home_club_id)}<span className={live ? "text-lg font-black tabular-nums" : "text-xs text-muted"}>{live && match.home_score != null ? `${match.home_score}-${match.away_score}` : "vs"}</span>{side(match.away_club_id)}</span>
    <b className="block truncate border-t border-line/10 pt-3 text-xs">{players.slice(0, 3).map((player) => shortName(player.name)).join(", ")}{players.length > 3 ? ` et ${players.length - 3} de plus` : ""}</b>
  </Link>;
}

// Le onze des espoirs ; à côté, leurs derniers buts et leur temps de jeu, à la même hauteur.
export function HomeProspects({ eleven, latest, minutes = [] }) {
  const panel = "min-w-0 rounded-2xl border border-line/10 bg-surface/60 p-3";
  const row = `flex h-full items-center gap-3 rounded-xl px-1.5 transition hover:bg-line/[0.06] ${focus}`;
  const boards = latest.length > 0 || minutes.length > 0;
  return <div className={`grid grid-cols-1 gap-4 ${boards ? "lg:grid-cols-[1.35fr_1fr] lg:gap-6" : ""}`}>
    <ElevenPitch lines={eleven} />
    {boards && <div className="flex min-w-0 flex-col gap-4">
      {latest.length > 0 && <div className={`flex flex-1 flex-col ${panel}`}>
        <h3 className="mb-1.5 px-1.5 text-sm font-black text-muted">Derniers buts et passes</h3>
        <ul className="flex flex-1 flex-col">{latest.map((item, index) => <li key={`${item.player.id}${item.matchId}`} className={`flex-1 ${index > 2 ? "hidden sm:block" : ""}`}><Link href={`/matchs/${item.matchId}`} prefetch={false} className={`py-2 ${row}`}>
          <Portrait player={item.player} className="h-10 w-10 rounded-xl text-xs" />
          <span className="min-w-0 flex-1"><b className="block truncate text-sm">{item.player.name}</b><span className="block truncate text-[11px] text-muted">{item.home} {item.score} {item.away}</span></span>
          <span className="shrink-0 text-right text-xs"><b className="block">{[item.goals > 0 && `${item.goals} ${plural(item.goals, "but")}`, item.assists > 0 && `${item.assists} ${plural(item.assists, "passe")}`].filter(Boolean).join(", ")}</b><span className="text-[11px] text-muted">{dayText(item.kickoff)}</span></span>
        </Link></li>)}</ul>
      </div>}
      {minutes.length > 0 && <div className={`hidden flex-1 flex-col sm:flex ${panel}`}>
        <h3 className="mb-1.5 px-1.5 text-sm font-black text-muted">Le plus de temps de jeu cette saison</h3>
        <ol className="flex flex-1 flex-col">{minutes.map((item, index) => <li key={item.player.id} className="flex-1"><Link href={`/players/${item.player.id}`} prefetch={false} className={`py-1.5 ${row}`}>
          <span className={`w-4 text-center text-xs font-black ${index ? "text-muted" : "text-amber-500"}`}>{index + 1}</span>
          <Portrait player={item.player} className="h-9 w-9 rounded-xl text-[11px]" />
          <span className="min-w-0 flex-1"><b className="block truncate text-sm">{item.player.name}</b><span className="block truncate text-[11px] text-muted">{item.club}</span></span>
          <b className="shrink-0 text-sm tabular-nums">{item.minutes.toLocaleString("fr-BE")} min</b>
        </Link></li>)}</ol>
      </div>}
    </div>}
  </div>;
}
