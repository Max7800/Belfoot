import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Trophy } from "lucide-react";
import { buildMetadata } from "@/lib/seo";
import { readPublicSettings } from "@/lib/sharedPublicSettings";
import { supabase } from "@/lib/supabaseClient";
import { formatCoefficient, storedUefaCoefficients, UEFA_COEFFICIENTS_PATH, UEFA_COEFFICIENTS_SOURCE } from "@/lib/uefaCoefficients";

export const revalidate = 900;
export const metadata = buildMetadata({
  title: "Coefficient UEFA des associations",
  description: "Le classement européen des associations sur cinq saisons. Retrouvez la Belgique et les points attribués par l’UEFA.",
  path: UEFA_COEFFICIENTS_PATH,
});

const updatedFormat = new Intl.DateTimeFormat("fr-BE", {
  dateStyle: "long", timeStyle: "short", timeZone: "Europe/Brussels",
});
const shortSeason = (end) => `${String(end - 1).slice(-2)}/${String(end).slice(-2)}`;

async function loadRanking() {
  if (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY === "placeholder") return null;
  return storedUefaCoefficients(await readPublicSettings(supabase).catch(() => null));
}

export default async function UefaCoefficientsPage() {
  const ranking = await loadRanking();
  const belgium = ranking?.entries.find((entry) => entry.code === "BEL");
  return (
    <div className="space-y-5">
      <Link href="/competitions?univers=europe" className="inline-flex items-center gap-2 text-sm font-bold text-muted hover:text-content">
        <ArrowLeft size={16} aria-hidden /> Compétitions européennes
      </Link>
      <header className="rounded-3xl border border-amber-400/20 bg-amber-400/5 p-5 sm:p-8">
        <Trophy aria-hidden className="mb-3 text-amber-300" />
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Coefficient UEFA des associations</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Les résultats de cinq saisons de Ligue des champions, Ligue Europa et Conference League déterminent ce classement.</p>
        {belgium && <p className="mt-4 text-lg font-black">
          <span aria-hidden>🇧🇪 </span>Belgique · {belgium.rank}<sup>e</sup> · {formatCoefficient(belgium.points)} pts
        </p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
          {ranking && <span>Mise à jour UEFA le <time dateTime={ranking.publishedAt}>{updatedFormat.format(new Date(ranking.publishedAt))}</time></span>}
          <a href={UEFA_COEFFICIENTS_SOURCE} className="inline-flex items-center gap-1 font-bold underline hover:text-content">
            Source UEFA <ArrowUpRight aria-hidden size={14} />
          </a>
        </div>
      </header>
      {ranking ? (
        <div className="overflow-hidden rounded-2xl border border-line/15 bg-surface">
          <table className="w-full text-left text-xs tabular-nums sm:text-sm">
            <caption className="px-3 py-4 text-left text-sm font-bold text-content sm:px-5">
              Saison {ranking.seasonYear - 1}/{ranking.seasonYear} · {ranking.entries.length} associations
            </caption>
            <thead className="bg-bg/60 text-muted">
              <tr>
                <th scope="col" className="px-2 py-3 sm:px-4">Rang</th>
                <th scope="col" className="px-2 py-3 sm:px-4">Association</th>
                {ranking.seasons.map((year) => <th key={year} scope="col" className="hidden px-2 py-3 text-right md:table-cell">{shortSeason(year)}</th>)}
                <th scope="col" className="px-2 py-3 text-right sm:px-4">Points</th>
                <th scope="col" className="px-2 py-3 text-right sm:px-4"><abbr title="Clubs encore engagés / clubs engagés">Clubs</abbr></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/10">
              {ranking.entries.map((entry) => (
                <tr key={entry.code} className={entry.code === "BEL" ? "bg-amber-400/10 font-bold text-amber-200" : ""}>
                  <td className="px-2 py-2.5 sm:px-4">{entry.rank}</td>
                  <th scope="row" className="px-2 py-2.5 font-semibold sm:px-4">{entry.nation}</th>
                  {ranking.seasons.map((year, index) => <td key={year} className="hidden px-2 py-2.5 text-right md:table-cell">{formatCoefficient(entry.seasons?.[index])}</td>)}
                  <td className="whitespace-nowrap px-2 py-2.5 text-right font-bold sm:px-4">{formatCoefficient(entry.points)}</td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right sm:px-4">{entry.remaining}/{entry.clubs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="rounded-2xl border border-line/15 bg-surface px-5 py-4 text-sm text-muted">Le classement complet est en attente d’un premier relevé UEFA.</p>}
    </div>
  );
}
