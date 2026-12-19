import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { matchSubstitution } from "@/lib/matchLineup";

function ChangePlayer({ player, entering }) {
  const Icon = entering ? ArrowUpRight : ArrowDownRight;
  const name = player.name || "Joueur non renseigné";
  return <span className="flex items-start gap-1.5 text-left leading-snug">
    <Icon className={`mt-px h-3.5 w-3.5 shrink-0 ${entering ? "text-emerald-500" : "text-rose-500"}`} aria-hidden />
    {player.number != null && <span className="min-w-[1.25rem] shrink-0 rounded bg-line/10 px-0.5 text-center text-[10px] font-black tabular-nums text-content">
      <span className="sr-only">Numéro </span>{player.number}
    </span>}
    <span className="min-w-0 break-words">
      <span className="sr-only">{entering ? "Entrée de " : "Sortie de "}</span>
      {player.id ? <Link href={`/players/${player.id}`} prefetch={false} className="font-semibold hover:text-accent hover:underline">{name}</Link>
        : <span className={player.name ? "font-semibold" : "text-muted"}>{name}</span>}
    </span>
  </span>;
}

export function SubstitutionPair({ change }) {
  return <span className="grid gap-1">
    <ChangePlayer player={change.incoming} entering />
    <ChangePlayer player={change.outgoing} entering={false} />
  </span>;
}

export default function MatchSubstitutions({ events, rows, players, home, away }) {
  if (!events.some((event) => event.type === "sub")) return null;
  const groups = new Map([[home?.id, []], [away?.id, []], [null, []]]);
  for (const event of events) {
    const change = matchSubstitution(event, rows, players);
    if (!change) continue;
    const key = change.clubId && groups.has(change.clubId) ? change.clubId : null;
    groups.get(key).push({ ...change, id: event.id });
  }
  const teams = [home, away].filter((club) => club?.id && groups.get(club.id)?.length);
  if (groups.get(null).length) teams.push(null);
  return <section aria-labelledby="match-substitutions-title">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 id="match-substitutions-title" className="text-sm font-black">Remplacements</h3>
      <p className="flex items-center gap-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1"><ArrowUpRight size={14} className="text-emerald-500" aria-hidden />Entrée</span>
        <span className="inline-flex items-center gap-1"><ArrowDownRight size={14} className="text-rose-500" aria-hidden />Sortie</span>
      </p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      {teams.map((club) => <div key={club?.id || "unknown"} className="overflow-hidden rounded-xl border border-line/15 bg-surface">
        <h4 className="flex items-center gap-2 border-b border-line/10 px-3 py-2 text-xs font-bold">{club?.logo_url && <img src={club.logo_url} alt="" className="h-5 w-5 object-contain" />}{club?.name || "Équipe non renseignée"}</h4>
        <ul className="divide-y divide-line/10">
          {groups.get(club?.id || null).map((change) => <li key={change.id} className="grid grid-cols-[2.4rem_minmax(0,1fr)] items-center gap-2 px-3 py-2 text-xs">
            <span className="font-bold tabular-nums text-muted">{change.minute || "—"}</span>
            <SubstitutionPair change={change} />
          </li>)}
        </ul>
      </div>)}
    </div>
  </section>;
}
