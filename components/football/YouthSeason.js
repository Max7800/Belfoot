import { GraduationCap } from "lucide-react";
import { youthSeason } from "@/lib/youthSeason";
import { Heading } from "./BelgianTiles";

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_2rem_3rem_2rem_2rem] items-center gap-x-1.5 px-3.5 sm:px-4";

// Sa saison chez les jeunes ou en réserve, à part de ses chiffres en équipe première.
export default function YouthSeason({ stats }) {
  const rows = youthSeason(stats);
  if (!rows.length) return null;
  return <section aria-labelledby="jeunes">
    <Heading id="jeunes" icon={GraduationCap} color="text-violet-400" title="Chez les jeunes et en réserve" text="Cette saison. Ces minutes ne sont pas comptées au-dessus." />
    <div className="overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/60">
      <div aria-hidden="true" className={`${COLUMNS} border-b border-line/10 py-2.5 text-right text-[11px] text-muted`}><span className="text-left">Championnat</span><span>M</span><span>Min</span><span>B</span><span>P</span></div>
      <ul className="divide-y divide-line/10">{rows.map((row) => <li key={row.league} className={`${COLUMNS} py-3 text-right text-sm font-bold tabular-nums`}>
        <span className="min-w-0 text-left"><b className="block truncate">{row.league}</b><span className="block truncate text-[11px] font-normal text-muted">{row.team}</span></span>
        <span>{row.appearances}</span><span>{row.minutes.toLocaleString("fr-BE")}</span><span>{row.goals}</span><span>{row.assists}</span>
      </li>)}</ul>
    </div>
  </section>;
}
