import { Trophy } from "lucide-react";
import Link from "next/link";

export default function CompetitionHonours({ honours, seasons = [], onOpenSeason }) {
  if (!honours) return <div className="rounded-2xl border border-line/10 bg-surface p-6 text-sm text-muted">Le palmarès de cette compétition sera ajouté prochainement.</div>;
  const { editions, ranking, source, sourceLabel, extraSource, extraSourceLabel, note } = honours;
  return <section className="space-y-5">
    <div className="rounded-3xl border border-line/10 bg-surface p-5 sm:p-6">
      <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/10 text-accent"><Trophy size={21} /></span><div><h2 className="text-lg font-black">Les vainqueurs au fil des saisons</h2><p className="text-xs text-muted">De {editions[editions.length - 1].season} à {editions[0].season} · {new Set(editions.map((edition) => edition.season)).size} éditions</p></div></div>
      <p className="mt-4 text-sm text-muted">Les saisons détaillées restent accessibles séparément lorsqu’elles sont disponibles. Les éditions non disputées ne sont pas comptées.</p>
    </div>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="order-2 overflow-hidden rounded-3xl border border-line/10 bg-surface lg:order-1"><div className="border-b border-line/10 px-5 py-4 font-black">Vainqueurs par saison</div><div className="divide-y divide-line/10">{editions.map((edition) => <div key={`${edition.season}-${edition.winner}`} className="flex items-center gap-4 px-5 py-3 text-sm"><span className="w-24 shrink-0 text-xs font-bold tabular-nums text-muted">{edition.season}</span><span className="min-w-0 flex-1 font-bold">{edition.clubId ? <Link className="hover:text-accent hover:underline" href={`/clubs/${edition.clubId}`}>{edition.winner}</Link> : edition.winner}{edition.heritage && <span className="block text-[10px] font-normal text-muted">{edition.heritage.label} · fiche actuelle liée</span>}</span>{seasons.some((season) => season.label === edition.season) && <button type="button" onClick={() => onOpenSeason(edition.season)} className="shrink-0 text-xs font-semibold text-accent hover:underline" aria-label={`Voir la saison ${edition.season}`}>Voir la saison</button>}</div>)}</div></div>
      <div className="order-1 h-fit rounded-3xl border border-line/10 bg-surface p-5 lg:order-2"><h3 className="font-black">Classement des champions</h3><p className="mt-1 text-xs text-muted">Titres recensés depuis la première édition jusqu’à {editions[0].season}.</p><ol className="mt-4 divide-y divide-line/10">{ranking.map((item, index) => <li key={item.winner} className="flex items-center gap-3 py-3 text-sm"><span className="w-5 text-xs font-bold text-muted">{index + 1}</span><span className="flex-1 font-semibold">{item.clubId ? <Link className="hover:text-accent hover:underline" href={`/clubs/${item.clubId}`}>{item.winner}</Link> : item.winner}{item.heritage && <span className="block text-[10px] font-normal text-muted">{item.heritage.label}</span>}</span><b className="tabular-nums">{item.titles}</b></li>)}</ol></div>
    </div>
    <p className="text-xs leading-relaxed text-muted">Sources : <a className="underline hover:text-content" href={source} target="_blank" rel="noreferrer">{sourceLabel}</a>{extraSource && <>, <a className="underline hover:text-content" href={extraSource} target="_blank" rel="noreferrer">{extraSourceLabel}</a></>}. {note}</p>
  </section>;
}
