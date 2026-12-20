"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { competitionTabs, displaySeason, matchDetails, share } from "@/lib/playerSeasonWidget";
import SeasonStat from "./SeasonStat";
import { shareTone } from "@/lib/playerSeasons";
import { confirmedCleanSheets, finalizedPlayerRows } from "@/lib/finalMatchSeasonStats";

// Statistiques d'un joueur par compétition (esprit widget API-Sports) :
// pastilles de compétitions, chiffres clés, puis détail des
// matchs importés en « Saison complète » (tirs, passes, duels, dribbles…).
function Card({ title, ring, ringLabel, ringTone, rows }) {
  return <section className="rounded-2xl border border-line/10 bg-bg/35 p-4">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-content">{title}</h4>{ring !== undefined && <span className="rounded-lg border-l-2 bg-surface px-2 py-1 text-xs font-bold text-content" style={{ borderLeftColor: ringTone }}>{ring == null ? "—" : `${ring} %`} {ringLabel}</span>}</div>
    <dl className="space-y-2 text-sm">{rows.map(([label, value]) => <div key={label} className="flex items-center justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="font-bold tabular-nums text-content">{value}</dd></div>)}</dl>
  </section>;
}

export default function PlayerStatsWidget({ player, stats = [], performances = [], matches = [], competitions = {}, clubs = {}, competitionLinks = {}, goalkeeper = false }) {
  const tabs = useMemo(() => competitionTabs(stats), [stats]);
  const [selected, setSelected] = useState(null);
  const tab = tabs.find((item) => item.competitionId === selected) || tabs[0];
  const cleanSheets = useMemo(() => {
    if (!goalkeeper || !player || !tab) return null;
    const fixtures = matches.filter((match) => match.competition_id === tab.competitionId);
    if (!finalizedPlayerRows(performances, fixtures, [player]).length) return null;
    return confirmedCleanSheets(performances, fixtures, [player])[player.id] || 0;
  }, [goalkeeper, player, tab, performances, matches]);
  const details = useMemo(() => {
    if (!tab) return null;
    const competitionOf = Object.fromEntries(matches.map((match) => [match.id, match.competition_id]));
    return matchDetails(performances.filter((row) => String(competitionOf[row.match_id] ?? row.competition_id) === String(tab.competitionId)));
  }, [tab, performances, matches]);
  if (!tab) return <p className="rounded-2xl border border-dashed border-line/15 bg-surface/40 p-5 text-sm text-muted">Pas encore de statistiques de saison.</p>;
  const competition = competitions[tab.competitionId];
  const href = competitionLinks[String(tab.competitionId)];
  const clubNames = tab.clubIds.map((id) => clubs[id]?.name).filter(Boolean).join(", ");
  return <div className="overflow-hidden rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/40">
    {tabs.length > 1 && <div className="flex gap-1 overflow-x-auto border-b border-line/10 p-2 [scrollbar-width:none]" role="tablist" aria-label="Compétitions">{tabs.map((item) => {
      const active = item.competitionId === tab.competitionId;
      const itemCompetition = competitions[item.competitionId];
      return <button key={item.competitionId} type="button" role="tab" aria-selected={active} onClick={() => setSelected(item.competitionId)} className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${active ? "border-accent/50 bg-accent/10 text-accent" : "border-line/10 text-muted hover:text-content"}`}>{itemCompetition?.logo_url && <img src={itemCompetition.logo_url} alt="" className="h-4 w-4 object-contain" />}{itemCompetition?.name || "Compétition"}<span className="rounded-full bg-white/[0.07] px-1.5 text-[9px]">{item.appearances}</span></button>;
    })}</div>}
    <div className="p-4">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        {competition?.logo_url && <img src={competition.logo_url} alt="" className="h-7 w-7 object-contain" />}
        <div className="min-w-0"><div className="truncate text-sm font-black">{href ? <Link href={href} className="hover:text-accent">{competition?.name}</Link> : competition?.name || "Compétition"}</div><div className="truncate text-[11px] text-muted">{[clubNames, tab.seasons.map((season) => displaySeason(season, competition)).join(", ")].filter(Boolean).join(" · ")}</div></div>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <SeasonStat value={tab.appearances} label="Matchs" detail={`${tab.lineups} titulaire${tab.lineups > 1 ? "s" : ""}`} />
        <SeasonStat value={tab.minutes} label="Minutes" detail={tab.appearances ? `${Math.round(tab.minutes / tab.appearances)} / match` : null} />
        <SeasonStat value={tab.goals} label="Buts" />
        <SeasonStat value={tab.assists} label="Passes décisives" />
        <SeasonStat value={tab.rating == null ? "—" : tab.rating.toFixed(1)} label="Note moyenne" />
        <SeasonStat value={`${tab.yellow} / ${tab.red}`} label="Cartons" detail="Jaunes / rouges" />
      </dl>
      {tab.matchSheetFloor ? <p className="mt-3 text-xs text-muted">Bilan rapproché des feuilles de match disponibles : minimum connu, couverture possiblement partielle.</p> : tab.fromMatchSheets && <p className="mt-3 text-xs text-muted">Bilan calculé à partir des feuilles de match disponibles.</p>}
      {details ? <>
        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2"><h4 className="text-base font-black">Détail des matchs</h4><p className="text-xs text-muted">Données disponibles pour {details.matches} match{details.matches > 1 ? "s" : ""} dans cette compétition.</p></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {goalkeeper && <Card title="Gardien" rows={[["Arrêts", details.goalkeeper.saves], ["Buts encaissés", details.goalkeeper.conceded], ["Clean sheets confirmées", cleanSheets ?? "—"]]} />}
          <Card title="Tirs" ring={share(details.shots.on, details.shots.total)} ringTone={shareTone("shots", share(details.shots.on, details.shots.total))} ringLabel="cadrés" rows={[["Tirs", details.shots.total], ["Cadrés", details.shots.on], ["Penaltys marqués", details.penalties.scored]]} />
          <Card title="Passes" ring={share(details.passes.accurate, details.passes.total)} ringTone={shareTone("passes", share(details.passes.accurate, details.passes.total))} ringLabel="réussies" rows={[["Passes", details.passes.total], ["Réussies", details.passes.accurate], ["Passes clés", details.passes.key]]} />
          <Card title="Duels" ring={share(details.duels.won, details.duels.total)} ringTone={shareTone("duels", share(details.duels.won, details.duels.total))} ringLabel="gagnés" rows={[["Duels", details.duels.total], ["Gagnés", details.duels.won]]} />
          <Card title="Dribbles" ring={share(details.dribbles.success, details.dribbles.attempts)} ringTone={shareTone("dribbles", share(details.dribbles.success, details.dribbles.attempts))} ringLabel="réussis" rows={[["Tentés", details.dribbles.attempts], ["Réussis", details.dribbles.success]]} />
          <Card title="Défense" rows={[["Tacles", details.defence.tackles], ["Interceptions", details.defence.interceptions], ["Tirs contrés", details.defence.blocks]]} />
          <Card title="Fautes" rows={[["Subies", details.fouls.drawn], ["Commises", details.fouls.committed]]} />
        </div>
        <p className="mt-3 text-xs leading-5 text-muted">Repères indicatifs : vert = bon, ambre = moyen, rose = faible ; un tiret indique qu’aucun pourcentage ne peut être calculé.</p>
      </> : <p className="mt-4 rounded-xl border border-dashed border-line/15 p-3 text-xs text-muted">Le détail par match (tirs, passes, duels…) n’est pas encore disponible pour cette compétition.</p>}
    </div>
  </div>;
}
