"use client";

import Link from "next/link";
import { ROLE_LABELS } from "@/lib/pitchRole";
import { Portrait, focus, shortName } from "./BelgianTiles";

export const ELEVEN_MODES = [
  { key: "form", label: "30 derniers jours", text: "Ceux qui jouent et marquent en ce moment, chacun à son poste en club." },
  { key: "season", label: "Toute la saison", text: "Ceux qui ont joué le plus de minutes à chaque poste." },
];

const PITCH_LINES = "pointer-events-none absolute border-white/25";

// Onze en 4-3-3. Chaque joueur : { player, team, minutes } (lib/prospectViews.js, elevenRows).
export default function ElevenPitch({ lines }) {
  if (!lines) return <p className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-6 text-center text-sm text-muted">Trop peu de titulaires réguliers dans ce championnat pour former un onze.</p>;
  return <div className="relative overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-b from-[#115540] to-[#0a3024] px-2 pb-6 pt-7 text-white sm:px-6">
      <span aria-hidden="true" className={`${PITCH_LINES} inset-x-2 bottom-4 top-2 rounded-sm border-2 sm:inset-x-4`} />
      <span aria-hidden="true" className={`${PITCH_LINES} inset-x-2 top-1/2 border-t-2 sm:inset-x-4`} />
      <span aria-hidden="true" className={`${PITCH_LINES} left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2`} />
      <span aria-hidden="true" className={`${PITCH_LINES} bottom-4 left-1/2 h-16 w-44 -translate-x-1/2 border-2 border-b-0`} />
      <span aria-hidden="true" className={`${PITCH_LINES} left-1/2 top-2 h-16 w-44 -translate-x-1/2 border-2 border-t-0`} />
      <div className="relative space-y-5 sm:space-y-6">{[...lines].reverse().map((line) => <ul key={line.map(({ slot }) => slot).join()} className="flex justify-around gap-1">{line.map(({ slot, item }, index) => <li key={item?.player.id || `${slot}${index}`} className={`min-w-0 flex-1 ${/^[LR]B$/.test(slot) ? "-mt-3 sm:-mt-5" : /^[LR]W$/.test(slot) ? "mt-3 sm:mt-5" : ""}`}>{item
        ? <Link href={`/players/${item.player.id}`} prefetch={false} className={`mx-auto flex max-w-[7.5rem] flex-col items-center rounded-lg text-center sm:max-w-[9.5rem] ${focus}`}>
          <Portrait player={item.player} className="h-14 w-14 rounded-full text-sm ring-2 ring-white/80 sm:h-[4.5rem] sm:w-[4.5rem]" />
          <b className="mt-1.5 max-w-full truncate rounded bg-[#0a2f24] px-1.5 text-[11px] leading-5 sm:text-sm sm:leading-6">{shortName(item.player.name)}</b><span className="sr-only">, {ROLE_LABELS[slot]}, </span>
          <span className="max-w-full truncate text-[10px] text-emerald-100/85 sm:text-xs">{item.team}</span>
          <span className="text-[11px] font-bold tabular-nums sm:text-xs">{item.minutes.toLocaleString("fr-BE")} min</span>
        </Link>
        : <span className="mx-auto flex flex-col items-center text-center"><span aria-hidden="true" className="h-14 w-14 rounded-full border-2 border-dashed border-white/40 sm:h-[4.5rem] sm:w-[4.5rem]" /><span className="mt-1.5 text-[10px] leading-4 text-emerald-100/85 sm:text-xs">{ROLE_LABELS[slot]} : personne</span></span>}</li>)}</ul>)}</div>
    </div>;
}
