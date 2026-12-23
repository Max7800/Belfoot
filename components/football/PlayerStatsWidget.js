"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { competitionTabs, matchDetails, share } from "@/lib/playerSeasonWidget";
import { shareTone } from "@/lib/playerSeasons";
import { confirmedCleanSheets, finalizedPlayerRows } from "@/lib/finalMatchSeasonStats";
import { Heading, Logo, focus } from "./BelgianTiles";

const ALL = "all";
const decimal = (value) => value == null ? "–" : value.toLocaleString("fr-BE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const plural = (value, word) => value > 1 ? `${word}s` : word;

// Une saison en un seul panneau : la compétition au choix, ses chiffres sur une ligne, puis
// le détail des matchs. Les barres montrent la part réussie, les nombres disent sur combien.
function Ratio({ label, done, total, metric }) {
  const percent = share(done, total);
  return <div>
    <div className="flex items-baseline justify-between gap-2 text-sm"><dt className="font-semibold">{label}</dt><dd className="tabular-nums text-muted"><b className="text-content">{done}</b> sur {total}{percent != null && <b className="ml-2 inline-block w-11 text-right text-content">{percent} %</b>}</dd></div>
    <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line/10"><div className="h-full rounded-full" style={{ width: `${percent || 0}%`, backgroundColor: shareTone(metric, percent) }} /></div>
  </div>;
}

export default function PlayerStatsWidget({ player, stats = [], performances = [], matches = [], competitions = {}, competitionLinks = {}, goalkeeper = false, title, updatedAt = null }) {
  const tabs = useMemo(() => competitionTabs(stats), [stats]);
  const [selected, setSelected] = useState(ALL);
  const tab = tabs.length === 1 ? tabs[0] : tabs.find((item) => item.competitionId === selected) || null;
  // « Toutes » : les compétitions de club réunies, note pondérée par les matchs.
  const summary = useMemo(() => {
    if (tab) return tab;
    const total = (key) => tabs.reduce((sum, item) => sum + (item[key] || 0), 0);
    const rated = tabs.filter((item) => item.rating != null);
    const weight = rated.reduce((sum, item) => sum + Math.max(1, item.appearances), 0);
    return { ...Object.fromEntries(["appearances", "lineups", "minutes", "goals", "assists", "yellow", "red"].map((key) => [key, total(key)])), rating: weight ? rated.reduce((sum, item) => sum + item.rating * Math.max(1, item.appearances), 0) / weight : null,
      matchSheetFloor: tabs.some((item) => item.matchSheetFloor), fromMatchSheets: tabs.some((item) => item.fromMatchSheets) };
  }, [tab, tabs]);
  const shownIds = useMemo(() => new Set((tab ? [tab] : tabs).map((item) => String(item.competitionId))), [tab, tabs]);
  const cleanSheets = useMemo(() => {
    if (!goalkeeper || !player) return null;
    const fixtures = matches.filter((match) => shownIds.has(String(match.competition_id)));
    if (!finalizedPlayerRows(performances, fixtures, [player]).length) return null;
    return confirmedCleanSheets(performances, fixtures, [player])[player.id] || 0;
  }, [goalkeeper, player, shownIds, performances, matches]);
  const details = useMemo(() => {
    const competitionOf = Object.fromEntries(matches.map((match) => [match.id, match.competition_id]));
    return matchDetails(performances.filter((row) => shownIds.has(String(competitionOf[row.match_id] ?? row.competition_id))));
  }, [shownIds, performances, matches]);

  const heading = <Heading id="saison" icon={BarChart3} color="text-emerald-500" title={title} text={updatedAt ? `Compétitions de club. Mis à jour le ${updatedAt}.` : "Compétitions de club."} />;
  if (!tabs.length || !summary.appearances) return <section aria-labelledby="saison">{heading}<p className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-5 text-sm text-muted">Aucune minute relevée cette saison dans les compétitions que nous suivons.</p></section>;
  const href = tab ? competitionLinks[String(tab.competitionId)] : null;
  const figures = [
    [summary.appearances, plural(summary.appearances, "match"), summary.lineups > 0 ? `${summary.lineups} fois titulaire` : null],
    [summary.minutes.toLocaleString("fr-BE"), "minutes", summary.appearances ? `${Math.round(summary.minutes / summary.appearances)} par match` : null],
    ...(goalkeeper && cleanSheets != null ? [[cleanSheets, "sans encaisser", null]] : []),
    [summary.goals, plural(summary.goals, "but"), null], [summary.assists, plural(summary.assists, "passe"), null], [decimal(summary.rating), "note", null],
  ];
  const cards = [summary.yellow > 0 && `${summary.yellow} ${plural(summary.yellow, "jaune")}`, summary.red > 0 && `${summary.red} ${plural(summary.red, "rouge")}`].filter(Boolean).join(", ");
  const numbers = details && [
    ...(goalkeeper ? [["Arrêts", details.goalkeeper.saves], ["Buts encaissés", details.goalkeeper.conceded]] : []),
    ["Passes clés", details.passes.key], ["Tacles", details.defence.tackles], ["Interceptions", details.defence.interceptions], ["Tirs contrés", details.defence.blocks],
    ["Fautes subies", details.fouls.drawn], ["Fautes commises", details.fouls.committed], ...(details.penalties.scored > 0 ? [["Penaltys marqués", details.penalties.scored]] : []),
  ];
  return <section aria-labelledby="saison">
    {heading}
    {tabs.length > 1 && <div role="group" aria-label="Compétition" className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">{[{ competitionId: ALL, appearances: null }, ...tabs].map((item) => {
      const active = item.competitionId === ALL ? !tab : tab?.competitionId === item.competitionId;
      const competition = competitions[item.competitionId];
      return <button key={item.competitionId} type="button" aria-pressed={active} onClick={() => setSelected(item.competitionId)} className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${focus} ${active ? "border-accent/50 bg-accent/10" : "border-line/10 bg-surface text-muted hover:border-accent/40 hover:text-content"}`}><Logo url={competition?.logo_url} />{item.competitionId === ALL ? "Toutes" : competition?.name || "Compétition"}{item.appearances != null && <span className="font-normal text-muted">{item.appearances}</span>}</button>;
    })}</div>}
    <div className="rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/60">
      <dl className={`grid gap-y-4 p-4 text-center ${figures.length > 5 ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-5"}`}>{figures.map(([value, label, detail]) => <div key={label} className="flex min-w-0 flex-col"><dt className="order-2 text-[11px] text-muted sm:text-xs">{label}</dt><dd className="text-xl font-black leading-7 tabular-nums sm:text-2xl">{value}</dd>{detail && <dd className="order-3 text-[11px] leading-4 text-muted">{detail}</dd>}</div>)}</dl>
      {details && <div className="grid gap-x-8 gap-y-5 border-t border-line/10 p-4 lg:grid-cols-2">
        <dl className="grid gap-3.5"><Ratio label="Passes réussies" done={details.passes.accurate} total={details.passes.total} metric="passes" /><Ratio label="Duels gagnés" done={details.duels.won} total={details.duels.total} metric="duels" />{(!goalkeeper || details.dribbles.attempts > 0) && <Ratio label="Dribbles réussis" done={details.dribbles.success} total={details.dribbles.attempts} metric="dribbles" />}{(!goalkeeper || details.shots.total > 0) && <Ratio label="Tirs cadrés" done={details.shots.on} total={details.shots.total} metric="shots" />}</dl>
        <dl className="grid grid-cols-2 content-start gap-x-6 text-sm">{numbers.map(([label, value]) => <div key={label} className="flex items-baseline justify-between gap-2 border-b border-line/10 py-2"><dt className="text-muted">{label}</dt><dd className="font-black tabular-nums">{value}</dd></div>)}</dl>
      </div>}
      <p className="border-t border-line/10 px-4 py-3 text-xs leading-5 text-muted">
        {[cards && `Cartons : ${cards}.`, details ? `Détail connu pour ${details.matches} ${plural(details.matches, "match")}.` : "Le détail des matchs (passes, duels, tirs) n’est pas encore disponible.",
          summary.matchSheetFloor ? "Bilan rapproché des feuilles de match : un minimum connu." : summary.fromMatchSheets ? "Bilan calculé à partir des feuilles de match." : null].filter(Boolean).join(" ")}
        {href && <> <Link prefetch={false} href={href} className="font-bold text-content underline underline-offset-4">Voir {competitions[tab.competitionId]?.name}</Link></>}
      </p>
    </div>
  </section>;
}
