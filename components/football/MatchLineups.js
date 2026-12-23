"use client";
import Link from "next/link";
import { useState } from "react";
import LineupPitch from "./LineupPitch";
import { lineupOutfieldKits, positionLetter, ratingBadge, teamLineup } from "@/lib/matchLineup";

// Compositions (esprit widget API-Sports) : terrain, puis entraîneurs,
// formations, titulaires et remplaçants des deux équipes face à face.
function PlayerLine({ row, side }) {
  const letter = positionLetter(row.position);
  const rating = row.rating != null && <b className={`rounded px-1 text-[10px] leading-4 tabular-nums ${ratingBadge(row.rating)}`}>{row.rating.toFixed(1)}</b>;
  const name = <span className="min-w-0 break-words">{row.player_name || "Joueur"}{row.captain ? " (C)" : ""}</span>;
  const number = <span className="shrink-0 tabular-nums text-muted">({row.number ?? "–"})</span>;
  const pos = <b className="w-3 shrink-0 text-center text-[10px] text-muted">{letter}</b>;
  const body = side === "home" ? <>{pos}{name}{number}<span className="ml-auto">{rating}</span></> : <><span className="mr-auto">{rating}</span>{number}{name}{pos}</>;
  const cls = `flex min-w-0 items-center gap-1.5 py-1 text-xs ${side === "away" ? "justify-end text-right" : ""}`;
  return row.player_id ? <Link prefetch={false} href={`/players/${row.player_id}`} className={`${cls} hover:text-accent`}>{body}</Link> : <div className={cls}>{body}</div>;
}

function Section({ title, children }) {
  return <section className="border-t border-line/10 first:border-t-0">
    <h3 className="bg-white/[0.03] py-2 text-center text-[11px] font-black uppercase tracking-[0.18em] text-muted">{title}</h3>
    <div className="px-3 py-2 sm:px-4">{children}</div>
  </section>;
}

function Players({ home, away, mobileSide }) {
  const length = Math.max(home.length, away.length);
  const mobile = mobileSide === "home" ? home : away;
  if (!length) return <p className="py-2 text-sm text-muted">Aucun joueur renseigné.</p>;
  return <>
    <div className="divide-y divide-line/10 md:hidden">
      {mobile.length ? mobile.map((row) => <PlayerLine key={row.id} row={row} side="home" />) : <p className="py-2 text-sm text-muted">Aucun joueur renseigné.</p>}
    </div>
    <div className="hidden grid-cols-2 gap-x-4 md:grid">
      {Array.from({ length }, (_, index) => [<div key={`h${index}`} className="min-w-0">{home[index] && <PlayerLine row={home[index]} side="home" />}</div>, <div key={`a${index}`} className="min-w-0">{away[index] && <PlayerLine row={away[index]} side="away" />}</div>])}
    </div>
  </>;
}

const KIT_LABEL = { match: "Maillot", club: "Couleur du club" };

function TeamHeading({ club, team, kit, label }) {
  return <div className="min-w-0 rounded-xl border border-line/15 bg-surface px-2.5 py-2 sm:px-3">
    <div className="flex items-start gap-2">
      {club?.logo_url && <img src={club.logo_url} alt="" className="h-6 w-6 shrink-0 object-contain sm:h-8 sm:w-8" />}
      <div className="min-w-0">
        <div className="text-xs font-black sm:text-sm">{club?.name || label}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
          <span className="font-bold tabular-nums text-content">{team.formation || "—"}</span>
          {(team.starters.length > 0 || team.colors.player.shirt) && <span className="inline-flex items-center gap-1">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm border" style={{ backgroundColor: kit.shirt, borderColor: kit.border }} />
            {KIT_LABEL[kit.source] || "Repère"}
          </span>}
        </div>
        {team.coach?.name && <p className="mt-1 text-[11px] text-muted">{team.coach.name}</p>}
      </div>
    </div>
  </div>;
}

export default function MatchLineups({ homeClub, awayClub, lineups = [], rows = [], labels = {}, pitchOnly = false, onOpen, children }) {
  const [pickedSide, setPickedSide] = useState(null);
  const lineupFor = (club) => lineups.find((row) => row.club_id === club?.id) || null;
  const home = teamLineup({ rows: rows.filter((row) => row.club_id === homeClub?.id), lineup: lineupFor(homeClub) });
  const away = teamLineup({ rows: rows.filter((row) => row.club_id === awayClub?.id), lineup: lineupFor(awayClub) });
  if (!home.starters.length && !away.starters.length) return <div className="space-y-4">
    {(!pitchOnly || labels.startersEmpty) && <p className="rounded-2xl border border-dashed border-line/15 p-5 text-center text-sm text-muted">{labels.startersEmpty || "Composition non disponible."}</p>}
    {children}
  </div>;
  const kits = lineupOutfieldKits(home.colors.player, away.colors.player, homeClub?.primary_color, awayClub?.primary_color);
  const mobileSide = pickedSide || (home.starters.length ? "home" : "away");
  const mobileTeam = mobileSide === "home" ? home : away;
  const sides = [["home", homeClub, home, labels.home || "Domicile"], ["away", awayClub, away, labels.away || "Extérieur"]];
  return <div className="space-y-4">
    <div className="hidden grid-cols-2 gap-3 md:grid">
      <TeamHeading club={homeClub} team={home} kit={kits.home} label={labels.home || "Domicile"} />
      <TeamHeading club={awayClub} team={away} kit={kits.away} label={labels.away || "Extérieur"} />
    </div>
    <div className="md:hidden">
      <div role="group" aria-label="Équipe affichée" className="mb-2 grid grid-cols-2 gap-2">
        {sides.map(([side, club, , label]) => <button key={side} type="button" aria-pressed={mobileSide === side} onClick={() => setPickedSide(side)} className={`min-h-11 min-w-0 break-words rounded-xl border px-2 py-1.5 text-xs font-bold ${mobileSide === side ? "border-accent/60 bg-accent/10 text-content" : "border-line/15 bg-surface text-muted"}`}>{club?.name || label}</button>)}
      </div>
      {sides.filter(([side]) => side === mobileSide).map(([side, club, team, label]) => <TeamHeading key={side} club={club} team={team} kit={kits[side]} label={label} />)}
      {!mobileTeam.lines.length && <p className="mt-2 text-sm text-muted">Composition non disponible pour cette équipe.</p>}
    </div>
    <LineupPitch home={home} away={away} kits={kits} mobileSide={mobileSide} />
    {pitchOnly ? onOpen && <button type="button" onClick={onOpen} className="rounded-full border border-line/15 px-3 py-1.5 text-xs font-bold text-content hover:border-accent/40">Voir les compositions complètes →</button> : <>
    {children}
    <div className="overflow-hidden rounded-2xl border border-line/10 bg-surface/70">
      <Section title={labels.starters || "Titulaires"}><Players home={home.starters} away={away.starters} mobileSide={mobileSide} /></Section>
      {(home.bench.length > 0 || away.bench.length > 0) && <Section title={labels.bench || "Remplaçants"}><Players home={home.bench} away={away.bench} mobileSide={mobileSide} /></Section>}
    </div>
    </>}
  </div>;
}
