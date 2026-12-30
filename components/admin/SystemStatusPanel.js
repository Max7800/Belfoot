"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, Database, RefreshCw, ServerCog, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";

function StatusIcon({ ok }) {
  return ok ? <CheckCircle2 size={16} className="shrink-0 text-emerald-400" /> : <XCircle size={16} className="shrink-0 text-red-400" />;
}

function StatusList({ rows, empty = "Aucun contrôle disponible." }) {
  return <div className="divide-y divide-line/10 overflow-hidden rounded-xl border border-line/10 bg-surface">{rows.map((row) => <div key={row.label || `${row.module}-${row.version}`} className="flex items-start gap-3 p-3 text-sm"><StatusIcon ok={row.ok ?? row.applied} /><div className="min-w-0 flex-1"><b className="block text-xs font-semibold">{row.label || `${row.module} · ${row.version}`}</b>{row.detail && <span className="mt-0.5 block break-words text-[11px] text-muted">{row.detail}</span>}{row.applied_at && <span className="mt-0.5 block text-[10px] text-muted">Appliquée le {new Date(row.applied_at).toLocaleString("fr-BE")}</span>}</div>{row.required === false && <span className="rounded-full bg-white/5 px-2 py-0.5 text-[9px] uppercase text-muted">optionnel</span>}</div>)}{!rows.length && <div className="p-4 text-sm text-muted">{empty}</div>}</div>;
}

