import { matchComparison } from "@/lib/matchComparison";

const POSSESSION = ["possession", "Possession", "%"];
const SHOTS = [
  ["shots_total", "Tirs"],
  ["shots_on_goal", "Tirs cadrés"],
  ["expected_goals", "Buts attendus (xG)", "xg"],
  ["shots_off_goal", "Tirs non cadrés"],
  ["shots_blocked", "Tirs contrés"],
  ["shots_inside_box", "Tirs dans la surface"],
  ["shots_outside_box", "Tirs hors de la surface"],
  ["goalkeeper_saves", "Arrêts des gardiens"],
];
const BALL = [
  ["passes_total", "Passes"],
  ["passes_accurate", "Passes réussies"],
  ["pass_accuracy", "Précision des passes", "%"],
  ["corners", "Corners"],
  ["offsides", "Hors-jeu"],
];
const DISCIPLINE = [["fouls", "Fautes"], ["yellow", "Cartons jaunes"], ["red", "Cartons rouges"]];

const SIDE = { home: "bg-rose-500", away: "bg-sky-500" };
const CARD = "rounded-xl border border-line/15 bg-surface px-3 py-3 sm:px-4";
const NUMBER = new Intl.NumberFormat("fr-BE", { maximumFractionDigits: 1 });
const DECIMAL = new Intl.NumberFormat("fr-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function display(value, unit) {
  if (value == null) return "—";
  if (unit === "xg") return DECIMAL.format(value);
  return `${NUMBER.format(value)}${unit === "%" ? " %" : ""}`;
}

function Team({ club, name, side }) {
  const away = side === "away";
  return <div className={`flex min-w-0 items-center gap-2 ${away ? "flex-row-reverse text-right" : ""}`}>
    {club?.logo_url && <img src={club.logo_url} alt="" className="h-6 w-6 shrink-0 object-contain sm:h-8 sm:w-8" />}
    <span className="min-w-0 break-words text-xs font-black sm:text-sm">{name}</span>
    <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${SIDE[side]}`} />
  </div>;
}

function Possession({ metric, names }) {
  const total = metric.homeWidth + metric.awayWidth;
  return <div className="rounded-xl border border-line/15 bg-bg/50 px-3 py-3 sm:px-4">
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <b className="text-xl tabular-nums text-content"><span className="sr-only">{names.home} </span>{display(metric.home, "%")}</b>
      <h3 className="text-xs font-bold text-muted">Possession</h3>
      <b className="text-right text-xl tabular-nums text-content"><span className="sr-only">{names.away} </span>{display(metric.away, "%")}</b>
    </div>
    {metric.comparable && total > 0 && <div aria-hidden className="mt-2 flex h-2 overflow-hidden rounded-full bg-line/10">
      <span className={SIDE.home} style={{ width: `${metric.homeWidth / total * 100}%` }} />
      <span className={SIDE.away} style={{ width: `${metric.awayWidth / total * 100}%` }} />
    </div>}
  </div>;
}

function StatRow({ metric, names }) {
  return <div className="py-2">
    <div className="grid grid-cols-[3.1rem_minmax(0,1fr)_3.1rem] items-baseline gap-2 text-sm tabular-nums sm:grid-cols-[3.8rem_minmax(0,1fr)_3.8rem]">
      <b className={metric.leader === "home" ? "font-black text-content" : "font-semibold text-muted"}>
        <span className="sr-only">{names.home} </span>{display(metric.home, metric.unit)}
      </b>
      <span className="text-center text-xs font-semibold leading-snug text-content">{metric.label}</span>
      <b className={`text-right ${metric.leader === "away" ? "font-black text-content" : "font-semibold text-muted"}`}>
        <span className="sr-only">{names.away} </span>{display(metric.away, metric.unit)}
      </b>
    </div>
    {metric.comparable && <div aria-hidden className="mt-1 grid grid-cols-2 gap-1">
      <div className="flex h-1 justify-end overflow-hidden rounded-full bg-line/10"><span className={SIDE.home} style={{ width: `${metric.homeWidth}%` }} /></div>
      <div className="flex h-1 overflow-hidden rounded-full bg-line/10"><span className={SIDE.away} style={{ width: `${metric.awayWidth}%` }} /></div>
    </div>}
  </div>;
}

export default function MatchTeamStats({ homeClub, awayClub, rows = [], compact = false, empty = "Statistiques collectives pas encore disponibles." }) {
  const home = rows.find((row) => row.club_id === homeClub?.id);
  const away = rows.find((row) => row.club_id === awayClub?.id);
  const comparisons = (fields) => fields.map(([field, label, unit]) => ({ field, label, unit, ...matchComparison(field, home?.[field], away?.[field]) }))
    .filter((metric) => metric.home != null || metric.away != null);
  const [possession] = comparisons([POSSESSION]);
  const shots = comparisons(compact ? SHOTS.slice(0, 3) : SHOTS);
  const groups = [{ label: "Occasions", metrics: compact && !possession && !shots.length
    ? comparisons([...BALL, ...DISCIPLINE]).slice(0, 3)
    : shots }];
  if (!compact) groups.push(
    { label: "Circulation du ballon", metrics: comparisons(BALL) },
    { label: "Discipline", metrics: comparisons(DISCIPLINE) },
  );
  const visible = groups.filter((group) => group.metrics.length);
  if (!possession && !visible.length) return <div className="rounded-2xl border border-dashed border-line/15 p-5 text-center text-sm text-muted">{empty}</div>;
  const names = { home: homeClub?.name || "Domicile", away: awayClub?.name || "Extérieur" };

  return <div className="space-y-3 rounded-2xl border border-line/10 bg-surface/40 p-3 sm:p-4">
    <div className="grid grid-cols-2 gap-3 px-1 pb-1">
      <Team club={homeClub} name={names.home} side="home" />
      <Team club={awayClub} name={names.away} side="away" />
    </div>
    {possession && <Possession metric={possession} names={names} />}
    {visible.length > 0 && <div className={`grid items-start gap-3 ${!compact && visible.length > 1 ? "md:grid-cols-2" : ""}`}>
      {visible.map(({ label, metrics }, index) => <section key={label} className={`${CARD} ${visible.length === 3 && index === 0 ? "md:row-span-2" : ""}`}>
        {!compact && <h3 className="mb-1 border-b border-line/10 pb-2 text-sm font-black text-content">{label}</h3>}
        {metrics.map((metric) => <StatRow key={metric.field} metric={metric} names={names} />)}
      </section>)}
    </div>}
  </div>;
}
