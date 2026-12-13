"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import siteConfig from "@/config/site";
import { JOB_CATALOG, jobPipelines } from "@/lib/jobCatalog";
import { LEASE_MS, PIPELINE_RUN_PUBLIC_COLUMNS, runState } from "@/lib/runLease";
import { jobSeasonOptions } from "@/lib/importPlan";
import { adminRequest, preflightSummary } from "@/lib/adminJobs";
import { updateSiteSettings } from "@/lib/siteSettings";
import ImageField from "@/components/ui/ImageField";
import { CLUB_SECTIONS } from "@/lib/clubSections";
import { normalizeStatsConfig } from "@/lib/statsSections";
import { normalizeHomeConfig } from "@/lib/homeSections";
import { normalizeBelgiansAbroadConfig } from "@/lib/belgiansAbroad";
import { DEFAULT_COMPETITION_HUB } from "@/lib/competitionHub";
import CompetitionPortalOrder from "./CompetitionPortalOrder";
import { normalizeNationalTeamsConfig } from "@/lib/nationalTeams";
import { normalizeProposeConfig } from "@/lib/propose";
import { normalizeRankings } from "@/lib/rankings";
import { uefaPointsDisplay } from "@/lib/rankingDisplay";
import { UEFA_COEFFICIENTS_ENABLED, UEFA_COEFFICIENTS_KEY } from "@/lib/uefaCoefficients";
import { invalidateTilesCache, TILE_SCOPES } from "@/lib/tiles";
import { COMPETITION_SCOPES, groupCompetitionsByScope } from "@/lib/competitionScopes";
import { healthItems, historyRows, resumableRuns, syncSections } from "@/lib/adminSync";
import { EXTRA_HISTORY_TARGETS } from "@/lib/divisionHistoryTargets";
import RbfaSelectionPreview from "./RbfaSelectionPreview";
import ProtectedCoaches from "./ProtectedCoaches";
import { removeReportedPost, resolveReport } from "@/lib/adminReports";

// Écriture sûre de site_settings (lib/siteSettings.js) : ne remplace que les
// clés données, sans effacer une écriture concurrente (cron, job, autre onglet).
async function saveSettings(patch) {
  try { await updateSiteSettings(supabase, patch); return { error: null }; } catch (error) { return { error }; }
}

function distinctProviderCompetitions(rows = []) {
  const grouped = new Map();
  for (const competition of rows) {
    const key = competition.provider && competition.external_id ? `${competition.provider}:${competition.external_id}` : competition.id;
    const current = grouped.get(key);
    const score = (competition.public_visible !== false ? 10 : 0) + (/^(jupiler|uefa)/i.test(competition.name || "") ? 1 : 0);
    if (!current || score > current.score) grouped.set(key, { competition, score });
  }
  return [...grouped.values()].map((entry) => entry.competition).sort((a, b) => (a.name || "").localeCompare(b.name || "", "fr"));
}

export function ProfilesPanel() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const load = () => supabase.from("profiles").select("*").order("created_at", { ascending: false }).then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, []);
  const setRole = async (r, role) => {
    setBusyId(r.id); setError("");
    const { error: rpcError } = await supabase.rpc("set_profile_role", { target_id: r.id, next_role: role });
    if (rpcError) setError(rpcError.message || "Le rôle n'a pas pu être modifié.");
    await load(); setBusyId(null);
  };
  return (<div><h2 className="mb-4 text-lg font-bold">Profils</h2>
    {error && <p role="alert" className="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
    <div className="divide-y divide-line/10 rounded-xl border border-line/10">
      {rows.map((r) => <div key={r.id} className="flex items-center gap-3 p-3 text-sm"><span className="flex-1 truncate">{r.username || String(r.id).slice(0, 8)}</span>
        <select aria-label={`Grade de ${r.username || "ce profil"}`} value={r.role} disabled={busyId === r.id} onChange={(e) => setRole(r, e.target.value)} className="rounded border border-line/10 bg-surface2 px-2 py-1 text-xs disabled:opacity-50"><option value="member">Membre</option><option value="writer">Rédacteur</option><option value="reviewer">Relecteur</option><option value="admin">Administrateur</option></select></div>)}
      {rows.length === 0 && <div className="p-4 text-sm text-muted">Aucun profil.</div>}
    </div></div>);
}