// Ce qu'un visiteur pourrait remarquer, le plus grave d'abord. Vert : rien trouvé.
function DataHealth({ checks, transfers }) {
  const found = (checks || []).filter((check) => check.total > 0);
  const clear = (checks || []).filter((check) => !check.total);
  const day = (value) => new Date(value).toLocaleString("fr-BE", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return <section className="mb-6"><h2 className="mb-2 text-lg font-bold">Santé des données</h2>
    {!checks ? <p className="rounded-xl border border-line/10 p-3 text-sm text-muted">Contrôle indisponible pour le moment.</p> : <>
      {found.length > 0 && <ul className="divide-y divide-line/10 overflow-hidden rounded-xl border border-line/10 bg-surface">{found.map((check) => <li key={check.key}><details className="group p-3">
        <summary className="flex cursor-pointer list-none items-start gap-3 text-sm"><AlertTriangle size={16} className={`mt-0.5 shrink-0 ${check.level === "alert" ? "text-amber-400" : "text-muted"}`} /><span className="min-w-0 flex-1"><b>{check.title}</b><span className="block text-xs leading-5 text-muted">{check.text}</span></span><b className="tabular-nums">{check.total}</b></summary>
        <ul className="mt-2 list-disc space-y-1 pl-11 text-xs leading-5 text-muted">{check.examples.map((example) => <li key={example}>{example}</li>)}{check.total > check.examples.length && <li>et {check.total - check.examples.length} autre(s)</li>}</ul>
      </details></li>)}</ul>}
      {clear.length > 0 && <p className="mt-3 flex items-start gap-2 text-sm text-muted"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" /><span>Rien à signaler : {clear.map((check) => check.title.toLowerCase()).join(", ")}.</span></p>}
    </>}
    {transfers?.at && <div className="mt-4 rounded-xl border border-line/10 p-3 text-sm"><b>Mercato</b><p className="mt-1 text-xs leading-5 text-muted">Dernière lecture : {day(transfers.at)}.{transfers.moved?.length ? " Changements de club appliqués :" : " Aucun changement de club pour l’instant."}</p>{transfers.moved?.length > 0 && <ul className="mt-1 list-disc space-y-1 pl-5 text-xs leading-5 text-muted">{transfers.moved.map((move) => <li key={move}>{move}</li>)}</ul>}</div>}
  </section>;
}

export default function SystemStatusPanel() {
  const [state, setState] = useState({ loading: true, error: "", report: null });
  const load = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: "" }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch("/api/admin/system-status", { headers: { Authorization: `Bearer ${session?.access_token || ""}` }, cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
      setState({ loading: false, error: "", report: payload });
    } catch (error) {
      setState((current) => ({ ...current, loading: false, error: error.message || String(error) }));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const report = state.report;
  const requiredEnvironmentOk = report?.environment?.filter((item) => item.required).every((item) => item.ok);
  const schemaOk = report?.checks?.every((item) => item.ok);
  const migrationsOk = report?.migrations?.every((item) => item.applied);
  const ready = Boolean(requiredEnvironmentOk && schemaOk && migrationsOk);

  return (
    <div>
      <div className="mb-5 flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Fiabilité des données</p><h1 className="mt-1 text-2xl font-black">Préparation 2026</h1><p className="mt-1 max-w-2xl text-sm text-muted">Contrôle en lecture seule de la base et de la configuration. Cette page ne lance aucun job et ne consomme aucun appel API-Football.</p></div><button type="button" onClick={load} disabled={state.loading} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-line/15 bg-surface px-3 py-2 text-xs font-bold hover:border-accent/40 disabled:opacity-50"><RefreshCw size={14} className={state.loading ? "animate-spin" : ""} />Actualiser</button></div>

      {state.error && <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-400/25 bg-red-500/10 p-4 text-sm text-red-200"><AlertTriangle size={18} className="shrink-0" /><div><b>Contrôle impossible</b><p className="mt-1 text-xs opacity-80">{state.error}</p></div></div>}
      {state.loading && !report && <div className="flex items-center gap-3 rounded-xl border border-line/10 bg-surface p-5 text-sm text-muted"><CircleDashed size={18} className="animate-spin" />Analyse de la configuration…</div>}

      {report && <>
        <DataHealth checks={report.data_health} transfers={report.transfers} />
        <section className="mb-6"><h2 className="mb-2 text-lg font-bold">Joueurs alignés, match non compté (30 derniers jours)</h2><p className="mb-3 text-sm leading-6 text-muted">La composition officielle ou un remplacement dit qu’ils ont joué, mais leur feuille n’a pas de minute. Le site relit chaque match deux fois tout seul. Après deux relectures, le fournisseur n’a pas la donnée.</p>
          {!report.unrecorded_players ? <p className="rounded-xl border border-line/10 p-3 text-sm text-muted">Contrôle indisponible pour le moment.</p>
            : !report.unrecorded_players.length ? <p className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm"><CheckCircle2 size={16} className="shrink-0 text-emerald-400" />Aucun joueur oublié.</p>
              : <ul className="max-h-80 divide-y divide-line/10 overflow-auto rounded-xl border border-line/10 bg-surface">{report.unrecorded_players.map((row) => <li key={`${row.match_id}${row.club}${row.player}${row.shirt}`} className="flex items-center justify-between gap-3 p-3 text-sm"><a href={`/matchs/${row.match_id}`} className="min-w-0"><b className="block truncate">{row.player}{row.club ? `, ${row.club}` : ""}</b><span className="block truncate text-xs text-muted">{new Date(row.kickoff).toLocaleDateString("fr-BE")} · {row.competition} · {row.started ? "titulaire" : "entré en jeu"}{row.player_external_id ? "" : " · sans identifiant"}</span></a><span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-bold ${row.rereads >= 2 ? "bg-amber-400/15 text-amber-200" : "bg-line/10 text-muted"}`}>{row.rereads >= 2 ? "à vérifier" : row.rereads ? "relu 1 fois" : "en attente"}</span></li>)}</ul>}
        </section>
        <section className="mb-6"><h2 className="mb-2 text-lg font-bold">Synchronisations et sources</h2><p className="mb-3 text-sm text-muted">Derniers états enregistrés. Les contrôles sont en lecture seule ; les jobs affichés proviennent des 100 dernières exécutions et ne couvrent pas nécessairement toutes les cibles.</p>
          {report.sync_health ? <><div className="divide-y divide-line/10 rounded-xl border border-line/10 bg-surface">{report.sync_health.snapshots.map((row) => <div key={row.label} className="p-3 text-sm"><b>{row.label}</b> · <span>{({ ok: "à jour", attention: "à vérifier", error: "erreur", missing: "aucun instantané valide", stale: "vérification ancienne", disabled: "désactivé" })[row.status]}</span><p className="mt-1 text-xs text-muted">Dernière tentative : {row.attempted ? new Date(row.attempted).toLocaleString("fr-BE") : "inconnue"} · Dernière réussite : {row.success ? new Date(row.success).toLocaleString("fr-BE") : "aucune"}{row.extra ? ` · ${row.extra}` : ""}{row.error ? ` · ${row.error}` : ""}</p></div>)}</div>
          <h3 className="mb-2 mt-4 font-bold">Tirages internationaux</h3><p className="mb-2 text-xs text-muted">Échéances recensées manuellement : toutes les compétitions ne sont pas couvertes.</p><div className="divide-y divide-line/10 rounded-xl border border-line/10 bg-surface">{(report.sync_health.internationalDraws || []).map((draw) => <div key={draw.id} className="p-3 text-sm"><b>{draw.title}</b> · {new Date(draw.at).toLocaleString("fr-BE")} · <span className="text-amber-300">{!draw.automatic ? "source automatique à préparer" : draw.status === "error" ? `échec du relevé : ${draw.error}` : draw.status === "partial" ? "dernière réponse incomplète · tirage précédent conservé" : draw.status === "available" ? "tirage relevé" : draw.status === "upcoming" ? "surveillance prévue après le tirage" : "surveillance configurée · en attente de groupes complets"}</span> · <a className="underline" href={draw.source} target="_blank" rel="noreferrer">source UEFA</a>{draw.attemptedAt && <p className="mt-1 text-xs text-muted">Dernière tentative : {new Date(draw.attemptedAt).toLocaleString("fr-BE")}</p>}</div>)}{!report.sync_health.internationalDraws?.length && <p className="p-3 text-sm text-muted">Aucune échéance recensée.</p>}</div>
          <h3 className="mb-2 mt-4 font-bold">Derniers jobs par cible</h3><div className="max-h-80 overflow-auto rounded-xl border border-line/10 bg-surface">{report.sync_health.jobs.map((job) => <div key={`${job.job_key}:${job.target_key}`} className="border-b border-line/10 p-3 text-xs"><b>{job.job_key}</b> · {job.target_key || "global"} · {job.status} · tentative : {job.started_at ? new Date(job.started_at).toLocaleString("fr-BE") : "date inconnue"} · dernière réussite parmi les 100 exécutions : {job.last_success_at ? new Date(job.last_success_at).toLocaleString("fr-BE") : "non trouvée"}{job.detail && <p className="mt-1 text-muted">{job.detail}</p>}</div>)}{!report.sync_health.jobs.length && <p className="p-3 text-sm text-muted">Aucune exécution enregistrée.</p>}</div></> : <p className="text-sm text-red-300">État des synchronisations indisponible.</p>}
        </section>
        <div className={`mb-6 flex items-start gap-3 rounded-2xl border p-4 ${ready ? "border-emerald-400/25 bg-emerald-400/10" : "border-amber-400/25 bg-amber-400/10"}`}>{ready ? <CheckCircle2 size={22} className="shrink-0 text-emerald-300" /> : <AlertTriangle size={22} className="shrink-0 text-amber-300" />}<div><b className="block">{ready ? "Fondations techniques prêtes" : "Quelques points restent à vérifier"}</b><p className="mt-1 text-xs text-muted">La présence d'une saison 2026 et l'activation du direct restent volontaires : elles ne doivent être faites qu'après l'abonnement API-Football.</p></div></div>

        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{[
          [report.data.competitions, "Compétitions"], [report.data.public_competitions, "Publiques"], [report.data.seasons, "Saisons"], [report.data.seasons_2026, "Saisons 2026"], [report.data.tracked_players, "Belges suivis"], [report.data.live_competitions, "Direct activé"],
        ].map(([value, label]) => <div key={label} className="rounded-xl border border-line/10 bg-surface p-3"><div className="text-xl font-black">{value}</div><div className="text-[10px] text-muted">{label}</div></div>)}</div>

        <div className="grid gap-6 xl:grid-cols-2">
          <section><h2 className="mb-2 flex items-center gap-2 text-sm font-bold"><ServerCog size={16} className="text-accent" />Configuration Vercel</h2><StatusList rows={report.environment} /></section>
          <section><h2 className="mb-2 flex items-center gap-2 text-sm font-bold"><Database size={16} className="text-accent" />Capacités de la base</h2><StatusList rows={report.checks} /></section>
          <section className="xl:col-span-2"><h2 className="mb-2 flex items-center gap-2 text-sm font-bold"><Database size={16} className="text-accent" />Migrations enregistrées</h2><p className="mb-2 text-xs text-muted">Les anciennes migrations n'étaient pas toutes enregistrées. Leurs fonctions sont donc contrôlées ci-dessus directement dans le schéma.</p><StatusList rows={report.migrations} /></section>
        </div>
        {report.errors?.length > 0 && <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs text-amber-200">{report.errors.join(" · ")}</div>}
        <p className="mt-4 text-right text-[10px] text-muted">Dernier contrôle : {new Date(report.generated_at).toLocaleString("fr-BE")}</p>
      </>}
    </div>
  );
}
