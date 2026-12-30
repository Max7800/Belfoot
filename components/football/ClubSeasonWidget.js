"use client";
import Link from "next/link";
import SeasonStat from "./SeasonStat";
import { PERIODS } from "@/lib/clubSeasonWidget";

// Saison d'une équipe (esprit widget équipe API-Sports) : forme, anneaux,
// bilan domicile / extérieur, attaque et défense, buts et cartons par tranche
// de 15 minutes, plus larges victoire et défaite.
const RESULT_TONE = { V: "bg-emerald-500 text-white", N: "bg-slate-400 text-slate-950", D: "bg-red-500 text-white" };
const average = (value) => (value == null ? "–" : value.toLocaleString("fr-BE", { maximumFractionDigits: 1 }));

function SplitBar({ label, home, away }) {
  return <tr className="border-t border-line/10 text-sm"><th scope="row" className="py-2 text-left font-medium text-muted">{label}</th><td className="px-2 py-2 text-center font-bold tabular-nums">{home}</td><td className="px-2 py-2 text-center font-bold tabular-nums">{away}</td></tr>;
}

function Histogram({ title, rows, series }) {
  const max = Math.max(1, ...rows.flatMap((row) => series.map(([key]) => row[key])));
  return <section className="rounded-2xl border border-line/10 bg-bg/35 p-3">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-content">{title}</h4><span className="flex gap-3 text-xs text-muted">{series.map(([key, label, color]) => <span key={key} className="inline-flex items-center gap-1.5"><span className={`inline-block h-2.5 w-2.5 rounded-sm ${color}`} />{label}</span>)}</span></div>
    <div className="grid grid-cols-7 items-end gap-1.5" style={{ height: 96 }}>{rows.map((row, index) => <div key={PERIODS[index]} className="flex h-full items-end justify-center gap-0.5" title={`${PERIODS[index]}′ : ${series.map(([key, label]) => `${row[key]} ${label.toLowerCase()}`).join(", ")}`}>
      {series.map(([key, , color]) => <span key={key} className={`w-full max-w-3 rounded-t ${color}`} style={{ height: `${row[key] ? Math.max(6, (row[key] / max) * 100) : 0}%` }} />)}
    </div>)}</div>
    <div className="mt-1 grid grid-cols-7 gap-1.5 text-center text-[9px] tabular-nums text-muted">{PERIODS.map((period) => <span key={period}>{period}</span>)}</div>
    <details className="mt-3 border-t border-line/10 pt-2"><summary className="cursor-pointer text-xs font-semibold text-muted hover:text-content">Voir les chiffres par période</summary><table className="mt-2 w-full text-sm"><thead><tr className="text-xs text-muted"><th scope="col" className="pb-2 text-left font-medium">Minutes</th>{series.map(([key, label]) => <th key={key} scope="col" className="pb-2 text-right font-medium">{label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={PERIODS[index]} className="border-t border-line/10"><th scope="row" className="py-1.5 text-left font-medium text-muted">{PERIODS[index]}′</th>{series.map(([key]) => <td key={key} className="py-1.5 text-right font-bold tabular-nums">{row[key]}</td>)}</tr>)}</tbody></table></details>
  </section>;
}

function Score({ entry, clubs, clubId, label, tone }) {
  if (!entry) return null;
  const { match } = entry;
  const opponent = clubs[match.home_club_id === clubId ? match.away_club_id : match.home_club_id];
  return <Link prefetch={false} href={`/matchs/${match.id}`} className="flex items-center gap-2 rounded-xl border border-line/10 bg-bg/40 p-2.5 text-xs transition hover:border-accent/40">
    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-black uppercase ${tone}`}>{label}</span>
    <b className="tabular-nums">{entry.goalsFor} – {entry.goalsAgainst}</b>
    <span className="min-w-0 truncate text-muted">{match.home_club_id === clubId ? "contre" : "à"} {opponent?.name || "adversaire"}</span>
  </Link>;
}

export default function ClubSeasonWidget({ summary, clubs = {}, clubId, competitionName, seasonLabel }) {
  if (!summary) return <p className="text-sm text-muted">Aucune statistique disponible.</p>;
  const { home, away, total } = summary;
  const topFormation = summary.formations[0];
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs text-muted">{[competitionName, seasonLabel].filter(Boolean).join(" · ")} · {summary.played} match{summary.played > 1 ? "s" : ""}</span>
      <span className="flex items-center gap-1" aria-label="Forme (5 derniers matchs)">{summary.form.map(({ result, match }) => <Link prefetch={false} key={match.id} href={`/matchs/${match.id}`} title={`${match.home_score}-${match.away_score}`} className={`flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-black ${RESULT_TONE[result]}`}>{result}</Link>)}</span>
    </div>

    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <SeasonStat label="Victoires" value={`${summary.winShare} %`} detail={`${total.wins} sur ${summary.played} matchs`} />
      <SeasonStat label="Sans encaisser" value={`${summary.cleanSheetShare} %`} detail={`${summary.cleanSheets} match${summary.cleanSheets > 1 ? "s" : ""}`} />
      <SeasonStat label="Formation la plus utilisée" value={topFormation?.formation || "—"} detail={topFormation ? `${topFormation.count} match${topFormation.count > 1 ? "s" : ""} · ${topFormation.share} % des compositions connues` : "Non renseignée"} />
      <SeasonStat label="Possession moyenne" value={summary.possession == null ? "—" : `${Math.round(summary.possession)} %`} detail={summary.possession == null ? "Non renseignée" : "Données disponibles"} />
    </dl>

    <div className="grid gap-3 lg:grid-cols-2">
      <section className="rounded-2xl border border-line/10 bg-bg/35 p-3">
        <h4 className="mb-3 text-sm font-bold">Bilan domicile / extérieur</h4>
        <table className="w-full table-fixed"><thead><tr className="text-xs text-muted"><th scope="col" className="w-1/2 pb-2 text-left font-medium">Bilan</th><th scope="col" className="px-1 pb-2 text-center font-semibold">Domicile</th><th scope="col" className="px-1 pb-2 text-center font-semibold">Extérieur</th></tr></thead><tbody>
          <SplitBar label="Victoires" home={home.wins} away={away.wins} />
          <SplitBar label="Nuls" home={home.draws} away={away.draws} />
          <SplitBar label="Défaites" home={home.losses} away={away.losses} />
          <SplitBar label="Buts marqués" home={home.goalsFor} away={away.goalsFor} />
          <SplitBar label="Buts encaissés" home={home.goalsAgainst} away={away.goalsAgainst} />
        </tbody></table>
        <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line/10 pt-2 text-center text-[10px] uppercase tracking-wider text-muted">
          <span><b className="block text-base normal-case text-content">{total.wins}-{total.draws}-{total.losses}</b>V-N-D</span>
          <span><b className="block text-base text-content">{average(summary.averageFor)}</b>buts / match</span>
          <span><b className="block text-base text-content">{average(summary.averageAgainst)}</b>encaissés / match</span>
        </div>
      </section>
      <div className="space-y-3">
        <Histogram title="Buts par tranche de minutes" rows={summary.goalsByPeriod} series={[["scored", "Marqués", "bg-accent"], ["conceded", "Encaissés", "bg-slate-400"]]} />
        <Histogram title="Cartons par tranche de minutes" rows={summary.cardsByPeriod} series={[["yellow", "Jaunes", "bg-yellow-300"], ["red", "Rouges", "bg-red-500"]]} />
      </div>
    </div>

    {(summary.biggestWin || summary.biggestLoss) && <div className="grid gap-2 sm:grid-cols-2">
      <Score entry={summary.biggestWin} clubs={clubs} clubId={clubId} label="Plus large victoire" tone="bg-emerald-500/15 text-emerald-300" />
      <Score entry={summary.biggestLoss} clubs={clubs} clubId={clubId} label="Plus lourde défaite" tone="bg-red-500/15 text-red-300" />
    </div>}
    <p className="text-xs leading-5 text-muted">{summary.cleanSheets} match{summary.cleanSheets > 1 ? "s" : ""} sans encaisser, {summary.failedToScore} sans marquer{summary.shots != null ? ` · ${average(summary.shots)} tirs par match (${average(summary.shotsOnGoal)} cadrés)` : ""}. Les détails par minute et les moyennes utilisent les données disponibles.</p>
  </div>;
}
