"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { updateSiteSettings } from "@/lib/siteSettings";
import { UEFA_EURO_2028_PROVISIONAL_KEY } from "@/lib/uefaProvisionalDraw";
const sources = [
  { name: "UEFA", scope: "Tirages et calendriers des sélections suivies", detail: "Les éditions et groupes doivent être reconnus et validés ; une réponse incomplète ne confirme pas le tirage.", href: "/admin/system-status", action: "Voir les tirages et la fiabilité" },
  { name: "FIFA", scope: "Classement mondial, éditions et compétitions suivies", detail: "Le classement peut être automatique ; la saisie manuelle reste disponible. Les autres données dépendent des éditions couvertes.", href: "/admin/rankings", action: "Voir le classement FIFA" },
  { name: "RBFA", scope: "Listes officielles des sélections belges", detail: "Le suivi des listes et les problèmes de liaison sont visibles dans l'état de fiabilité.", href: "/admin/system-status", action: "Voir les listes officielles" },
  { name: "Pro League", scope: "Compétitions et données du championnat belge", detail: "Consulte les sources configurées et le suivi des compétitions. Cela ne garantit pas une vérification automatique directe auprès de la Pro League.", href: "/admin/providers", action: "Voir les sources configurées" },
];
export default function OfficialSourcesPanel() {
  const [uefa, setUefa] = useState(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const loaded = useRef(null);
  useEffect(() => {
    let active = true;
    supabase.from("site_settings").select("data").eq("id", 1).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error || !data) { setMessage(`Lecture impossible : ${error?.message || "réglages absents"}`); return; }
      loaded.current = data.data?.football_uefa_provisional_enabled ?? null;
      setUefa({ enabled: loaded.current === true, snapshot: data.data?.[UEFA_EURO_2028_PROVISIONAL_KEY] || null });
    }).catch((error) => { if (active) setMessage(`Lecture impossible : ${error?.message || "erreur inconnue"}`); });
    return () => { active = false; };
  }, []);
  const setUefaEnabled = async (enabled) => {
    if (!uefa || saving) return;
    if (enabled && !window.confirm("Activer la lecture UEFA conditionnelle ? Elle utilise le passage national existant et peut augmenter légèrement le CPU et les accès à la source officielle.")) return;
    setSaving(true); setMessage("");
    try {
      await updateSiteSettings(supabase, { football_uefa_provisional_enabled: enabled }, { expected: { football_uefa_provisional_enabled: loaded.current } });
      loaded.current = enabled;
      setUefa((current) => ({ ...current, enabled }));
      setMessage(enabled ? "Surveillance autorisée ; aucun relevé n’a été lancé par cette page." : "Surveillance désactivée. Le dernier relevé reste conservé.");
    } catch (error) { setMessage(error?.message || "Enregistrement impossible"); }
    setSaving(false);
  };
  return <div className="space-y-6"><header><p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Centre de contrôle</p><h1 className="mt-1 text-2xl font-black">Sources officielles</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted">Retrouve les contrôles par organisme. Cette page ne lance aucune synchronisation ; les états détaillés se consultent dans les panneaux existants.</p></header>
    <div className="grid gap-3 md:grid-cols-2">{sources.map((source) => <section key={source.name} className="flex flex-col rounded-2xl border border-line/10 bg-surface p-5"><div className="flex items-center gap-2"><ShieldCheck size={18} className="text-accent" /><h2 className="font-black">{source.name}</h2></div><p className="mt-3 text-sm font-bold">{source.scope}</p><p className="mt-2 flex-1 text-sm leading-6 text-muted">{source.detail}</p><Link href={source.href} prefetch={false} className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-accent hover:underline">{source.action}<ArrowRight size={15} /></Link></section>)}</div>
    <section className="rounded-2xl border border-line/10 bg-surface p-5"><h2 className="font-black">UEFA · places conditionnelles Euro 2028</h2><p className="mt-2 text-sm text-muted">Conserve le tirage officiel d’origine sans transformer les places conditionnelles en matchs confirmés. Après une réussite, la source est vérifiée au plus une fois par semaine ; en cas d’erreur, une nouvelle tentative peut avoir lieu après un jour. Le passage national existant doit fonctionner.</p>
      <p className="mt-3 text-sm">État : <b>{uefa ? (uefa.enabled ? "surveillance autorisée" : "désactivée") : "inconnu"}</b>{Number.isFinite(Date.parse(uefa?.snapshot?.observedAt || "")) && <> · dernier relevé : {new Date(uefa.snapshot.observedAt).toLocaleString("fr-BE", { timeZone: "Europe/Brussels" })}</>}{uefa?.snapshot?.error && <> · dernière erreur : {uefa.snapshot.error}</>}</p>
      <p className="mt-2 text-xs text-muted">Ces lectures supplémentaires peuvent consommer du CPU Vercel. Elles ne s’exécutent plus lorsque le tirage définitif valide est connu.</p>
      <button type="button" disabled={!uefa || saving} onClick={() => setUefaEnabled(!uefa.enabled)} className="mt-3 rounded-xl border border-line/20 px-4 py-2 text-sm font-bold disabled:opacity-50">{uefa?.enabled ? "Désactiver cette surveillance" : "Autoriser cette surveillance"}</button>{message && <p role="status" className="mt-3 text-xs text-muted">{message}</p>}
    </section>
    <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm text-muted">Une source configurée ou une dernière réussite ne garantit pas que toutes les compétitions et tous les matchs sont couverts.</p></div>;
}
