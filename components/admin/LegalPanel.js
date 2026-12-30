"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { updateSiteSettings } from "@/lib/siteSettings";
import { LEGAL_FIELDS, invalidLegal, missingLegal, normalizeLegal } from "@/lib/legalIdentity";

export default function LegalPanel() {
  const [legal, setLegal] = useState(null);
  const [status, setStatus] = useState("");
  useEffect(() => {
    supabase.from("site_settings").select("legal:data->legal").eq("id", 1).maybeSingle()
      .then(({ data, error }) => error ? setStatus("Lecture impossible : recharge la page.") : setLegal(normalizeLegal(data?.legal)));
  }, []);
  const save = async (event) => {
    event.preventDefault();
    const names = (fields) => fields.map(({ label }) => label.toLowerCase()).join(" ; ");
    const invalid = invalidLegal(legal);
    if (invalid.length) { setStatus(`Non enregistré, à corriger : ${names(invalid)}.`); return; }
    const missing = missingLegal(legal);
    setStatus("Enregistrement…");
    try { await updateSiteSettings(supabase, { legal: { ...normalizeLegal(legal), updatedAt: new Date().toISOString() } }); setStatus(missing.length ? `Enregistré. Encore vide avant d’ouvrir le site : ${names(missing)}.` : "Enregistré. Les trois pages légales sont à jour."); }
    catch (error) { setStatus(`Non enregistré : ${error.message || error}`); }
  };
  return <form onSubmit={save} className="max-w-xl">
    <h2 className="mb-2 text-lg font-bold">Mentions légales</h2>
    <p className="mb-4 text-sm leading-6 text-muted">Ces informations s’affichent dans les mentions légales, les conditions d’utilisation et la confidentialité. Elles sont publiques. Tu peux en enregistrer une partie et compléter plus tard.</p>
    {legal && <div className="space-y-3">{LEGAL_FIELDS.map(({ key, label, type = "text", required }) => <label key={key} className="block text-sm text-muted">{label}{!required && " (facultatif)"}
      <input type={type} value={legal[key]} onChange={(event) => setLegal({ ...legal, [key]: event.target.value })} {...(type === "number" ? { min: 13, max: 18 } : {})} className="mt-1 w-full rounded-lg border border-line/15 bg-surface2 px-3 py-2.5 text-base text-content" />
    </label>)}
      <button type="submit" disabled={status === "Enregistrement…"} className="min-h-11 rounded-xl bg-accent px-5 text-sm font-bold text-white disabled:opacity-50">Enregistrer</button></div>}
    {status && <p role="status" className="mt-3 text-sm">{status}</p>}
  </form>;
}
