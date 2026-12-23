"use client";
import Link from "next/link";
import { useState } from "react";
import { legendZones, zoneAt } from "@/lib/standingsZones";
import StandingMovement from "./StandingMovement";

export default function StandingsTable({ standings, clubs, zones = [], L = (k, d) => d, entityLabel = null, highlight = () => false, movement = null }) {
  const [detail, setDetail] = useState(false);
  const zoneFor = (pos) => zoneAt(zones, pos);
  const name = (id) => clubs[id]?.name || "—";
  return (
    <div className="min-w-0">
      {standings.length > 0 && <button type="button" aria-pressed={detail} onClick={() => setDetail(!detail)} className="mb-1 min-h-11 rounded-lg px-2 text-xs font-semibold text-muted underline underline-offset-4 hover:text-content md:hidden">
        {detail ? "Masquer les victoires, nuls et défaites" : "Voir les victoires, nuls et défaites"}
      </button>}
      <div className="rounded-2xl border border-line/10 bg-gradient-to-b from-surface to-bg/30 shadow-[0_18px_45px_-30px_rgba(0,0,0,0.9)]">
        <table className="w-full table-fixed text-sm md:table-auto">
          <thead className="bg-surface2/80 text-[11px] uppercase tracking-wider text-muted"><tr>
            <th scope="col" className="rounded-tl-2xl px-2 py-3 text-left md:min-w-[180px] md:px-3">{entityLabel || L("std.club", "Club")}</th>
            <th scope="col" className="w-8 md:w-auto md:px-2" title="Matchs joués">{L("std.played", "J")}</th>
            <th scope="col" className="hidden px-2 md:table-cell" title="Victoires">{L("std.won", "G")}</th>
            <th scope="col" className="hidden px-2 md:table-cell" title="Nuls">{L("std.drawn", "N")}</th>
            <th scope="col" className="hidden px-2 md:table-cell" title="Défaites">{L("std.lost", "P")}</th>
            <th scope="col" className="w-10 md:w-auto md:px-2" title="Différence de buts">{L("std.gd", "Diff")}</th>
            <th scope="col" className="w-12 rounded-tr-2xl md:w-auto md:px-3">{L("std.pts", "Pts")}</th>
          </tr></thead>
          <tbody>
            {standings.map((r, i) => {
              const z = zoneFor(i + 1);
              const hl = highlight(r.club);
              return (
                <tr key={r.club} className={`border-t border-line/10 text-center transition-colors ${hl ? "bg-gradient-to-r from-red-500/[0.14] via-amber-300/[0.05] to-transparent shadow-[inset_3px_0_0_rgba(252,211,77,.9)]" : "hover:bg-white/[0.035]"}`}>
                  <th scope="row" className="px-2 py-2.5 text-left font-normal md:px-3">
                    <span className="flex items-center gap-1.5 md:gap-2">
                      <span className="flex shrink-0 flex-col items-center gap-0.5 md:flex-row md:gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[11px] font-black md:h-7 md:w-7" style={z ? { borderColor: `${z.color}80`, background: `${z.color}22`, color: z.color } : { borderColor: "rgba(148,163,184,0.5)", background: "rgba(148,163,184,0.2)", color: "rgb(226,232,240)" }}>{i + 1}</span>
                        <StandingMovement movement={movement?.changes[r.club]} />
                      </span>
                      <Link prefetch={false} href={`/clubs/${r.club}`} className={`flex min-w-0 items-center gap-1.5 font-semibold hover:text-accent md:gap-2 ${hl ? "text-amber-100" : ""}`}>
                        {clubs[r.club]?.logo_url && <img src={clubs[r.club].logo_url} className="h-5 w-5 shrink-0 object-contain md:h-6 md:w-6" alt="" />}
                        <span className="min-w-0 text-xs leading-snug [overflow-wrap:anywhere] md:text-sm">{name(r.club)}{hl && <span className="ml-1" title="Club belge">🇧🇪</span>}</span>
                      </Link>
                    </span>
                    {detail && <span className="ml-[1.875rem] mt-1 flex flex-wrap gap-x-2 text-[10px] tabular-nums text-muted md:hidden">
                      <span aria-label={`${r.won} victoires`}>{r.won} V</span><span aria-label={`${r.drawn} nuls`}>{r.drawn} N</span><span aria-label={`${r.lost} défaites`}>{r.lost} D</span>
                    </span>}
                  </th>
                  <td className="text-xs tabular-nums text-muted md:px-2 md:text-sm">{r.played}</td><td className="hidden px-2 md:table-cell">{r.won}</td><td className="hidden px-2 md:table-cell">{r.drawn}</td><td className="hidden px-2 md:table-cell">{r.lost}</td><td className="text-xs font-medium tabular-nums md:px-2 md:text-sm">{r.gd > 0 ? `+${r.gd}` : r.gd}</td><td className="md:px-3"><span className="inline-flex min-w-8 justify-center rounded-lg bg-white/[0.06] px-1.5 py-1 text-xs font-black tabular-nums md:min-w-9 md:text-sm">{r.pts}</span></td>
                </tr>
              );
            })}
            {standings.length === 0 && <tr><td colSpan="7" className="p-4 text-center text-muted">{L("std.empty", "Classement vide.")}</td></tr>}
          </tbody>
        </table>
      </div>
      {movement && <p className="mt-2 text-xs text-muted">Évolution depuis le début de la journée {movement.round}.</p>}
      {zones?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
          {legendZones(zones).map((z, i) => <span key={i} className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded" style={{ background: z.color }} />{z.label}</span>)}
        </div>
      )}
    </div>
  );
}
