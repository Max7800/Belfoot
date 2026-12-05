export default function StandingMovement({ movement }) {
  if (!Number.isInteger(movement) || movement === 0) return null;
  const label = `${movement > 0 ? "Monte" : "Descend"} de ${Math.abs(movement)} place${Math.abs(movement) > 1 ? "s" : ""}`;
  return <span aria-label={label} title={label} className={`inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold tabular-nums ${movement > 0 ? "text-emerald-400" : "text-red-400"}`}><span aria-hidden="true">{movement > 0 ? "▲" : "▼"}</span>{Math.abs(movement)}</span>;
}
