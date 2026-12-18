import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUpRight, Trophy } from "lucide-react";
import { publicServerClient, safeRead } from "@/lib/publicServerClient";
import { buildMetadata } from "@/lib/seo";
import AssociationFlag from "@/components/football/AssociationFlag";
import {
  UEFA_RANKING_PATH, UEFA_RANKING_STATE, formatUefaPoints,
  uefaBelgiumEntry, uefaCountryName, uefaCountryRankingSource,
} from "@/lib/uefaCountryRanking";
import { uefaPointsDisplay } from "@/lib/rankingDisplay";

export const revalidate = 3600;

export const metadata = buildMetadata({
  title: "Coefficient UEFA des pays",
  description: "Le classement européen des associations sur cinq saisons. Retrouve la place de la Belgique et le détail des points par saison.",
  path: UEFA_RANKING_PATH,
});

const updatedDate = new Intl.DateTimeFormat("fr-BE", {
  day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels",
});
const cell = "px-3 py-2.5 text-right tabular-nums sm:px-4";
const titles = "bg-surface2 text-xs font-bold text-muted";

function RankingTable({ snapshot }) {
  const [season, ...otherSeasons] = [...snapshot.seasons].reverse();
  return <section aria-labelledby="uefa-table-title">
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id="uefa-table-title" className="text-xl font-black tracking-tight">Classement sur cinq saisons</h2>
      <a href="#belgique" className="inline-flex items-center gap-1.5 text-sm font-bold text-content hover:underline">Voir la Belgique <ArrowDown aria-hidden size={14} /></a>
    </div>
    <p className="mb-2 text-xs text-muted md:hidden">Fais défiler le tableau pour voir toutes les saisons.</p>
    <div className="overflow-x-auto rounded-2xl border border-line/15 bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      tabIndex={0} role="region" aria-labelledby="uefa-table-title">
      <table className="w-full min-w-[790px] table-fixed border-separate border-spacing-0 text-sm">
        <caption className="sr-only">Classement des associations UEFA et coefficient par saison</caption>
        <thead className={titles}>
          <tr>
            <th scope="col" className="sticky left-0 z-10 w-12 bg-surface2 px-2 py-3 text-center md:static" aria-label="Rang">#</th>
            <th scope="col" className="sticky left-12 z-10 w-36 bg-surface2 px-2.5 py-3 text-left md:static md:w-44">Association</th>
            <th scope="col" className={`${cell} w-20 font-black text-content`}>Total</th>
            <th scope="col" className={`${cell} w-[5.25rem]`}>{season}</th>
            {otherSeasons.map((label) => <th key={label} scope="col" className={cell}>{label}</th>)}
            <th scope="col" className={`${cell} w-24`}>Clubs en lice</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.entries.map((entry) => {
            const belgian = entry.code === "BE";
            const rowTone = belgian ? "font-bold [background-color:color-mix(in_srgb,rgb(var(--surface)),#fbbf24_18%)]" : entry.rank % 2 === 0 ? "bg-surface2" : "bg-surface";
            return <tr key={entry.code} id={belgian ? "belgique" : undefined} className={`${rowTone} scroll-mt-24`}>
              <td className="sticky left-0 z-10 border-t border-line/10 bg-inherit py-2.5 text-center tabular-nums md:static">{entry.rank}</td>
              <th scope="row" className="sticky left-12 z-10 border-t border-line/10 bg-inherit px-2.5 py-2.5 text-left font-semibold md:static">
                <span className="inline-flex items-center gap-2 break-words"><AssociationFlag code={entry.code} className="h-3 w-4 sm:h-3.5 sm:w-5" />{uefaCountryName(entry.code)}</span>
              </th>
              <td className={`${cell} border-t border-line/10 font-black text-content`}>{formatUefaPoints(entry.total)}</td>
              {[...entry.points].reverse().map((points, index) => <td key={snapshot.seasons[4 - index]} className={`${cell} border-t border-line/10 ${index ? "text-muted" : ""}`}>{formatUefaPoints(points)}</td>)}
              <td className={`${cell} whitespace-nowrap border-t border-line/10 text-muted`}>{entry.allClubs > 0 ? `${entry.activeClubs}/${entry.allClubs}` : "—"}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </section>;
}

export default async function UefaCoefficientPage() {
  const db = publicServerClient();
  const data = db ? await safeRead(async () => (await db.from("site_settings")
    .select(`snapshot:data->${UEFA_RANKING_STATE},manual:data->rankings->uefa`)
    .eq("id", 1).maybeSingle().abortSignal(AbortSignal.timeout(6000))).data) : null;
  const snapshot = data?.snapshot;
  const belgium = uefaBelgiumEntry(snapshot);
  const rank = belgium?.rank ?? data?.manual?.rank;
  const manualPoints = uefaPointsDisplay(data?.manual?.points);
  const points = belgium ? formatUefaPoints(belgium.total) : manualPoints.valid ? manualPoints.text : "";
  const updatedAt = Date.parse(snapshot?.sourceUpdatedAt || snapshot?.checkedAt);

  return <div className="space-y-6">
    <Link href="/competitions" prefetch={false} className="inline-flex items-center gap-2 text-sm font-bold text-muted hover:text-content">
      <ArrowLeft aria-hidden size={16} /> Compétitions
    </Link>
    <header className="grid gap-5 rounded-3xl border border-line/15 bg-surface p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-7">
      <div>
        <Trophy aria-hidden className="mb-3 h-6 w-6 text-accent" />
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Coefficient UEFA des pays</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted">Les résultats des clubs européens sur cinq saisons déterminent le nombre de places attribuées à chaque association.</p>
      </div>
      {(rank || points) && <div className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 sm:min-w-56">
        <p className="flex items-center gap-2 font-bold text-content"><AssociationFlag code="BE" className="h-3.5 w-5" />Belgique</p>
        <dl className="mt-2 flex gap-5">
          {rank && <div><dt className="text-xs text-muted">Rang</dt><dd className="text-2xl font-black">{rank}<sup className="text-sm">{String(rank) === "1" ? "er" : "e"}</sup></dd></div>}
          {points && <div><dt className="text-xs text-muted">Points sur cinq saisons</dt><dd className="text-2xl font-black tabular-nums text-accent">{points}</dd></div>}
        </dl>
      </div>}
    </header>
    {belgium ? <>
      <RankingTable snapshot={snapshot} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
        {Number.isFinite(updatedAt) && <span>Relevé du <time dateTime={new Date(updatedAt).toISOString()}>{updatedDate.format(updatedAt)}</time></span>}
        <a href={uefaCountryRankingSource(snapshot.year)} className="inline-flex items-center gap-1 hover:underline">Source · Bert Kassies <ArrowUpRight aria-hidden size={13} /></a>
      </div>
    </> : <p className="rounded-2xl border border-line/15 bg-surface p-5 text-sm text-muted">Le classement complet est momentanément indisponible.</p>}
  </div>;
}