export function ReportsPanel() {
  const [rows, setRows] = useState([]);
  const [posts, setPosts] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = async () => {
    setLoading(true);
    try {
      const { data, error: readError } = await supabase.from("reports").select("*").eq("status", "open").order("created_at", { ascending: false });
      if (readError) throw readError;
      const list = data || [];
      const postIds = list.filter((r) => r.target_type === "forum_post").map((r) => r.target_id);
      let nextPosts = {};
      if (postIds.length) {
        const { data: pdata, error: postError } = await supabase.from("forum_posts").select("id,body,topic_id,author_name").in("id", postIds);
        if (postError) throw postError;
        nextPosts = Object.fromEntries((pdata || []).map((p) => [p.id, p]));
      }
      setRows(list); setPosts(nextPosts);
    } catch (e) { setError(`Lecture des signalements impossible : ${e.message || "erreur inconnue"}`); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const act = async (r, status) => {
    setBusy(r.id); setError("");
    try { await resolveReport(supabase, r, status); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(null); }
  };
  const removePost = async (r) => {
    if (!confirm("Supprimer le message signalé ?")) return;
    setBusy(r.id); setError("");
    try { await removeReportedPost(supabase, r); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(null); }
  };
  return (<div><h2 className="mb-4 text-lg font-bold">Signalements <span className="text-sm font-normal text-muted">({rows.length})</span></h2>
    {error && <p role="alert" className="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
    <div className="divide-y divide-line/10 rounded-xl border border-line/10">
      {rows.map((r) => {
        const post = r.target_type === "forum_post" ? posts[r.target_id] : null;
        return (
          <div key={r.id} className="p-3 text-sm">
            <div className="flex items-center gap-3">
              <span className="flex-1"><span className="text-xs uppercase tracking-wider text-muted">{r.target_type}</span> · {r.reason || "(sans motif)"}</span>
              <button disabled={busy !== null} onClick={() => act(r, "resolved")} className="text-green-400 disabled:opacity-50">Traiter</button>
              <button disabled={busy !== null} onClick={() => act(r, "dismissed")} className="text-muted disabled:opacity-50">Ignorer</button>
            </div>
            {post && (
              <div className="mt-2 rounded-lg border border-line/10 bg-surface2 p-2">
                <div className="text-[11px] text-muted">{post.author_name || "Membre"} :</div>
                <div className="whitespace-pre-wrap text-xs">{(post.body || "").slice(0, 300)}{(post.body || "").length > 300 ? "…" : ""}</div>
                <a href={`/forum/${post.topic_id}`} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-accent hover:underline">Voir dans le sujet ↗</a>
                <button disabled={busy !== null} onClick={() => removePost(r)} className="ml-3 text-xs text-red-300 hover:underline disabled:opacity-50">Supprimer le message</button>
              </div>
            )}
            {r.target_type === "forum_post" && !post && <div className="mt-1 text-[11px] text-muted">(message introuvable ou déjà supprimé)</div>}
          </div>
        );
      })}
      {rows.length === 0 && !error && <div className="p-4 text-sm text-muted">{loading ? "Chargement…" : "Aucun signalement."}</div>}
    </div></div>);
}

export function JobsPanel() {
  const [rows, setRows] = useState([]);
  const [season, setSeason] = useState("2024-2025");
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState("");
  const [comps, setComps] = useState([]);
  const [availableSeasons, setAvailableSeasons] = useState([]);
  const [importPlan, setImportPlan] = useState(null);
  const [compId, setCompId] = useState("");
  const [matchCap, setMatchCap] = useState(3);
  const [batchSize, setBatchSize] = useState(5);
  const [requestLimit, setRequestLimit] = useState(10);
  const [teamExternalId, setTeamExternalId] = useState("44");
  const [nationalCategory, setNationalCategory] = useState("senior");
  // Genre distinct de l'âge : « auto » = déduit du nom API (« Belgium U19 W » = femmes).
  const [nationalGender, setNationalGender] = useState("auto");
  const nationalGenderParam = nationalGender === "auto" ? null : nationalGender;
  const [pipelineRuns, setPipelineRuns] = useState([]);
  const [settingsData, setSettingsData] = useState({});
  const [openPanels, setOpenPanels] = useState(() => new Set());
  const togglePanel = (key) => setOpenPanels((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const sections = syncSections();
  const load = async () => {
    const [jobResult, pipelineResult, settingsResult] = await Promise.all([
      supabase.from("job_runs").select("*").order("started_at", { ascending: false }).limit(30),
      // Assez d'historique pour savoir si une exécution plus récente a réussi.
      supabase.from("pipeline_runs").select(PIPELINE_RUN_PUBLIC_COLUMNS).order("started_at", { ascending: false }).limit(60),
      supabase.from("site_settings").select("data").eq("id", 1).maybeSingle(),
    ]);
    setRows(jobResult.data || []);
    setPipelineRuns(pipelineResult.data || []);
    if (settingsResult.data) setSettingsData(settingsResult.data.data || {});
  };
  useEffect(() => {
    load();
    supabase.from("competitions").select("*").order("name").then(({ data }) => setComps(distinctProviderCompetitions(data || [])));
    supabase.from("seasons").select("competition_id,label").order("label", { ascending: false }).then(({ data }) => setAvailableSeasons(data || []));
    supabase.from("site_settings").select("data").eq("id", 1).maybeSingle().then(({ data }) => { setImportPlan(data?.data?.football_import_plan || null); setSettingsData(data?.data || {}); });
  }, []);
  // Façade commune (lib/adminJobs.js) : même session, mêmes erreurs, même texte de préflight.
  const jobParams = () => ({ season, competitionId: compId || null, matchCap, batchSize, requestLimit, teamExternalId, nationalCategory, nationalGender: nationalGenderParam });
  const callJob = (key, budget) => adminRequest("/api/admin/run-job", { key, ...jobParams(), requestLimit: budget ?? requestLimit });
  const callPipeline = (payload) => adminRequest("/api/admin/run-pipeline", { ...payload, ...jobParams() });
  const fetchPreflight = (payload) => adminRequest("/api/admin/job-preflight", { ...payload, ...jobParams() });
  const preflightText = preflightSummary;
  const run = async (key) => {
    if (JOB_CATALOG[key]?.target === "competition" && !compId) {
      setMsg("✗ Choisis une compétition : les imports globaux sont désactivés pour protéger le quota.");
      return;
    }
    setBusy(`preflight-${key}`); setMsg("⏳ Calcul du préflight…");
    try {
      const preflight = await fetchPreflight({ key });
      setMsg(preflightText(preflight));
      if (!preflight.ok || !window.confirm(`${JOB_CATALOG[key]?.label || key}\n\n${preflightText(preflight)}\n\nLancer la synchronisation ?`)) { setBusy(null); return; }
      setBusy(key); setMsg("⏳ Synchronisation en cours…");
      const d = await callJob(key); setMsg(`✓ ${key} : ${d.detail || "ok"}`);
    } catch (e) { setMsg(`✗ ${key} : ${e.message}`); }
    setBusy(null); load();
  };
  const simulate = async (p) => {
    if (!compId) {
      setMsg("✗ Choisis une compétition avant de simuler ce pipeline.");
      return;
    }
    setBusy(`preflight-${p.key}`); setMsg("⏳ Calcul du préflight du pipeline…");
    try { const preflight = await fetchPreflight({ pipelineKey: p.key }); setMsg(`🔎 ${p.label}\n${preflightText(preflight)}\n(Aucun appel provider n’a été lancé.)`); }
    catch (e) { setMsg(`✗ Préflight impossible : ${e.message}`); }
    setBusy(null);
  };
  const runPipeline = async (p, pipelineRunId = null) => {
    if (!pipelineRunId && !compId && !p.globalScope) {
      setMsg("✗ Choisis une compétition : un pipeline ne peut jamais viser tout le catalogue.");
      return;
    }
    if (!pipelineRunId) {
      setBusy(`preflight-${p.key}`); setMsg("⏳ Calcul du préflight du pipeline…");
      try {
        const preflight = await fetchPreflight({ pipelineKey: p.key });
        setMsg(preflightText(preflight));
        if (!preflight.ok || !window.confirm(`${p.label}\n\n${preflightText(preflight)}\n\nLancer le pipeline ?`)) { setBusy(null); return; }
      } catch (e) { setMsg(`✗ Préflight impossible : ${e.message}`); setBusy(null); return; }
    } else if (!window.confirm(`Reprendre « ${p.label} » ?\n\nLe pipeline garde son avancement. Le budget saisi (${requestLimit}) devient l'enveloppe encore disponible et n'efface pas les appels déjà consommés.`)) {
      return;
    }
    setBusy(p.key); setMsg(`⏳ ${pipelineRunId ? "Reprise" : "Exécution"} de ${p.label}…`);
    try {
      let result = await callPipeline(pipelineRunId ? { pipelineRunId } : { pipelineKey: p.key });
      let continuations = 0;
      while (result?.continuationRequired && result?.status === "paused") {
        continuations++;
        if (continuations > 200) throw new Error("Trop de lots successifs : recharge la page avant de reprendre");
        const progress = result.progress?.total ? `${result.progress.current}/${result.progress.total} ${result.progress.unit || "éléments"}` : "checkpoint enregistré";
        setMsg(`⏳ ${p.label} — ${progress}. Lancement automatique du lot suivant…`);
        await load();
        result = await callPipeline({ pipelineRunId: result.id, continuation: true });
      }
      if (result?.status === "paused") setMsg(`⏸ ${p.label} — ${result.detail || "pipeline en pause"} (${result.request_count || 0}/${result.request_limit} appels consommés).`);
      else setMsg(`✓ ${p.label} — terminé (${result.request_count || 0}/${result.request_limit} appels consommés).`);
    } catch (e) { setMsg(`✗ ${p.label} interrompu : ${e.message}. L’étape reste enregistrée et peut être reprise.`); }
    setBusy(null); load();
  };
  const latestQuota = rows.find((r) => r.quota_remaining != null)?.quota_remaining;
  // Saisons du plan d’import + saisons en base de la compétition (plus de liste figée).
  const seasonOptions = jobSeasonOptions({ plan: importPlan, availableSeasons, competitionId: compId, selected: season });
  const resumablePipelineRuns = resumableRuns(pipelineRuns);
  const dismissRun = async (runItem, label) => {
    if (!window.confirm(`Retirer « ${label} » de la liste des reprises ?\n\nL'avancement reste enregistré ; rien n'est relancé.`)) return;
    try { await adminRequest("/api/admin/pipeline-dismiss", { pipelineRunId: runItem.id }); setMsg(`✓ « ${label} » retiré de la liste.`); }
    catch (e) { setMsg(`✗ Retrait impossible : ${e.message}`); }
    load();
  };
  const TONE = { ok: "border-emerald-400/25 bg-emerald-400/5 text-emerald-200", warn: "border-amber-400/30 bg-amber-400/5 text-amber-200", error: "border-red-400/30 bg-red-500/10 text-red-200" };
  const setHistoryAuto = async (enabled) => {
    if (enabled && !window.confirm("Activer les historiques automatiques sur dix saisons pour les joueurs des effectifs connus de Pro League et le complément des cinq saisons des Belges à l'étranger ? Chaque passage Pro League utilise jusqu'à 20 appels pour les historiques et, pendant la vérification hebdomadaire des effectifs, jusqu'à 4 appels supplémentaires. Le lot est reporté si le quota connu est trop bas ; si la mesure est ancienne, un seul appel est autorisé. L'installation de la tâche planifiée est nécessaire.")) return;
    setBusy("history-auto");
    try {
      await updateSiteSettings(supabase, { football_jpl_history_enabled: enabled }, { expected: { football_jpl_history_enabled: settingsData.football_jpl_history_enabled } });
      setSettingsData((current) => ({ ...current, football_jpl_history_enabled: enabled }));
      setMsg(enabled ? "✓ Historiques automatiques activés." : "✓ Historiques automatiques désactivés.");
    } catch (error) { setMsg(`✗ Réglage impossible : ${error.message}`); }
    setBusy(null);
  };
  const setExtraHistoryAuto = async (target, enabled) => {
    setBusy(target.enabledKey);
    try {
      await updateSiteSettings(supabase, { [target.enabledKey]: enabled }, { expected: { [target.enabledKey]: settingsData[target.enabledKey] } });
      setSettingsData((current) => ({ ...current, [target.enabledKey]: enabled }));
      setMsg(`✓ Historiques ${target.label} ${enabled ? "activés" : "désactivés"}.`);
    } catch (error) { setMsg(`✗ Réglage impossible : ${error.message}`); }
    setBusy(null);
  };
  const pipelineRow = (p) => <div key={p.key} className="flex flex-wrap items-center gap-2 py-1.5">
    <button disabled={!!busy || (!compId && !p.globalScope)} onClick={() => runPipeline(p)} title={p.jobs.map((j) => JOB_CATALOG[j]?.label || j).join(" → ")} className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-1.5 text-sm font-bold text-accent disabled:opacity-50">{p.label}{busy === p.key ? " …" : ""}</button>
    {!p.globalScope && <button disabled={!!busy || !compId} onClick={() => simulate(p)} className="rounded-lg border border-line/20 px-2 py-1.5 text-xs text-muted hover:border-accent/40 disabled:opacity-50">Simuler</button>}
    <span className="min-w-0 flex-1 text-[11px] leading-4 text-muted">{p.globalScope ? "Tous les Belges, sans compétition à choisir. " : ""}{p.description}</span>
  </div>;
  const jobButton = (k) => <button key={k} disabled={!!busy || (JOB_CATALOG[k]?.target === "competition" && !compId)} onClick={() => run(k)} className="rounded border border-line/20 bg-surface2 px-3 py-1.5 text-sm font-bold disabled:opacity-50">{JOB_CATALOG[k]?.label || k}{busy === k ? " …" : ""}</button>;
  const fold = (key, title, hint, children) => <section className="mb-3 rounded-xl border border-line/10">
    <button type="button" onClick={() => togglePanel(key)} aria-expanded={openPanels.has(key)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left"><span className={`text-xs text-muted transition ${openPanels.has(key) ? "rotate-90" : ""}`}>▶</span><b className="text-sm">{title}</b><span className="text-[11px] text-muted">{hint}</span></button>
    {openPanels.has(key) && <div className="border-t border-line/10 p-3">{children}</div>}
  </section>;
  return (<div>
    <h2 className="mb-1 text-lg font-bold">Synchronisations</h2>
    <RbfaSelectionPreview />
    <p className="mb-4 text-xs leading-5 text-muted">Résultats, statistiques, compositions, faits, entraîneurs, nouvelles campagnes et Belges à l&apos;étranger se mettent à jour tout seuls. Ici : leur état, et les quelques actions qui restent à lancer à la main.</p>

    <section className="mb-4">
      <div className="mb-2 text-xs font-black uppercase tracking-wider text-muted">Santé des automatismes</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{healthItems(settingsData, rows).map((item) => <div key={item.key} className={`rounded-xl border px-3 py-2 text-xs ${TONE[item.status]}`}><b className="block text-[13px] text-content">{item.status === "ok" ? "✓" : item.status === "warn" ? "⚠" : "✗"} {item.label}</b><span className="mt-0.5 block leading-4">{item.detail}</span></div>)}</div>
      <button disabled={!!busy} onClick={() => setHistoryAuto(settingsData.football_jpl_history_enabled !== true)} className="mt-2 rounded-lg border border-line/20 px-3 py-1.5 text-xs font-bold disabled:opacity-50">{settingsData.football_jpl_history_enabled === true ? "Désactiver" : "Activer"} les historiques automatiques Pro League</button>
      {EXTRA_HISTORY_TARGETS.map((target) => <button key={target.enabledKey} disabled={!!busy} onClick={() => setExtraHistoryAuto(target, settingsData[target.enabledKey] === false)} className="ml-2 mt-2 rounded-lg border border-line/20 px-3 py-1.5 text-xs font-bold disabled:opacity-50">{settingsData[target.enabledKey] !== false ? "Désactiver" : "Activer"} les historiques automatiques {target.label}</button>)}
    </section>

    <ProtectedCoaches />
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line/10 bg-surface/60 p-3">
      <select value={compId} onChange={(e) => setCompId(e.target.value)} aria-label="Compétition" className="rounded border border-line/10 bg-surface2 px-2 py-1 text-sm"><option value="">Choisir une compétition…</option>{(() => {
        // Taxonomie partagée avec le plan d'import : Belgique / Europe / Étranger (par pays) / Sélections.
        const byName = (a, b) => a.name.localeCompare(b.name);
        const buckets = groupCompetitionsByScope(comps, byName);
        const opt = (c) => <option key={c.id} value={c.id}>{c.live_enabled ? "🔴 " : ""}{c.name}{c.ext?.country ? ` · ${c.ext.country}` : ""}</option>;
        return COMPETITION_SCOPES.flatMap((scope) => {
          if (scope.key === "etranger") {
            return Object.keys(buckets.etranger).sort((a, b) => a.localeCompare(b)).map((country) => (
              <optgroup key={`etr-${country}`} label={`${scope.icon} ${country}`}>{buckets.etranger[country].map(opt)}</optgroup>
            ));
          }
          const scopeRows = buckets[scope.key] || [];
          if (!scopeRows.length) return [];
          return [<optgroup key={scope.key} label={`${scope.icon} ${scope.label}`}>{scopeRows.map(opt)}</optgroup>];
        });
      })()}</select>
      <label className="text-xs text-muted">Saison</label>
      <select value={season} onChange={(e) => setSeason(e.target.value)} className="w-32 rounded border border-line/10 bg-surface2 px-2 py-1 text-sm">{seasonOptions.map((label) => <option key={label} value={label}>{label}</option>)}</select>
      <label className="text-xs text-muted">Budget d&apos;appels</label>
      <input type="number" min="1" max="5000" value={requestLimit} onFocus={(e) => e.target.select()} onChange={(e) => setRequestLimit(e.target.value === "" ? "" : Math.max(1, Math.min(5000, Number(e.target.value) || 1)))} onBlur={() => setRequestLimit((value) => Math.max(1, Math.min(5000, Number(value) || 1)))} className="w-20 rounded border border-line/10 bg-surface2 px-2 py-1 text-sm" />
      {latestQuota != null && <span className="ml-auto rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300" title="Quota restant lu lors de la dernière synchronisation">≈ {latestQuota} appels restants</span>}
    </div>

    {msg && <p className="mb-3 whitespace-pre-line rounded border border-line/10 bg-surface p-2 text-sm text-muted">{msg}</p>}

    {resumablePipelineRuns.map((runItem) => {
      const definition = jobPipelines().find((item) => item.key === runItem.pipeline_key);
      if (!definition) return null;
      // Même règle de bail que le serveur (lib/runLease.js). Indicatif seulement :
      // la route run-pipeline reste seule juge d'une reprise.
      const state = runState(runItem);
      const recentlyRunning = state === "active";
      const stateLabel = { active: "En cours", abandoned: "Abandonné (bail expiré)", paused: "En pause", error: "En erreur" }[state] || state;
      const used = Number(runItem.request_count) || 0;
      const available = Math.max(0, (Number(runItem.request_limit) || 0) - used);
      return <div key={runItem.id} className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-2 text-xs text-amber-200"><span className="flex-1"><b>{stateLabel}</b> · « {definition.label} » · étape {Math.min((runItem.next_step || 0) + 1, definition.jobs.length)}/{definition.jobs.length} · {used}/{runItem.request_limit} appels · {available} disponibles{runItem.detail ? ` · ${runItem.detail}` : ""}</span><button disabled={!!busy || recentlyRunning} title={recentlyRunning ? `Exécution encore active ; reprise possible après ${LEASE_MS / 1000} s sans battement.` : "Reprendre à l’étape enregistrée"} onClick={() => runPipeline(definition, runItem.id)} className="rounded border border-amber-300/40 px-2 py-1 font-bold disabled:opacity-50">{recentlyRunning ? "En cours…" : "Reprendre"}</button>{!recentlyRunning && <button disabled={!!busy} onClick={() => dismissRun(runItem, definition.label)} title="Rien à reprendre : retirer ce bloc de la liste" className="rounded border border-line/20 px-2 py-1 text-muted hover:text-content disabled:opacity-50">Retirer</button>}</div>;
    })}

    <section className="mb-3 rounded-xl border border-accent/20 bg-accent/5 p-3">
      <div className="mb-1 text-xs font-black uppercase tracking-wider text-accent">Actions courantes</div>
      <div className="divide-y divide-line/10">{sections.common.pipelines.map(pipelineRow)}</div>
      <div className="mt-2 flex flex-wrap gap-2">{sections.common.jobs.map(jobButton)}</div>
      <p className="mt-2 text-[11px] leading-5 text-muted">Chaque lancement affiche d&apos;abord son coût estimé et respecte le budget saisi. Une relance identique est bloquée tant que la première travaille.</p>
    </section>

    {fold("catchup", "Rattrapages ponctuels", "une fois par saison au plus", <div className="divide-y divide-line/10">{sections.catchup.map(pipelineRow)}</div>)}

    {fold("advanced", "Avancé", "doublons des automatismes, jobs isolés, sélections", <>
      <div className="mb-3 flex flex-wrap items-center gap-2"><label className="text-xs text-muted">Max matchs</label><input type="number" min="1" max="20" value={matchCap} onChange={(e) => setMatchCap(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} className="w-16 rounded border border-line/10 bg-surface2 px-2 py-1 text-sm" /><label className="text-xs text-muted">Lot joueurs</label><input type="number" min="1" max="25" value={batchSize} onChange={(e) => setBatchSize(Math.max(1, Math.min(25, Number(e.target.value) || 1)))} className="w-16 rounded border border-line/10 bg-surface2 px-2 py-1 text-sm" /></div>
      <div className="mb-3 divide-y divide-line/10">{sections.advanced.pipelines.map(pipelineRow)}</div>
      <div className="mb-3 flex flex-wrap gap-2">{sections.advanced.jobs.map(jobButton)}</div>
      <div className="rounded-xl border border-amber-400/15 bg-amber-400/5 p-3"><div className="mb-2 text-xs font-black uppercase tracking-wider text-amber-300">Sélection par identifiant d&apos;équipe</div><div className="flex flex-wrap items-center gap-2"><label className="text-xs text-muted">ID équipe API</label><input value={teamExternalId} onChange={(e) => setTeamExternalId(e.target.value.replace(/\D/g, ""))} placeholder="ID" className="w-20 rounded border border-line/10 bg-surface2 px-2 py-1 text-sm" /><label className="text-xs text-muted">Catégorie</label><select value={nationalCategory} onChange={(e) => setNationalCategory(e.target.value)} className="rounded border border-line/10 bg-surface2 px-2 py-1 text-sm"><option value="senior">Équipe A</option><option value="u21">U21</option><option value="u19">U19</option><option value="u17">U17</option><option value="u16">U16</option><option value="u15">U15</option></select><label className="text-xs text-muted">Genre</label><select value={nationalGender} onChange={(e) => setNationalGender(e.target.value)} className="rounded border border-line/10 bg-surface2 px-2 py-1 text-sm"><option value="auto">Selon l&apos;API</option><option value="men">Hommes</option><option value="women">Femmes</option></select>{sections.targeted.map((k) => <button key={k} disabled={!!busy || (JOB_CATALOG[k]?.target === "competition" && !compId) || (JOB_CATALOG[k]?.target === "national" && !teamExternalId)} onClick={() => run(k)} className="rounded border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-sm font-bold text-amber-100 disabled:opacity-50">{JOB_CATALOG[k]?.label || k}{busy === k ? " …" : ""}</button>)}</div></div>
    </>)}

    <p className="mt-4 text-xs text-muted">Le détail de chaque exécution est dans l&apos;onglet « Historique ».</p>
  </div>);
}

// Historique lisible des exécutions (lib/adminSync.js) : avant le 30/10/2026, cet
// onglet affichait le même panneau que « Synchronisations ».
export function SyncHistoryPanel() {
  const [runs, setRuns] = useState([]);
  const [competitions, setCompetitions] = useState({});
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [openId, setOpenId] = useState(null);
  const load = async () => {
    const [jobResult, competitionResult] = await Promise.all([
      supabase.from("job_runs").select("*").order("started_at", { ascending: false }).limit(80),
      supabase.from("competitions").select("id,name"),
    ]);
    setRuns(jobResult.data || []);
    setCompetitions(Object.fromEntries((competitionResult.data || []).map((row) => [row.id, row])));
  };
  useEffect(() => { load(); }, []);
  const tone = { ok: "bg-emerald-500/15 text-emerald-300", error: "bg-red-500/15 text-red-300", running: "bg-sky-500/15 text-sky-300", paused: "bg-amber-400/15 text-amber-200", timeout: "bg-red-500/10 text-red-300" };
  const label = { ok: "OK", error: "Erreur", running: "En cours", paused: "En pause", timeout: "Expiré" };
  const rowsShown = historyRows(runs, competitions, { errorsOnly });
  return (<div>
    <div className="mb-3 flex flex-wrap items-center gap-3"><h2 className="text-lg font-bold">Historique</h2><span className="text-xs text-muted">80 dernières exécutions, manuelles et automatiques</span><label className="ml-auto flex items-center gap-1.5 text-xs"><input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} />Erreurs seulement</label><button type="button" onClick={load} className="rounded border border-line/20 px-2 py-1 text-xs">Actualiser</button></div>
    <div className="overflow-hidden rounded-xl border border-line/10">
      {rowsShown.map((row) => <div key={row.id} className="border-b border-line/10 last:border-0">
        <button type="button" onClick={() => setOpenId(openId === row.id ? null : row.id)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left text-sm hover:bg-white/[0.02] sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,10rem)_5rem_6rem_9rem]">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${tone[row.status] || "bg-surface2 text-muted"}`}>{label[row.status] || row.status}</span>
          <span className="min-w-0 truncate font-bold">{row.label}</span>
          <span className="hidden truncate text-xs text-muted sm:block">{row.competition || "—"}</span>
          <span className="hidden text-right text-xs tabular-nums text-muted sm:block">{row.calls ? `${row.calls} appels` : "—"}</span>
          <span className="hidden text-right text-xs tabular-nums text-muted sm:block">{row.duration || "—"}</span>
          <span className="text-right text-xs tabular-nums text-muted">{row.startedAt ? new Date(row.startedAt).toLocaleString("fr-BE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""}</span>
        </button>
        {openId === row.id && <p className="whitespace-pre-line break-words bg-surface/60 px-3 py-2 text-xs leading-5 text-muted">{row.competition ? `${row.competition} · ` : ""}{row.calls ? `${row.calls} appels · ` : ""}{row.duration ? `${row.duration} · ` : ""}{row.detail || "Aucun détail."}</p>}
      </div>)}
      {rowsShown.length === 0 && <div className="p-4 text-sm text-muted">{errorsOnly ? "Aucune erreur récente." : "Aucune exécution."}</div>}
    </div>
  </div>);
}

export function ProvidersPanel() {
  const [comps, setComps] = useState([]);
  useEffect(() => { supabase.from("competitions").select("id,name,provider").then(({ data }) => setComps(data || [])); }, []);
  return (<div><h2 className="mb-4 text-lg font-bold">Providers</h2>
    <p className="mb-3 text-xs text-muted">Chaque compétition peut avoir son provider (multi-sources). Les providers réels se branchent via le contrat football/providers.js.</p>
    <div className="divide-y divide-line/10 rounded-xl border border-line/10">
      {comps.map((c) => <div key={c.id} className="flex items-center justify-between p-3 text-sm"><span>{c.name}</span><span className="text-muted">{c.provider || "— (manuel)"}</span></div>)}
      {comps.length === 0 && <div className="p-4 text-sm text-muted">Aucune compétition. Crée-en dans Football → Compétitions.</div>}
    </div></div>);
}

export function SettingsInfo({ which }) {
  const data = which === "modules" ? siteConfig.modules : which === "flags" ? siteConfig.flags : siteConfig;
  return (<div><h2 className="mb-4 text-lg font-bold capitalize">{which}</h2>
    <pre className="overflow-auto rounded-xl border border-line/10 bg-surface p-4 text-xs text-muted">{JSON.stringify(data, null, 2)}</pre>
    <p className="mt-2 text-xs text-muted">Édition via config/site.js (repo) pour l'instant ; panneau d'édition en admin à venir.</p></div>);
}

export function Placeholder({ title }) {
  return <div><h2 className="mb-2 text-lg font-bold capitalize">{title}</h2><p className="text-sm text-muted">Panneau en place — version minimale. On l'enrichit au fil du chantier.</p></div>;
}

export function LabelsPanel() {
  const [labels, setLabels] = useState({});
  const [nk, setNk] = useState(""); const [nv, setNv] = useState("");
  const load = () => supabase.from("site_settings").select("data").eq("id", 1).maybeSingle().then(({ data }) => setLabels((data?.data && data.data.labels) || {}));
  useEffect(() => { load(); }, []);
  const persist = async (obj) => { const { error } = await saveSettings({ labels: obj }); if (error) { alert(`Textes non enregistrés : ${error.message}`); return; } setLabels(obj); };
  const setVal = (k, v) => setLabels((o) => ({ ...o, [k]: v }));
  const add = () => { if (!nk.trim()) return; persist({ ...labels, [nk.trim()]: nv }); setNk(""); setNv(""); };
  const del = (k) => { const o = { ...labels }; delete o[k]; persist(o); };
  return (
    <div>
      <h2 className="mb-2 text-lg font-bold">Textes</h2>
      <p className="mb-4 text-xs text-muted">Surcharge les libellés de l'interface (clé → texte). Vide = le texte par défaut du code s'applique.</p>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <input value={nk} onChange={(e) => setNk(e.target.value)} placeholder="clé (ex. comp.kicker)" className="rounded border border-line/10 bg-surface2 px-2 py-1 text-sm" />
        <input value={nv} onChange={(e) => setNv(e.target.value)} placeholder="texte" className="rounded border border-line/10 bg-surface2 px-2 py-1 text-sm" />
        <button onClick={add} className="rounded bg-accent px-3 py-1 text-sm font-bold text-white">+ Ajouter</button>
      </div>
      <div className="space-y-1">
        {Object.entries(labels).map(([k, v]) => (
          <div key={k} className="flex items-center gap-2 text-sm">
            <span className="w-40 shrink-0 truncate text-xs text-muted">{k}</span>
            <input value={v} onChange={(e) => setVal(k, e.target.value)} onBlur={() => persist(labels)} className="flex-1 rounded border border-line/10 bg-surface2 px-2 py-1" />
            <button onClick={() => del(k)} className="text-red-400">×</button>
          </div>
        ))}
        {Object.keys(labels).length === 0 && <p className="text-sm text-muted">Aucun texte personnalisé (les défauts s'appliquent).</p>}
      </div>
    </div>
  );
}


export function TilesPanel() {
  const KEYS = [["topscorer", "Meilleur buteur"], ["topassist", "Meilleur passeur"], ["cleansheet", "Clean sheets"], ["note", "Meilleure note"], ["upcoming", "Prochains matchs"]];
  const DEFAULT_COLORS = { topscorer: "#f4c430", topassist: "#ef4444", cleansheet: "#38bdf8", note: "#a78bfa", upcoming: "#2563eb" };
  const [cfg, setCfg] = useState({});
  const [scope, setScope] = useState("national");
  const [saveState, setSaveState] = useState("");
  const saveQueue = useRef(Promise.resolve());
  const saveVersion = useRef(0);
  const load = () => supabase.from("site_settings").select("data").eq("id", 1).maybeSingle().then(({ data }) => setCfg((data?.data && data.data.tiles) || {}));
  useEffect(() => { load(); }, []);
  const persist = (key, field, value) => {
    const targetScope = scope;
    const version = ++saveVersion.current;
    setCfg((current) => ({ ...current, [targetScope]: { ...(current[targetScope] || {}), [key]: { ...(current[targetScope]?.[key] || {}), [field]: value } } }));
    invalidateTilesCache(); setSaveState("Enregistrement…");
    saveQueue.current = saveQueue.current.then(async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch("/api/admin/site-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
        body: JSON.stringify({ scope: targetScope, key, patch: { [field]: value } }),
      });
      if (!response.ok) {
        const message = await response.text();
        setSaveState(`Erreur : ${message || `HTTP ${response.status}`}`); await load(); return;
      }
      invalidateTilesCache();
      if (version === saveVersion.current) setSaveState("Enregistré ✓ — recharge la page publique");
    }).catch(async (error) => { setSaveState(`Erreur : ${error.message || String(error)}`); await load(); });
  };
  const scopedTile = (key) => ({ ...(cfg[key] || {}), ...(cfg[scope]?.[key] || {}) });
  return (
    <div>
      <h2 className="mb-2 text-lg font-bold">Tuiles (fonds)</h2>
      <p className="mb-4 text-xs text-muted">Choisis un univers puis personnalise ses cartes. Les réglages historiques servent de repli : une valeur définie ici ne s’applique qu’à cet univers et n’est jamais touchée par les synchronisations.</p>
      {saveState && <p className={`mb-3 text-xs ${saveState.startsWith("Erreur") ? "text-red-300" : "text-emerald-300"}`}>{saveState}</p>}
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        {TILE_SCOPES.map((item) => <button key={item.key} type="button" onClick={() => setScope(item.key)} className={`rounded-xl border p-3 text-left transition ${scope === item.key ? "border-accent bg-accent/10 text-content" : "border-line/10 bg-surface text-muted hover:border-line/25 hover:text-content"}`}><b className="block text-sm">{item.label}</b><span className="mt-1 block text-[10px] leading-4">{item.description}</span></button>)}
      </div>
      <div className="space-y-3">
        {KEYS.map(([k, label]) => { const t = scopedTile(k); return (
          <div key={k} className="rounded-xl border border-line/10 p-3">
            <div className="mb-2 font-semibold">{label}</div>
            <div className="flex flex-wrap items-end gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={t.enabled !== false} onChange={(e) => persist(k, "enabled", e.target.checked)} />Fond/accent actif</label>
              <div><div className="mb-1 text-xs text-muted">Image de fond</div><ImageField value={t.background_url} onChange={(v) => persist(k, "background_url", v)} /></div>
              <div><div className="mb-1 text-xs text-muted">Overlay (0–1)</div><input type="number" step="0.1" min="0" max="1" value={t.overlay ?? ""} onChange={(e) => persist(k, "overlay", e.target.value === "" ? 0.5 : Number(e.target.value))} className="w-20 rounded border border-line/10 bg-surface2 px-2 py-1" /></div>
              <div><div className="mb-1 text-xs text-muted">Reflet / accent</div><input type="color" value={t.accent || DEFAULT_COLORS[k]} onChange={(e) => persist(k, "accent", e.target.value)} className="h-8 w-10 rounded bg-transparent" /></div>
              <div><div className="mb-1 text-xs text-muted">Contour</div><input type="color" value={t.border_color || t.accent || DEFAULT_COLORS[k]} onChange={(e) => persist(k, "border_color", e.target.value)} className="h-8 w-10 rounded bg-transparent" /></div>
            </div>
          </div>); })}
      </div>
    </div>
  );
}


export function ClubSectionsPanel() {
  const [items, setItems] = useState(CLUB_SECTIONS.map((s, i) => ({ ...s, enabled: true, order: i })));
  useEffect(() => { supabase.from("site_settings").select("data").eq("id", 1).maybeSingle().then(({ data }) => {
    const conf = (data?.data && data.data.club_sections) || {};
    setItems(CLUB_SECTIONS.map((s, i) => ({ ...s, label: conf[s.key]?.label || s.label, enabled: conf[s.key]?.enabled !== false, order: conf[s.key]?.order ?? i })).sort((a, b) => a.order - b.order));
  }); }, []);
  const persist = async (next) => { const arr = next.map((s, i) => ({ ...s, order: i })); setItems(arr); const obj = Object.fromEntries(arr.map((s) => [s.key, { enabled: s.enabled, order: s.order, label: s.label }])); const { error } = await saveSettings({ club_sections: obj }); if (error) alert(`Sections non enregistrées : ${error.message}`); };
  const toggle = (i) => persist(items.map((s, j) => (j === i ? { ...s, enabled: !s.enabled } : s)));
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= items.length) return; const a = [...items]; [a[i], a[j]] = [a[j], a[i]]; persist(a); };
  return (
    <div>
      <h2 className="mb-2 text-lg font-bold">Fiche club — sections</h2>
      <p className="mb-4 text-xs text-muted">Active/masque et ordonne les sections de la fiche club publique. Masquer ne supprime aucune donnée. (Les visiteurs peuvent aussi plier/déplier chaque section.)</p>
      <div className="space-y-1">
        {items.map((s, i) => (
          <div key={s.key} className="flex items-center gap-2 rounded border border-line/10 bg-surface p-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={s.enabled} onChange={() => toggle(i)} />Visible</label>
            <input value={s.label} onChange={(event) => setItems(items.map((item, itemIndex) => itemIndex === i ? { ...item, label: event.target.value } : item))} onBlur={() => persist(items)} className="min-w-0 flex-1 rounded border border-line/10 bg-surface2 px-2 py-1" />
            <button onClick={() => move(i, -1)} className="px-1 text-muted hover:text-content">↑</button>
            <button onClick={() => move(i, 1)} className="px-1 text-muted hover:text-content">↓</button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HomePanel() {
  const [draft, setDraft] = useState(normalizeHomeConfig());
  const [competitions, setCompetitions] = useState([]);
  const [players, setPlayers] = useState([]);
  const [status, setStatus] = useState("");
  useEffect(() => { Promise.all([
    supabase.from("site_settings").select("data").eq("id", 1).maybeSingle(),
    supabase.from("competitions").select("id,name,logo_url,public_visible,position").order("position", { ascending: true, nullsFirst: false }).order("name"),
    supabase.from("players").select("id,name").eq("tracked", true).eq("active", true).order("name"),
  ]).then(([settingsResult, competitionResult, playerResult]) => {
    setDraft(normalizeHomeConfig(settingsResult.data?.data?.home || {}));
    setCompetitions(competitionResult.data || []);
    setPlayers(playerResult.data || []);
  }); }, []);
  const setHero = (key, value) => setDraft((current) => ({ ...current, hero: { ...current.hero, [key]: value } }));
  const setSection = (key, field, value) => setDraft((current) => ({ ...current, sections: current.sections.map((section) => section.key === key ? { ...section, [field]: value } : section) }));
  const setCompetitionCarousel = (key, value) => setDraft((current) => ({ ...current, competition_carousel: { ...current.competition_carousel, [key]: value } }));
  const setFormSpotlight = (key, value) => setDraft((current) => ({ ...current, form_spotlight: { ...current.form_spotlight, [key]: value } }));
  const toggleCarouselCompetition = (id) => {
    const selected = draft.competition_carousel?.competition_ids || [];
    setCompetitionCarousel("competition_ids", selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  };
  const move = (index, direction) => setDraft((current) => { const next = [...current.sections]; const target = index + direction; if (target < 0 || target >= next.length) return current; [next[index], next[target]] = [next[target], next[index]]; return { ...current, sections: next }; });
  const save = async () => {
    setStatus("saving");
    const sections = Object.fromEntries(draft.sections.map((section, index) => [section.key, { enabled: section.enabled, order: index, label: section.label, subtitle: section.subtitle, action: section.action, ...(section.key === "live" ? { max_matches: section.max_matches, empty_mode: section.empty_mode, background_color: section.background_color, border_color: section.border_color } : {}) }]));
    const { error } = await saveSettings({ home: { hero: draft.hero, competition_carousel: draft.competition_carousel, form_spotlight: draft.form_spotlight, sections } });
    setStatus(error ? "error" : "saved");
  };
  return (
    <div>
      <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Page d'accueil</h2><p className="mt-1 text-xs text-muted">Tous les textes, la visibilité et l'ordre des blocs sont modifiables. Les données viennent de la base Belfoot, sans appel API supplémentaire.</p></div><button onClick={save} disabled={status === "saving"} className="shrink-0 rounded bg-accent px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{status === "saving" ? "Enregistrement…" : status === "saved" ? "✓ Enregistré" : "Enregistrer"}</button></div>
      {status === "error" && <p className="mb-4 text-sm text-red-400">Impossible d'enregistrer les réglages.</p>}
      <div className="mb-6 rounded-xl border border-line/10 bg-surface p-4"><h3 className="mb-3 font-bold">Bandeau principal</h3><div className="grid gap-3 sm:grid-cols-2">
        {[["kicker", "Sur-titre"], ["title", "Grand titre"], ["primary_label", "Bouton principal"], ["primary_url", "Lien principal"], ["secondary_label", "Bouton secondaire"], ["secondary_url", "Lien secondaire"]].map(([key, label]) => <label key={key} className="text-xs text-muted">{label}<input value={draft.hero[key] || ""} onChange={(event) => setHero(key, event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>)}
        <label className="text-xs text-muted sm:col-span-2">Introduction<textarea rows="3" value={draft.hero.subtitle || ""} onChange={(event) => setHero("subtitle", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
        <div className="sm:col-span-2"><div className="mb-1 text-xs text-muted">Visuel du bandeau (facultatif)</div><ImageField value={draft.hero.image_url} onChange={(value) => setHero("image_url", value)} /></div>
      </div></div>
      <div className="mb-6 rounded-xl border border-sky-400/20 bg-sky-400/5 p-4"><h3 className="font-bold">Carrousel des compétitions</h3><p className="mt-1 text-xs leading-5 text-muted">Choisis les compétitions éligibles. L’accueil en affiche jusqu’à sept, dont la Croky Cup et la Ligue des champions quand leur saison est publique. La compétition mise en avant départage les matchs aussi proches ; les rendez-vous les plus proches restent en premier. Cela ne change pas leur visibilité dans le portail Compétitions.</p><label className="mt-3 block text-xs text-muted">Compétition mise en avant<select value={draft.competition_carousel?.featured_competition_id || ""} onChange={(event) => setCompetitionCarousel("featured_competition_id", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content"><option value="">Classement automatique</option><option value="followed-belgians">Matchs des Belges suivis</option>{competitions.map((competition) => <option key={competition.id} value={competition.id}>{competition.name}{competition.public_visible === false ? " — masquée du portail" : ""}</option>)}</select></label><div className="mt-3 text-xs text-muted">Compétitions proposées dans le carrousel</div><p className="mt-1 text-[11px] text-muted">Si aucune case n'est cochée, toutes les compétitions publiques sont proposées.</p><div className="mt-2 grid gap-2 sm:grid-cols-2"><label className="flex min-w-0 items-center gap-2 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs"><input type="checkbox" checked={(draft.competition_carousel?.competition_ids || []).includes("followed-belgians")} onChange={() => toggleCarouselCompetition("followed-belgians")} /><span className="min-w-0 flex-1 truncate">Matchs des Belges suivis</span><span className="shrink-0 text-[10px] text-amber-300">Vue spéciale</span></label>{competitions.map((competition) => <label key={competition.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-line/10 bg-surface2 px-3 py-2 text-xs"><input type="checkbox" checked={(draft.competition_carousel?.competition_ids || []).includes(competition.id)} onChange={() => toggleCarouselCompetition(competition.id)} /><span className="min-w-0 flex-1 truncate">{competition.name}</span>{competition.public_visible === false && <span className="shrink-0 text-[10px] text-amber-300">Hors portail</span>}</label>)}</div></div>
      <div className="mb-6 rounded-xl border border-violet-400/20 bg-violet-400/5 p-4"><h3 className="font-bold">Belge du moment</h3><p className="mt-1 text-xs leading-5 text-muted">Choisis le joueur placé en tête du bloc « En forme ». Sans choix, Belfoot conserve automatiquement le premier joueur du classement.</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-xs text-muted">Joueur mis en avant<select value={draft.form_spotlight?.featured_player_id || ""} onChange={(event) => setFormSpotlight("featured_player_id", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content"><option value="">Choix automatique</option>{players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label><label className="text-xs text-muted">Mention éditoriale (facultative)<input value={draft.form_spotlight?.note || ""} onChange={(event) => setFormSpotlight("note", event.target.value)} maxLength={100} placeholder="Ex. Décisif lors des trois derniers matchs" className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label></div></div>
      <h3 className="mb-2 font-bold">Blocs de la page</h3><div className="space-y-2">{draft.sections.map((section, index) => <div key={section.key} className="rounded-xl border border-line/10 bg-surface p-3"><div className="flex items-center gap-2"><label className="flex shrink-0 items-center gap-2 text-xs"><input type="checkbox" checked={section.enabled} onChange={(event) => setSection(section.key, "enabled", event.target.checked)} />Visible</label><input value={section.label} onChange={(event) => setSection(section.key, "label", event.target.value)} className="min-w-0 flex-1 rounded border border-line/10 bg-surface2 px-2 py-1.5 text-sm font-semibold" /><button onClick={() => move(index, -1)} className="px-1 text-muted hover:text-content">↑</button><button onClick={() => move(index, 1)} className="px-1 text-muted hover:text-content">↓</button></div><textarea rows="2" value={section.subtitle || ""} onChange={(event) => setSection(section.key, "subtitle", event.target.value)} className="mt-2 w-full rounded border border-line/10 bg-surface2 px-2 py-1.5 text-xs text-content" /><label className="mt-2 block text-[11px] text-muted">Texte du lien<input value={section.action || ""} onChange={(event) => setSection(section.key, "action", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-1.5 text-xs text-content" /></label>{section.key === "live" && <div className="mt-3 grid gap-3 rounded-xl border border-red-500/15 bg-red-500/5 p-3 sm:grid-cols-2"><label className="text-[11px] text-muted">Matchs maximum<input type="number" min="1" max="20" value={section.max_matches ?? 8} onChange={(event) => setSection(section.key, "max_matches", Number(event.target.value))} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-1.5 text-xs text-content" /></label><label className="text-[11px] text-muted">Sans match en direct<select value={section.empty_mode || "upcoming"} onChange={(event) => setSection(section.key, "empty_mode", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-1.5 text-xs text-content"><option value="upcoming">Afficher les prochains matchs</option><option value="hide">Masquer la banderole</option></select></label><label className="text-[11px] text-muted">Fond de la banderole<div className="mt-1 flex gap-2"><input type="color" value={section.background_color || "#101a2d"} onChange={(event) => setSection(section.key, "background_color", event.target.value)} className="h-8 w-10 rounded border border-line/10 bg-surface2 p-1" /><input value={section.background_color || "#101a2d"} onChange={(event) => setSection(section.key, "background_color", event.target.value)} className="min-w-0 flex-1 rounded border border-line/10 bg-surface2 px-2 text-xs text-content" /></div></label><label className="text-[11px] text-muted">Contour de la banderole<div className="mt-1 flex gap-2"><input type="color" value={section.border_color || "#7f1d2d"} onChange={(event) => setSection(section.key, "border_color", event.target.value)} className="h-8 w-10 rounded border border-line/10 bg-surface2 p-1" /><input value={section.border_color || "#7f1d2d"} onChange={(event) => setSection(section.key, "border_color", event.target.value)} className="min-w-0 flex-1 rounded border border-line/10 bg-surface2 px-2 text-xs text-content" /></div></label></div>}</div>)}</div>
    </div>
  );
}

export function BelgiansAbroadPanel() {
  const [draft, setDraft] = useState(normalizeBelgiansAbroadConfig());
  const [players, setPlayers] = useState([]);
  const [status, setStatus] = useState("");
  useEffect(() => {
    Promise.all([
      supabase.from("site_settings").select("data").eq("id", 1).maybeSingle(),
      supabase.from("players").select("id,name,club_id").eq("tracked", true).eq("active", true).order("name"),
    ]).then(([settingsResult, playersResult]) => {
      setDraft(normalizeBelgiansAbroadConfig(settingsResult.data?.data?.belgians_abroad || {}));
      setPlayers(playersResult.data || []);
    });
  }, []);
  const setHero = (key, value) => setDraft((current) => ({ ...current, hero: { ...current.hero, [key]: value } }));
  const setSection = (key, field, value) => setDraft((current) => ({ ...current, sections: current.sections.map((section) => section.key === key ? { ...section, [field]: value } : section) }));
  const move = (index, direction) => setDraft((current) => { const next = [...current.sections]; const target = index + direction; if (target < 0 || target >= next.length) return current; [next[index], next[target]] = [next[target], next[index]]; return { ...current, sections: next }; });
  const save = async () => {
    setStatus("saving");
    const sections = Object.fromEntries(draft.sections.map((section, index) => [section.key, { enabled: section.enabled, order: index, label: section.label, subtitle: section.subtitle, action: section.action, accent: section.accent }]));
    const { error } = await saveSettings({ belgians_abroad: { hero: draft.hero, sections } });
    setStatus(error ? "error" : "saved");
  };
  return (
    <div>
      <div className="mb-5 flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">Belges à l'étranger</h2><p className="mt-1 text-xs text-muted">Personnalise le bandeau, la mise en avant et les modules. La carte reste en haut, suivie des prochains matchs et dernières performances dans leur ordre relatif ; les autres modules restent ensuite. L'annuaire reste en bas.</p></div><button onClick={save} disabled={status === "saving"} className="shrink-0 rounded bg-accent px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{status === "saving" ? "Enregistrement…" : status === "saved" ? "✓ Enregistré" : "Enregistrer"}</button></div>
      {status === "error" && <p className="mb-4 text-sm text-red-400">Impossible d'enregistrer les réglages.</p>}
      <div className="mb-6 rounded-xl border border-line/10 bg-surface p-4"><h3 className="mb-3 font-bold">Bandeau et mise en avant</h3><div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted">Sur-titre<input value={draft.hero.kicker || ""} onChange={(event) => setHero("kicker", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted">Grand titre<input value={draft.hero.title || ""} onChange={(event) => setHero("title", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted sm:col-span-2">Introduction<textarea rows="3" value={draft.hero.intro || ""} onChange={(event) => setHero("intro", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted">Joueur mis en avant<select value={draft.hero.featured_player_id || ""} onChange={(event) => setHero("featured_player_id", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content"><option value="">Automatique selon les performances</option>{players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
        <label className="text-xs text-muted">Assombrissement de l'image<input type="number" min="0" max="1" step="0.05" value={draft.hero.overlay ?? 0.42} onChange={(event) => setHero("overlay", Number(event.target.value))} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted">Libellé joueurs<input value={draft.hero.players_label || ""} onChange={(event) => setHero("players_label", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted">Libellé pays<input value={draft.hero.countries_label || ""} onChange={(event) => setHero("countries_label", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted">Libellé clubs<input value={draft.hero.clubs_label || ""} onChange={(event) => setHero("clubs_label", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
        <div className="sm:col-span-2"><div className="mb-1 text-xs text-muted">Image du bandeau (facultative)</div><ImageField value={draft.hero.image_url || ""} onChange={(value) => setHero("image_url", value)} /></div>
      </div></div>
      <h3 className="mb-2 font-bold">Modules de la page</h3><div className="space-y-2">{draft.sections.map((section, index) => <div key={section.key} className="rounded-xl border border-line/10 bg-surface p-3"><div className="flex items-center gap-2"><label className="flex shrink-0 items-center gap-2 text-xs"><input type="checkbox" checked={section.enabled} onChange={(event) => setSection(section.key, "enabled", event.target.checked)} />Visible</label><input value={section.label} onChange={(event) => setSection(section.key, "label", event.target.value)} className="min-w-0 flex-1 rounded border border-line/10 bg-surface2 px-2 py-1.5 text-sm font-semibold" /><input type="color" value={section.accent || "#e30613"} onChange={(event) => setSection(section.key, "accent", event.target.value)} className="h-8 w-10 rounded border border-line/10 bg-surface2 p-1" /><button onClick={() => move(index, -1)} className="px-1 text-muted hover:text-content">↑</button><button onClick={() => move(index, 1)} className="px-1 text-muted hover:text-content">↓</button></div><textarea rows="2" value={section.subtitle || ""} onChange={(event) => setSection(section.key, "subtitle", event.target.value)} className="mt-2 w-full rounded border border-line/10 bg-surface2 px-2 py-1.5 text-xs text-content" /><label className="mt-2 block text-[11px] text-muted">Texte du lien<input value={section.action || ""} onChange={(event) => setSection(section.key, "action", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-1.5 text-xs text-content" /></label></div>)}</div>
    </div>
  );
}

export function CompetitionHubPanel() {
  const [draft, setDraft] = useState(DEFAULT_COMPETITION_HUB);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    supabase.from("site_settings").select("data").eq("id", 1).maybeSingle().then(({ data, error }) => {
      if (error || !data) {
        setStatus("loadError");
        return;
      }
      setDraft({ ...DEFAULT_COMPETITION_HUB, ...(data.data?.competition_hub || {}) });
      setStatus("");
    });
  }, []);
  const update = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    if (status === "saved" || status === "error") setStatus("");
  };
  if (status === "loading") return <p className="text-sm text-muted">Chargement du portail…</p>;
  if (status === "loadError") return <p role="alert" className="text-sm text-red-400">Impossible de charger les réglages du portail.</p>;
  const save = async () => {
    setStatus("saving");
    const { error } = await saveSettings({ competition_hub: draft });
    setStatus(error ? "error" : "saved");
  };
  return (
    <div>
      <div className="mb-5 flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">Portail Compétitions</h2><p className="mt-1 text-xs text-muted">Personnalise le bandeau et l’ordre des compétitions du portail. Les fonds, contours et textes de chaque porte se règlent dans Football → Compétitions.</p></div><button onClick={save} disabled={status === "saving"} className="shrink-0 rounded bg-accent px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{status === "saving" ? "Enregistrement…" : status === "saved" ? "✓ Enregistré" : "Enregistrer"}</button></div>
      {status === "error" && <p className="mb-4 text-sm text-red-400">Impossible d'enregistrer les réglages.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted">Sur-titre<input value={draft.kicker || ""} onChange={(event) => update("kicker", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted">Titre<input value={draft.title || ""} onChange={(event) => update("title", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted sm:col-span-2">Introduction<textarea rows="3" value={draft.intro || ""} onChange={(event) => update("intro", event.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>
        <div className="sm:col-span-2"><div className="mb-1 text-xs text-muted">Image du bandeau</div><ImageField value={draft.banner_url} onChange={(value) => update("banner_url", value)} /></div>
        <label className="text-xs text-muted">Assombrissement de l'image (0 à 1)<input type="number" step="0.05" min="0" max="1" value={draft.overlay ?? 0.62} onChange={(event) => update("overlay", Number(event.target.value))} className="mt-1 w-28 rounded border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>
      </div>
      <CompetitionPortalOrder value={draft.competition_order} onChange={(value) => update("competition_order", value)} />
    </div>
  );
}

export function NationalTeamsPanel() {
  const [draft, setDraft] = useState(normalizeNationalTeamsConfig());
  const [status, setStatus] = useState("");
  useEffect(() => { supabase.from("site_settings").select("data").eq("id", 1).maybeSingle().then(({ data }) => setDraft(normalizeNationalTeamsConfig(data?.data?.national_teams || {}))); }, []);
  const setHero = (key, value) => setDraft((current) => ({ ...current, hero: { ...current.hero, [key]: value } }));
  const setSection = (key, field, value) => setDraft((current) => ({ ...current, sections: current.sections.map((section) => section.key === key ? { ...section, [field]: value } : section) }));
  const move = (index, direction) => setDraft((current) => { const next = [...current.sections]; const target = index + direction; if (target < 0 || target >= next.length) return current; [next[index], next[target]] = [next[target], next[index]]; return { ...current, sections: next }; });
  const save = async () => {
    setStatus("saving");
    const sections = Object.fromEntries(draft.sections.map((section, index) => [section.key, { enabled: section.enabled, order: index, label: section.label, subtitle: section.subtitle, accent: section.accent }]));
    const { error } = await saveSettings({ national_teams: { hero: draft.hero, labels: draft.labels, sections } });
    setStatus(error ? "error" : "saved");
  };
  return <div>
    <div className="mb-5 flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">Page des sélections belges</h2><p className="mt-1 text-xs text-muted">Le contenu éditorial reste indépendant des données API : image, textes, couleurs, modules et ordre sont modifiables ici.</p></div><button onClick={save} disabled={status === "saving"} className="shrink-0 rounded bg-accent px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{status === "saving" ? "Enregistrement…" : status === "saved" ? "✓ Enregistré" : "Enregistrer"}</button></div>
    {status === "error" && <p className="mb-4 text-sm text-red-400">Impossible d'enregistrer les réglages.</p>}
    <div className="mb-6 rounded-xl border border-line/10 bg-surface p-4"><h3 className="mb-3 font-bold">Bandeau Diables Rouges</h3><div className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs text-muted">Sur-titre<input value={draft.hero.kicker || ""} onChange={(e) => setHero("kicker", e.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
      <label className="text-xs text-muted">Grand titre<input value={draft.hero.title || ""} onChange={(e) => setHero("title", e.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
      <label className="text-xs text-muted sm:col-span-2">Introduction<textarea rows="3" value={draft.hero.intro || ""} onChange={(e) => setHero("intro", e.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
      {[["background_color", "Fond"], ["border_color", "Contour"], ["primary_color", "Accent rouge"], ["secondary_color", "Accent or"]].map(([key, label]) => <label key={key} className="text-xs text-muted">{label}<div className="mt-1 flex gap-2"><input type="color" value={draft.hero[key] || "#000000"} onChange={(e) => setHero(key, e.target.value)} className="h-9 w-12 rounded border border-line/10 bg-surface2 p-1" /><input value={draft.hero[key] || ""} onChange={(e) => setHero(key, e.target.value)} className="min-w-0 flex-1 rounded border border-line/10 bg-surface2 px-2 text-sm text-content" /></div></label>)}
      <label className="text-xs text-muted">Assombrissement<input type="number" min="0" max="1" step="0.05" value={draft.hero.overlay ?? 0.58} onChange={(e) => setHero("overlay", Number(e.target.value))} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>
      <div className="sm:col-span-2"><div className="mb-1 text-xs text-muted">Image du bandeau</div><ImageField value={draft.hero.image_url || ""} onChange={(value) => setHero("image_url", value)} /></div>
    </div></div>
    <div className="mb-6 rounded-xl border border-line/10 bg-surface p-4"><h3 className="mb-1 font-bold">Textes des modules</h3><p className="mb-3 text-xs text-muted">Les chiffres et les matchs sont automatiques ; tous les intitulés visibles restent éditables.</p><div className="grid gap-3 sm:grid-cols-2">
      {[["featured", "Bloc match principal"], ["all_matches", "Lien tous les matchs"], ["fifa", "Bloc classement FIFA"], ["ratings", "Bloc notation"], ["stats_matches", "Stat matchs"], ["stats_wins", "Stat victoires"], ["stats_goals", "Stat buts"], ["stats_fifa", "Stat classement FIFA"], ["show_all_results", "Déplier les résultats"], ["show_less_results", "Réduire les résultats"], ["show_all_players", "Déplier la sélection"], ["show_less_players", "Réduire la sélection"]].map(([key, label]) => <label key={key} className="text-xs text-muted">{label}<input value={draft.labels[key] || ""} onChange={(e) => setDraft((current) => ({ ...current, labels: { ...current.labels, [key]: e.target.value } }))} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-2 py-2 text-sm text-content" /></label>)}
    </div></div>
    <h3 className="mb-2 font-bold">Modules</h3><div className="space-y-2">{draft.sections.map((section, index) => <div key={section.key} className="rounded-xl border border-line/10 bg-surface p-3"><div className="flex items-center gap-2"><label className="flex shrink-0 items-center gap-2 text-xs"><input type="checkbox" checked={section.enabled} onChange={(e) => setSection(section.key, "enabled", e.target.checked)} />Visible</label><input value={section.label} onChange={(e) => setSection(section.key, "label", e.target.value)} className="min-w-0 flex-1 rounded border border-line/10 bg-surface2 px-2 py-1.5 text-sm font-semibold" /><input type="color" value={section.accent} onChange={(e) => setSection(section.key, "accent", e.target.value)} className="h-8 w-10 rounded border border-line/10 bg-surface2 p-1" /><button onClick={() => move(index, -1)} className="px-1 text-muted">↑</button><button onClick={() => move(index, 1)} className="px-1 text-muted">↓</button></div><textarea rows="2" value={section.subtitle || ""} onChange={(e) => setSection(section.key, "subtitle", e.target.value)} className="mt-2 w-full rounded border border-line/10 bg-surface2 px-2 py-1.5 text-xs text-content" /></div>)}</div>
  </div>;
}

export function StatsSectionsPanel() {
  const [competitions, setCompetitions] = useState([]);
  const [competitionId, setCompetitionId] = useState("");
  const [allConfig, setAllConfig] = useState({});
  const [draft, setDraft] = useState(normalizeStatsConfig());
  const [status, setStatus] = useState("");

  useEffect(() => {
    Promise.all([
      supabase.from("competitions").select("id,name").order("position", { ascending: true, nullsFirst: false }),
      supabase.from("site_settings").select("data").eq("id", 1).maybeSingle(),
    ]).then(([competitionResult, settingsResult]) => {
      const rows = competitionResult.data || [];
      const stored = (settingsResult.data?.data && settingsResult.data.data.competition_stats) || {};
      setCompetitions(rows); setAllConfig(stored);
      const first = rows[0]?.id || "default"; setCompetitionId(first); setDraft(normalizeStatsConfig(stored[first] || stored.default || {}));
    });
  }, []);

  const selectCompetition = (id) => { setCompetitionId(id); setDraft(normalizeStatsConfig(allConfig[id] || allConfig.default || {})); setStatus(""); };
  const updateSection = (key, field, value) => setDraft((current) => ({ ...current, sections: current.sections.map((section) => section.key === key ? { ...section, [field]: value } : section) }));
  const move = (index, direction) => setDraft((current) => { const next = [...current.sections]; const target = index + direction; if (target < 0 || target >= next.length) return current; [next[index], next[target]] = [next[target], next[index]]; return { ...current, sections: next }; });
  const save = async () => {
    setStatus("saving");
    const storedSections = Object.fromEntries(draft.sections.map((section, index) => [section.key, { enabled: section.enabled, order: index, label: section.label, accent: section.accent }]));
    const nextAll = { ...allConfig, [competitionId]: { title: draft.title, subtitle: draft.subtitle, sections: storedSections } };
    // Fusion par compétition : la configuration des AUTRES compétitions est relue en base.
    const { error } = await saveSettings((current) => ({ competition_stats: { ...(current.competition_stats || {}), [competitionId]: nextAll[competitionId] } }));
    if (error) setStatus("error"); else { setAllConfig(nextAll); setDraft(normalizeStatsConfig(nextAll[competitionId])); setStatus("saved"); }
  };

  return (
    <div>
      <h2 className="mb-2 text-lg font-bold">Page Stats</h2>
      <p className="mb-4 text-xs text-muted">Chaque compétition possède ses propres textes, blocs, couleurs et ordre. Les chiffres restent calculés automatiquement.</p>
      <select value={competitionId} onChange={(event) => selectCompetition(event.target.value)} className="mb-4 w-full rounded-xl border border-line/10 bg-surface2 px-3 py-2 text-sm sm:w-auto">
        {competitions.map((competition) => <option key={competition.id} value={competition.id}>{competition.name}</option>)}
      </select>
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold uppercase tracking-wider text-muted">Titre<input value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm normal-case tracking-normal text-content" /></label>
        <label className="text-xs font-semibold uppercase tracking-wider text-muted">Sous-titre<input value={draft.subtitle} onChange={(event) => setDraft((current) => ({ ...current, subtitle: event.target.value }))} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm normal-case tracking-normal text-content" /></label>
      </div>
      <div className="space-y-2">
        {draft.sections.map((section, index) => (
          <div key={section.key} className="grid gap-2 rounded-xl border border-line/10 bg-surface p-3 sm:grid-cols-[auto_minmax(180px,1fr)_90px_auto] sm:items-center">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={section.enabled} onChange={(event) => updateSection(section.key, "enabled", event.target.checked)} />Visible</label>
            <input value={section.label} onChange={(event) => updateSection(section.key, "label", event.target.value)} className="rounded border border-line/10 bg-surface2 px-2 py-1.5 text-sm" />
            <label className="flex items-center gap-2 text-xs text-muted"><input type="color" value={section.accent} onChange={(event) => updateSection(section.key, "accent", event.target.value)} className="h-8 w-10 rounded bg-transparent" />Accent</label>
            <div className="flex justify-end gap-1"><button onClick={() => move(index, -1)} className="rounded px-2 py-1 text-muted hover:bg-white/5 hover:text-content">↑</button><button onClick={() => move(index, 1)} className="rounded px-2 py-1 text-muted hover:bg-white/5 hover:text-content">↓</button></div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-3"><button onClick={save} disabled={status === "saving"} className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{status === "saving" ? "Enregistrement…" : "Enregistrer"}</button>{status === "saved" && <span className="text-sm text-green-400">Enregistré</span>}{status === "error" && <span className="text-sm text-red-400">Erreur d'enregistrement</span>}</div>
    </div>
  );
}

export function ProposePanel() {
  const [cfg, setCfg] = useState(() => normalizeProposeConfig());
  const [status, setStatus] = useState("idle");
  useEffect(() => {
    supabase.from("site_settings").select("data").eq("id", 1).maybeSingle()
      .then(({ data }) => setCfg(normalizeProposeConfig(data?.data?.propose)));
  }, []);
  const setHub = (k, v) => setCfg((c) => ({ ...c, hub: { ...c.hub, [k]: v } }));
  const setType = (i, patch) => setCfg((c) => ({ ...c, types: c.types.map((t, j) => (j === i ? { ...t, ...patch } : t)) }));
  const move = (i, d) => {
    const j = i + d; if (j < 0 || j >= cfg.types.length) return;
    const a = [...cfg.types]; [a[i], a[j]] = [a[j], a[i]]; setCfg((c) => ({ ...c, types: a }));
  };
  const save = async () => {
    setStatus("saving");
    const types = Object.fromEntries(cfg.types.map((t, i) => [t.key, { enabled: t.enabled, order: i, label: t.label }]));
    const { error } = await saveSettings({ propose: { hub: cfg.hub, types } });
    setStatus(error ? "error" : "saved");
  };
  return (
    <div>
      <h2 className="mb-2 text-lg font-bold">Page Proposer</h2>
      <p className="mb-4 text-xs text-muted">Textes du bandeau public et types de proposition. Les types viennent des collections ouvertes à la contribution ; en ajouter un se fait en déclarant une collection avec <code>contribute:true</code> — il apparaît ici automatiquement.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted">Sur-titre<input value={cfg.hub.kicker || ""} onChange={(e) => setHub("kicker", e.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted">Titre<input value={cfg.hub.title || ""} onChange={(e) => setHub("title", e.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>
        <label className="text-xs text-muted sm:col-span-2">Introduction<textarea rows="2" value={cfg.hub.intro || ""} onChange={(e) => setHub("intro", e.target.value)} className="mt-1 w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>
      </div>
      <div className="mt-4 mb-1 text-xs font-semibold text-muted">Types proposés</div>
      <div className="space-y-1">
        {cfg.types.map((t, i) => (
          <div key={t.key} className="flex items-center gap-2 rounded border border-line/10 bg-surface p-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={t.enabled} onChange={() => setType(i, { enabled: !t.enabled })} />Visible</label>
            <input value={t.label} onChange={(e) => setType(i, { label: e.target.value })} className="min-w-0 flex-1 rounded border border-line/10 bg-surface2 px-2 py-1" />
            <span className="text-xs text-muted">/proposer/{t.key}</span>
            <button onClick={() => move(i, -1)} className="px-1 text-muted hover:text-content">↑</button>
            <button onClick={() => move(i, 1)} className="px-1 text-muted hover:text-content">↓</button>
          </div>
        ))}
        {cfg.types.length === 0 && <p className="text-muted">Aucune collection ouverte à la contribution.</p>}
      </div>
      <div className="mt-4 flex items-center gap-3"><button onClick={save} disabled={status === "saving"} className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{status === "saving" ? "Enregistrement…" : "Enregistrer"}</button>{status === "saved" && <span className="text-sm text-green-400">Enregistré</span>}{status === "error" && <span className="text-sm text-red-400">Erreur d'enregistrement</span>}</div>
    </div>
  );
}

export function RankingsPanel() {
  const [cfg, setCfg] = useState(() => normalizeRankings());
  const [status, setStatus] = useState("idle");
  const [autoFifa, setAutoFifa] = useState(true);
  const [autoState, setAutoState] = useState(null);
  const [autoUefa, setAutoUefa] = useState(true);
  const [autoUefaState, setAutoUefaState] = useState(null);
  useEffect(() => {
    supabase.from("site_settings").select("data").eq("id", 1).maybeSingle()
      .then(({ data }) => {
        const settings = data?.data;
        setCfg(normalizeRankings(settings?.rankings));
        setAutoFifa(settings?.football_fifa_rankings_enabled !== false);
        setAutoState(settings?.football_fifa_rankings_auto || null);
        setAutoUefa(settings?.[UEFA_COEFFICIENTS_ENABLED] !== false);
        setAutoUefaState(settings?.[UEFA_COEFFICIENTS_KEY] || null);
      });
  }, []);
  const box = "rounded border border-line/10 bg-surface2 px-2 py-1.5 text-sm text-content";
  const setFifa = (i, patch) => setCfg((c) => ({ ...c, fifa: c.fifa.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const addFifa = () => setCfg((c) => ({ ...c, fifa: [...c.fifa, { rank: "", nation: "", points: "", isBelgium: false }] }));
  const delFifa = (i) => setCfg((c) => ({ ...c, fifa: c.fifa.filter((_, j) => j !== i) }));
  const moveFifa = (i, d) => setCfg((c) => { const a = [...c.fifa]; const j = i + d; if (j < 0 || j >= a.length) return c; [a[i], a[j]] = [a[j], a[i]]; return { ...c, fifa: a }; });
  const setUefa = (k, v) => setCfg((c) => ({ ...c, uefa: { ...c.uefa, [k]: v } }));
  const save = async () => {
    setStatus("saving");
    const { error } = await saveSettings({ rankings: cfg, football_fifa_rankings_enabled: autoFifa, [UEFA_COEFFICIENTS_ENABLED]: autoUefa });
    setStatus(error ? "error" : "saved");
  };
  return (
    <div>
      <h2 className="mb-2 text-lg font-bold">Classements Belgique</h2>
      <p className="mb-4 text-xs text-muted">Le classement FIFA est vérifié au plus une fois par jour. Le coefficient UEFA est actualisé le jeudi vers 23 h 50, heure belge, après les matchs européens.</p>
      <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={autoFifa} onChange={(e) => setAutoFifa(e.target.checked)} />Utiliser le classement FIFA automatique lorsqu'il est disponible</label>
      <p className="mb-4 text-xs text-muted">{autoState?.checkedAt ? `Dernière vérification réussie : ${new Date(autoState.checkedAt).toLocaleString("fr-BE")}.` : "Aucun classement automatique reçu."}{autoState?.error ? " Dernière tentative en erreur ; le dernier classement valide est conservé." : ""} Lorsque le mode automatique est actif et disponible, les données manuelles restent enregistrées mais ne sont pas affichées.</p>

      <div className="mb-6">
        <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-muted">Classement FIFA — nations autour de la Belgique</span><button onClick={addFifa} className="rounded border border-line/20 px-2 py-1 text-xs hover:border-accent/40">+ Ajouter une nation</button></div>
        <p className="mb-2 text-[11px] text-muted">Saisis dans l'ordre (ex. 2 devant, la Belgique, 2 derrière). Coche « BEL » pour la ligne Belgique.</p>
        <div className="space-y-1">
          {cfg.fifa.map((r, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <input value={r.rank} onChange={(e) => setFifa(i, { rank: e.target.value })} placeholder="Rang" className={`w-14 ${box}`} />
              <input value={r.nation} onChange={(e) => setFifa(i, { nation: e.target.value })} placeholder="Nation" className={`flex-1 ${box}`} />
              <input value={r.points} onChange={(e) => setFifa(i, { points: e.target.value })} placeholder="Points" className={`w-20 ${box}`} />
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={r.isBelgium} onChange={(e) => setFifa(i, { isBelgium: e.target.checked })} />BEL</label>
              <button onClick={() => moveFifa(i, -1)} className="px-1 text-muted hover:text-content">↑</button>
              <button onClick={() => moveFifa(i, 1)} className="px-1 text-muted hover:text-content">↓</button>
              <button onClick={() => delFifa(i)} className="px-1 text-muted hover:text-red-300">✕</button>
            </div>
          ))}
          {cfg.fifa.length === 0 && <p className="text-xs text-muted">Aucune nation. Clique « Ajouter ».</p>}
        </div>
      </div>

      <div className="mb-4">
        <div className="mb-2 text-xs font-semibold text-muted">Coefficient UEFA — Belgique</div>
        <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={autoUefa} onChange={(e) => setAutoUefa(e.target.checked)} />Actualiser automatiquement le coefficient UEFA</label>
        <p className="mb-2 text-xs text-muted">{autoUefaState?.checkedAt
          ? `Dernière vérification réussie : ${new Date(autoUefaState.checkedAt).toLocaleString("fr-BE", { timeZone: "Europe/Brussels" })}.`
          : "La tuile utilise la saisie manuelle en attendant le premier relevé."}</p>
        {autoUefaState?.error && <p className="mb-2 text-xs text-amber-300">Dernière tentative en erreur. {autoUefaState.error}</p>}
        <div className="flex flex-wrap gap-2">
          <label className="text-xs text-muted">Rang pays<input value={cfg.uefa.rank} onChange={(e) => setUefa("rank", e.target.value)} className={`mt-1 w-20 ${box}`} /></label>
          <label className="text-xs text-muted">Points<input value={cfg.uefa.points} onChange={(e) => setUefa("points", e.target.value)} className={`mt-1 w-24 ${box}`} /></label>
          <label className="text-xs text-muted">Tendance<select value={cfg.uefa.trend} onChange={(e) => setUefa("trend", e.target.value)} className={`mt-1 ${box}`}><option value="">—</option><option value="up">▲ Monte</option><option value="down">▼ Descend</option><option value="steady">= Stable</option></select></label>
        </div>
        {!uefaPointsDisplay(cfg.uefa.points).valid && <p className="mt-2 text-xs text-amber-300">Coefficient à vérifier : indique la valeur décimale officielle, par exemple 59,450. La valeur actuelle reste enregistrée jusqu’à correction.</p>}
      </div>

      <div className="flex items-center gap-3"><button onClick={save} disabled={status === "saving"} className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{status === "saving" ? "Enregistrement…" : "Enregistrer"}</button>{status === "saved" && <span className="text-sm text-green-400">Enregistré</span>}{status === "error" && <span className="text-sm text-red-400">Erreur</span>}</div>
    </div>
  );
}

