"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, FileSpreadsheet, TriangleAlert, Undo2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { detectSeasonYear } from "@/lib/seasonTables";
import { distinctProviderCompetitions, PLAN_COMPETITION_COLUMNS, requestSeasonTables } from "@/components/admin/importPlanShared";

const FIELD = "w-full rounded-lg border border-line/15 bg-surface2 px-3 py-2 text-sm";
const BUTTON = "rounded-lg border border-line/20 px-3 py-2 text-sm font-bold disabled:opacity-50";
// Seules les saisons terminées ont un effectif définitif.
const LAST_YEAR = new Date().getFullYear() - (new Date().getMonth() >= 6 ? 1 : 2);
const YEARS = Array.from({ length: 12 }, (_, index) => LAST_YEAR - index);
const seasonLabel = (year) => `${year}-${year + 1}`;
const figures = (values) => values ? `${values[0]} m · ${values[1]} tit. · ${values[2]} min · ${values[3]} b · ${values[4] ?? "–"} p` : "aucune ligne";

function Lines({ title, help, items, open = false }) {
  if (!items?.length) return null;
  return <details open={open} className="rounded-xl border border-line/15 bg-surface">
    <summary className="cursor-pointer px-3 py-2.5 text-sm font-bold">{title} <span className="text-muted">({items.length})</span></summary>
    <div className="border-t border-line/10 px-3 py-2">
      {help && <p className="mb-2 text-xs text-muted">{help}</p>}
      <ul className="max-h-96 space-y-2 overflow-y-auto text-xs">
        {items.map((item, index) => <li key={`${item.club}-${item.name}-${index}`}>
          <b>{item.name}</b> <span className="text-muted">{item.club}</span>
          <span className="block tabular-nums text-muted">{figures(item.before)}{item.after && <> → <b className="text-content">{figures(item.after)}</b></>}</span>
          {item.link && <span className="block text-amber-500">{item.link}</span>}
        </li>)}
      </ul>
    </div>
  </details>;
}

