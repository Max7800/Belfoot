"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { updateSiteSettings } from "@/lib/siteSettings";
import { DEFAULT_EDITORIAL_TABS, EDITORIAL_TOPICS, editorialSettings, isEditorialDossier, isEditorialPortrait } from "@/lib/editorialTaxonomy";
import { slugify } from "@/lib/slugify";
import { revalidateHomeNews } from "@/app/admin/revalidateHomeNews";

const FIELD = "rounded border border-line/15 bg-surface2 px-2 py-1.5 text-sm";
const BUTTON = "rounded border border-line/20 px-2 py-1.5 text-sm font-bold hover:border-accent/35";

export default function EditorialSettingsPanel({ value, entries, token, onSaved }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const patch = (key, next) => setForm((current) => ({ ...current, [key]: next }));
  const items = entries.filter((entry) => entry.published && !entry.deleted_at);
  const dossiers = items.filter((entry) => isEditorialDossier(entry, form?.rubrics));
  const portraits = items.filter((entry) => isEditorialPortrait(entry, form?.rubrics));
  const options = [
    ...EDITORIAL_TOPICS.map(({ id, label }) => ({ label, value: `topic:${id}` })),
    ...(form?.rubrics || []).map(({ id, label }) => ({ label, value: `rubric:${id}` })),
  ];

  function open() {
    setForm({ ...editorialSettings(value), rubrics: editorialSettings(value).rubrics.map((rubric) => ({ ...rubric })) });
    setMessage("");
  }

  function updateRow(key, index, partial) {
    patch(key, form[key].map((item, position) => position === index ? { ...item, ...partial } : item));
  }

  function moveTab(index, offset) {
    const next = form.tabs.slice();
    const target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    patch("tabs", next);
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      if (form.rubrics.some((item) => !item.label.trim()) || form.tabs.some((item) => !item.label.trim())) {
        throw new Error("Donne un nom à chaque rubrique et à chaque onglet.");
      }
      const edited = { ...form, rubrics: form.rubrics.map((rubric) => ({ ...rubric, id: rubric.id || slugify(rubric.label) })) };
      if (new Set(edited.rubrics.map(({ id }) => id)).size !== edited.rubrics.length) throw new Error("Deux rubriques portent le même nom.");
      const next = editorialSettings(edited);
      if (next.rubrics.length !== edited.rubrics.length || next.tabs.length !== edited.tabs.length) throw new Error("Vérifie les noms et les filtres.");
      await updateSiteSettings(supabase, { editorial: next }, { expected: { editorial: value } });
      onSaved(next);
      setForm(null);
      const refreshed = await revalidateHomeNews(token).catch(() => false);
      setMessage(refreshed ? "Réglages enregistrés." : "Réglages enregistrés. L’accueil sera actualisé au prochain rafraîchissement du cache.");
    } catch (error) {
      setMessage(error.message || "Enregistrement impossible.");
    } finally { setBusy(false); }
  }

  return <section className="mb-4 space-y-3 rounded-xl border border-line/15 bg-surface p-3" aria-label="Réglages éditoriaux">
    {!form && <button type="button" className={BUTTON} onClick={open}>Gérer les rubriques et la une</button>}
    {form && <>
      <label className="block space-y-1 text-sm font-bold">Article épinglé à la une
        <select className={`block w-full ${FIELD}`} value={form.featuredId || ""} onChange={(event) => patch("featuredId", event.target.value || null)}>
          <option value="">Automatique · publication la plus récente</option>
          {!items.some(({ id }) => id === form.featuredId) && form.featuredId && <option value={form.featuredId}>Publication épinglée devenue indisponible</option>}
          {items.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm font-bold">Dossier à garder sur l’accueil
        <select className={`block w-full ${FIELD}`} value={form.dossierId || ""} onChange={(event) => patch("dossierId", event.target.value || null)}>
          <option value="">Aucun dossier</option>
          {form.dossierId && !dossiers.some(({ id }) => id === form.dossierId) && <option value={form.dossierId}>Dossier sélectionné indisponible</option>}
          {dossiers.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm font-bold">Portrait à mettre en premier sur l’accueil
        <select className={`block w-full ${FIELD}`} value={form.portraitId || ""} onChange={(event) => patch("portraitId", event.target.value || null)}>
          <option value="">Automatique · les deux derniers portraits</option>
          {form.portraitId && !portraits.some(({ id }) => id === form.portraitId) && <option value={form.portraitId}>Portrait sélectionné indisponible</option>}
          {portraits.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <div className="space-y-2">
        <h3 className="text-sm font-bold">Rubriques récurrentes</h3>
        {form.rubrics.map((rubric, index) => <div key={rubric.id || index} className="flex items-center gap-2">
          <input aria-label={`Nom de la rubrique ${index + 1}`} maxLength={60} value={rubric.label} className={`min-w-0 flex-1 ${FIELD}`} onChange={(event) => updateRow("rubrics", index, { label: event.target.value })} />
          {!rubric.id && <button type="button" className={BUTTON} onClick={() => patch("rubrics", form.rubrics.filter((_, n) => n !== index))}>Retirer</button>}
        </div>)}
        <button type="button" className={BUTTON} onClick={() => patch("rubrics", [...form.rubrics, { id: "", label: "" }])}>Ajouter une rubrique</button>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-bold">Onglets de l’accueil</h3>
        {form.tabs.map((tab, index) => <div key={tab.id} className="flex flex-wrap items-center gap-2">
          <input aria-label={`Nom de l’onglet ${index + 1}`} maxLength={60} value={tab.label} onChange={(event) => updateRow("tabs", index, { label: event.target.value })} className={`min-w-24 flex-1 ${FIELD}`} />
          <select aria-label={`Filtre de l’onglet ${index + 1}`} value={tab.filter} onChange={(event) => updateRow("tabs", index, { filter: event.target.value })} className={FIELD}>
            {options.filter(({ value }) => !value.endsWith(":")).map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button type="button" className={BUTTON} disabled={!index} aria-label="Monter l’onglet" onClick={() => moveTab(index, -1)}>↑</button>
          <button type="button" className={BUTTON} disabled={index === form.tabs.length - 1} aria-label="Descendre l’onglet" onClick={() => moveTab(index, 1)}>↓</button>
          <button type="button" className={BUTTON} onClick={() => patch("tabs", form.tabs.filter(({ id }) => id !== tab.id))}>Retirer</button>
        </div>)}
        <button type="button" className={BUTTON} onClick={() => patch("tabs", [...form.tabs, { id: `onglet-${crypto.randomUUID()}`, label: "", filter: DEFAULT_EDITORIAL_TABS[0].filter }])}>Ajouter un onglet</button>
      </div>
      <div className="flex gap-2">
        <button type="button" className="rounded bg-accent px-3 py-1.5 text-sm font-bold text-white" disabled={busy} onClick={save}>Enregistrer les réglages</button>
        <button type="button" className={BUTTON} disabled={busy} onClick={() => setForm(null)}>Annuler</button>
      </div>
    </>}
    {message && <p role="status" className="text-sm text-muted">{message}</p>}
  </section>;
}
