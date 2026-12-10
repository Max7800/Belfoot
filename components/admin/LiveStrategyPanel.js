"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Radio, Save } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { readAll } from "@/lib/readAll";
import { updateSiteSettings } from "@/lib/siteSettings";
import { prepareSelectionLivePin, removeSelectionLivePin } from "@/lib/selectionLiveOverrides";

const DEFAULT_STRATEGY = {
  idle_seconds: 300,
  matchday_seconds: 60,
  live_seconds: 30,
  post_match_seconds: 120,
  window_before_minutes: 15,
  window_after_minutes: 180,
  max_concurrent_matches: 8,
  reserved_daily_calls: 300,
};

export default function LiveStrategyPanel() {
  const [competitions, setCompetitions] = useState([]);
  const [strategy, setStrategy] = useState(DEFAULT_STRATEGY);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [windowPlan, setWindowPlan] = useState(null);
  const loadedStrategy = useRef(null); // valeur en base à l'ouverture (refus si modifiée entre-temps)
  const loadedPins = useRef(null);
  const [pins, setPins] = useState({});
  const [pinCompetition, setPinCompetition] = useState("");
  const [pinUntil, setPinUntil] = useState("");
  const [pinMessage, setPinMessage] = useState("");
  const [pinSaving, setPinSaving] = useState(false);

  useEffect(() => { (async () => {
    const [competitionResult, settingsResult] = await Promise.all([
      readAll(() => supabase.from("competitions").select("id,name,provider,live_enabled,competition_scope").order("name")),
      supabase.from("site_settings").select("data").eq("id", 1).maybeSingle(),
    ]);
    const error = competitionResult.error || settingsResult.error;
    if (error || !settingsResult.data) { setMessage(`Lecture impossible : ${error?.message || "réglages absents"}`); return; }
    setCompetitions(competitionResult.data || []);
    loadedStrategy.current = settingsResult.data?.data?.football_live_strategy ?? null;
    loadedPins.current = settingsResult.data?.data?.football_live_competition_until ?? null;
    const rawPins = loadedPins.current;
    setPins(rawPins && typeof rawPins === "object" && !Array.isArray(rawPins) ? rawPins : {});
    setStrategy({ ...DEFAULT_STRATEGY, ...(settingsResult.data?.data?.football_live_strategy || {}) });
    setLoaded(true);
  })().catch((error) => setMessage(`Lecture impossible : ${error?.message || "erreur inconnue"}`)); }, []);

  const enabled = competitions.filter((competition) => competition.live_enabled && competition.provider);
  const enabledIds = enabled.map((competition) => competition.id).join(",");
  const callsPerCycle = enabled.length + Number(strategy.max_concurrent_matches || 0);
  const fields = useMemo(() => [
    ["window_before_minutes", "Ouvrir la fenêtre avant le match (min)", 5, 120],
    ["window_after_minutes", "Fermer la fenêtre après le coup d’envoi (min)", 90, 300],
    ["max_concurrent_matches", "Matchs simultanés maximum", 1, 20],
  ], []);
  useEffect(() => {
    if (!loaded) return;
    const ids = enabledIds.split(",").filter(Boolean);
    if (!ids.length) { setWindowPlan({ matches: 0, competitions: 0, calls: 0 }); return; }
    const max = Math.max(1, Math.min(20, Number(strategy.max_concurrent_matches) || 8));
    const now = Date.now();
    const from = new Date(now - (Number(strategy.window_after_minutes) || 180) * 60000).toISOString();
    const to = new Date(now + (Number(strategy.window_before_minutes) || 15) * 60000).toISOString();
    supabase.from("matches").select("id,competition_id").in("competition_id", ids).in("status", ["scheduled", "live"]).gte("kickoff", from).lte("kickoff", to).order("kickoff", { ascending: true }).limit(max).then(({ data, error }) => {
      if (error) { setWindowPlan(null); setMessage(`Estimation indisponible : ${error.message}`); return; }
      const rows = data || [];
      const competitionCount = new Set(rows.map((match) => match.competition_id)).size;
      setWindowPlan({ matches: rows.length, competitions: competitionCount, calls: rows.length + competitionCount });
    });
  }, [loaded, enabledIds, strategy.max_concurrent_matches, strategy.window_after_minutes, strategy.window_before_minutes]);
  const save = async () => {
    if (!loaded) return;
    setSaving(true); setMessage("");
    try {
      await updateSiteSettings(supabase, { football_live_strategy: strategy }, { expected: { football_live_strategy: loadedStrategy.current } });
      loadedStrategy.current = strategy;
      setMessage("Fenêtre et plafond enregistrés. La cadence dépend de la planification externe ; elle n’est pas modifiée ici.");
    } catch (error) {
      setMessage(error.message || String(error));
    }
    setSaving(false);
  };
  const savePins = async (removeId = null) => {
    if (!loaded || pinSaving) return;
    let next;
    try { next = removeId ? removeSelectionLivePin(pins, removeId) : prepareSelectionLivePin(pins, competitions, pinCompetition, pinUntil); }
    catch (error) { setPinMessage(error.message); return; }
    setPinSaving(true); setPinMessage("");
    try {
      await updateSiteSettings(supabase, { football_live_competition_until: next }, { expected: { football_live_competition_until: loadedPins.current } });
      loadedPins.current = next; setPins(next); setPinUntil("");
      setPinMessage(removeId ? "Maintien retiré. Le prochain passage des sélections recalculera le suivi automatique." : "Maintien enregistré. Le prochain passage des sélections activera le suivi si nécessaire.");
    } catch (error) { setPinMessage(error.message || String(error)); }
    setPinSaving(false);
  };

  return <div>
    <p className="text-xs font-black uppercase tracking-[.18em] text-red-300">Match Center</p>
    <h1 className="mt-1 text-2xl font-black">Stratégie du direct</h1>
    <p className="mt-2 max-w-3xl text-sm text-muted">Règle la fenêtre et le nombre de matchs suivis par passage. La cadence dépend du planificateur externe et n’est pas vérifiée ici. Cette page ne lance aucune synchronisation.</p>
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl border border-line/10 bg-surface p-4"><h2 className="mb-3 text-sm font-black">Fenêtre de suivi</h2><div className="grid gap-3 sm:grid-cols-2">{fields.map(([key, label, min, max]) => <label key={key} className="text-xs text-muted">{label}<input type="number" min={min} max={max} value={strategy[key]} onChange={(event) => setStrategy((current) => ({ ...current, [key]: Math.max(min, Math.min(max, Number(event.target.value) || min)) }))} className="mt-1 block w-full rounded-lg border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>)}</div><button type="button" onClick={save} disabled={saving || !loaded} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><Save size={15} />Enregistrer</button>{message && <p className="mt-3 text-xs text-muted">{message}</p>}</section>
      <section className="rounded-2xl border border-red-400/20 bg-red-500/5 p-4"><h2 className="flex items-center gap-2 text-sm font-black text-red-200"><Radio size={16} />Estimation par passage</h2><div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl bg-black/15 p-3"><b className="text-2xl">{windowPlan?.calls ?? "—"}</b><span className="block text-[10px] text-muted">appels estimés dans la fenêtre</span></div><div className="rounded-xl bg-black/15 p-3"><b className="text-2xl">{loaded ? callsPerCycle : "—"}</b><span className="block text-[10px] text-muted">borne indicative par passage</span></div></div><p className="mt-3 text-xs leading-5 text-muted">{windowPlan ? `Fenêtre actuelle : ${windowPlan.matches} match(s) dans ${windowPlan.competitions} compétition(s). ` : "Fenêtre indisponible. "}Estimation : une requête de scores par compétition, puis une requête d’événements par match suivi. Elle ne mesure pas le CPU ni la cadence réelle et peut évoluer avant le prochain passage.</p><div className="mt-3 space-y-1">{enabled.map((competition) => <div key={competition.id} className="rounded-lg border border-line/10 px-3 py-2 text-xs"><b>{competition.name}</b></div>)}{loaded && !enabled.length && <p className="text-xs text-amber-200">Aucune compétition n’a « Direct activé ».</p>}</div></section>
    </div>
    <section className="mt-4 rounded-2xl border border-amber-400/20 bg-surface p-4">
      <h2 className="text-sm font-black">Maintenir une compétition internationale</h2>
      <p className="mt-2 text-xs leading-5 text-muted">Pour suivre une compétition entière, même sans match d’une sélection belge. Le maintien dépend du bon fonctionnement de la tâche des sélections et de la présence d’au moins une sélection suivie. Le direct reste limité aux matchs présents dans Belfoot. Cela peut augmenter les appels API et le CPU pendant les matchs. À la fin, le suivi automatique reprend.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted">Compétition<select value={pinCompetition} onChange={(event) => setPinCompetition(event.target.value)} className="mt-1 block w-full rounded-lg border border-line/10 bg-surface2 px-3 py-2 text-sm text-content"><option value="">Choisir une compétition</option>{competitions.filter((item) => item.competition_scope === "international" && item.provider).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-xs text-muted">Jusqu’au (heure de cet appareil, maximum 31 jours)<input type="datetime-local" value={pinUntil} onChange={(event) => setPinUntil(event.target.value)} className="mt-1 block w-full rounded-lg border border-line/10 bg-surface2 px-3 py-2 text-sm text-content" /></label>
      </div>
      <button type="button" onClick={() => savePins()} disabled={!loaded || pinSaving || !pinCompetition || !pinUntil} className="mt-3 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Enregistrer le maintien</button>
      <div className="mt-3 space-y-2">{Object.entries(pins).map(([id, until]) => <div key={id} className="flex items-center justify-between gap-3 rounded-lg border border-line/10 px-3 py-2 text-xs"><span><b>{competitions.find((item) => item.id === id)?.name || "Compétition non retrouvée"}</b> · {Number.isFinite(Date.parse(until)) ? `jusqu’au ${new Date(until).toLocaleString("fr-BE")}` : "date invalide"}{Date.parse(until) <= Date.now() ? " · expiré" : ""}</span><button type="button" disabled={!loaded || pinSaving} onClick={() => savePins(id)} className="text-accent underline disabled:opacity-50">Retirer</button></div>)}</div>
      {pinMessage && <p role="status" className="mt-3 text-xs text-muted">{pinMessage}</p>}
    </section>
  </div>;
}