// Tableaux de saison : l'effectif complet d'un championnat terminé, contrôlé puis écrit en une
// fois. Le contrôle ne modifie rien ; l'écriture demande une confirmation et peut être annulée.
export default function SeasonTablesPanel() {
  const [competitions, setCompetitions] = useState([]);
  const [competitionId, setCompetitionId] = useState("");
  const [year, setYear] = useState(LAST_YEAR);
  const [files, setFiles] = useState([]);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState("");
  const [confirming, setConfirming] = useState("");
  const [message, setMessage] = useState(null);

  useEffect(() => {
    supabase.from("competitions").select(PLAN_COMPETITION_COLUMNS).not("provider", "is", null).order("name").then(({ data, error }) => {
      if (error) { setMessage({ error: true, text: error.message }); return; }
      const belgian = (row) => ["144", "145"].indexOf(String(row.external_id)) + 1 || 9;
      const rows = distinctProviderCompetitions(data || []).sort((a, b) => belgian(a) - belgian(b) || a.name.localeCompare(b.name));
      setCompetitions(rows);
      setCompetitionId(rows[0]?.id || "");
    });
  }, []);

  const reset = () => { setReport(null); setConfirming(""); setMessage(null); };
  const payload = useMemo(() => ({ competitionId, year, files: files.map(({ text }) => text) }), [competitionId, year, files]);
  const refused = report?.clubs.filter((club) => !club.ok) || [];

  async function choose(event) {
    reset();
    const chosen = [...event.target.files];
    const loaded = await Promise.all(chosen.map(async (file) => ({ name: file.name, text: await file.text() })));
    const detected = detectSeasonYear(loaded.map(({ text }) => text));
    if (YEARS.includes(detected)) setYear(detected);
    setFiles(loaded);
  }
  async function run(action, extra) {
    setBusy(action); setConfirming(""); setMessage(null);
    try {
      const result = await requestSeasonTables({ ...payload, ...extra, action });
      if (action === "undo") setMessage({ text: `Import annulé : ${result.restored} lignes remises comme avant${result.removed ? `, ${result.removed} lignes ajoutées retirées` : ""}.` });
      if (action === "apply") setMessage({ text: `${result.written} lignes écrites et verrouillées.` });
      if (action === "preview") setReport(result.report);
      else setReport((await requestSeasonTables({ ...payload, action: "preview" })).report);
    } catch (error) {
      if (error.report) setReport(error.report);
      setMessage({ error: true, text: error.message });
    } finally { setBusy(""); }
  }

  return <div className="max-w-3xl space-y-4">
    <header>
      <h1 className="flex items-center gap-2 text-2xl font-black"><FileSpreadsheet aria-hidden className="h-6 w-6 text-accent" />Tableaux de saison</h1>
      <p className="mt-1 text-sm text-muted">Corrige une saison terminée à partir de l’effectif complet des clubs. Le contrôle ne modifie rien.</p>
    </header>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-bold">Compétition
        <select className={FIELD} value={competitionId} onChange={(event) => { setCompetitionId(event.target.value); reset(); }}>{competitions.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select>
      </label>
      <label className="space-y-1 text-sm font-bold">Saison
        <select className={FIELD} value={year} onChange={(event) => { setYear(Number(event.target.value)); reset(); }}>{YEARS.map((value) => <option key={value} value={value}>{seasonLabel(value)}</option>)}</select>
      </label>
    </div>
    <label className="block space-y-1 text-sm font-bold">Fichiers CSV (tous ceux de la saison en même temps)
      <input type="file" multiple className={FIELD} onChange={choose} />
    </label>
    {files.length > 0 && <p className="text-xs text-muted">{files.map(({ name }) => name).join(" · ")}</p>}
    <button type="button" className="rounded-lg bg-accent px-4 py-2.5 text-sm font-black text-white disabled:opacity-50" disabled={!files.length || !competitionId || Boolean(busy)} onClick={() => run("preview")}>{busy === "preview" ? "Contrôle en cours…" : "Contrôler"}</button>
    {message && <p role="status" className={`rounded-lg border px-3 py-2 text-sm font-bold ${message.error ? "border-amber-500/40 text-amber-500" : "border-emerald-500/40 text-emerald-500"}`}>{message.text}</p>}

    {report && <section className="space-y-3" aria-label="Résultat du contrôle">
      {report.errors.length > 0 && <div className="rounded-xl border border-amber-500/40 p-3 text-sm">
        <b className="flex items-center gap-2"><TriangleAlert aria-hidden className="h-4 w-4 text-amber-500" />À corriger dans les fichiers</b>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">{report.errors.slice(0, 40).map((error) => <li key={error}>{error}</li>)}</ul>
      </div>}
      <div className="rounded-xl border border-line/15 bg-surface p-3 text-sm">
        <b className="flex items-center gap-2"><CheckCircle2 aria-hidden className="h-4 w-4 text-emerald-500" />{report.clubs.length - refused.length} clubs sur {report.clubs.length} ont un compte juste</b>
        <p className="mt-1 text-xs text-muted">Titularisations = 11 × matchs, minutes et buts cohérents avec nos scores. Un club dont le compte est faux n’est pas écrit.</p>
        {refused.map((club) => <p key={club.club} className="mt-2 text-xs text-amber-500"><b>{club.club}</b> : {club.problems.join(" ; ")}.</p>)}
      </div>
      <Lines title="Lignes à réécrire" items={report.rewritten} help="Avant → après." />
      <Lines title="Passes manquantes à ajouter" items={report.assistsAdded} />
      <Lines title="Joueurs à ajouter" items={report.created} help="Ils ont une fiche, mais aucune ligne pour cette saison." />
      <Lines title="Lignes à vider" items={report.emptied} help="Ces joueurs ne figurent pas dans l’effectif complet du club : la ligne passe à zéro." />
      <Lines title="À regarder, non modifiées" items={report.toReview} open />
      <Lines title="Petits écarts, laissés tels quels" items={report.differences} help="Nos lignes complètes : seuls les buts ou les passes diffèrent." />
      <Lines title="Déjà verrouillées, différentes" items={report.alreadyLocked} />
      <Lines title="Joueurs sans fiche sur le site" items={report.unknown} />
      <p className="text-xs text-muted">{report.confirmed} lignes déjà justes.</p>
      {report.total > 0 && report.errors.length === 0 && (confirming === "apply"
        ? <div className="space-y-2 rounded-xl border border-accent/40 p-3">
          <p className="text-sm font-bold">Écrire {report.total} lignes en {seasonLabel(year)} ? Tout passe ou rien ne passe, et tu pourras annuler.</p>
          <div className="flex gap-2"><button type="button" className="rounded-lg bg-accent px-4 py-2 text-sm font-black text-white" disabled={Boolean(busy)} onClick={() => run("apply", { fingerprint: report.fingerprint })}>Oui, écrire</button><button type="button" className={BUTTON} onClick={() => setConfirming("")}>Non</button></div>
        </div>
        : <button type="button" className="rounded-lg bg-accent px-4 py-2.5 text-sm font-black text-white disabled:opacity-50" disabled={Boolean(busy)} onClick={() => setConfirming("apply")}>{busy === "apply" ? "Écriture en cours…" : `Écrire ${report.total} lignes`}</button>)}
      {report.undoable > 0 && (confirming === "undo"
        ? <div className="flex flex-wrap items-center gap-2 text-sm"><b>Remettre {report.undoable} lignes comme avant ?</b><button type="button" className={BUTTON} disabled={Boolean(busy)} onClick={() => run("undo", { batch: report.batch })}>Oui, annuler l’import</button><button type="button" className={BUTTON} onClick={() => setConfirming("")}>Non</button></div>
        : <button type="button" className={`${BUTTON} flex items-center gap-2`} disabled={Boolean(busy)} onClick={() => setConfirming("undo")}><Undo2 aria-hidden className="h-4 w-4" />Annuler cet import ({report.undoable} lignes)</button>)}
    </section>}
  </div>;
}
