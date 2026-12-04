// Même présentation pour les chiffres clés d'un joueur ou d'un club.
export default function SeasonStat({ label, value, detail }) {
  return <div className="min-w-0 rounded-xl border border-line/10 bg-bg/35 p-3 sm:p-4">
    <dt className="text-xs font-semibold text-muted">{label}</dt>
    <dd className="mt-1 text-xl font-black tabular-nums text-content sm:text-2xl">{value}</dd>
    {detail && <span className="mt-1 block text-xs text-muted">{detail}</span>}
  </div>;
}
