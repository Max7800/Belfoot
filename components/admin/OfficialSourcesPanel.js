"use client";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
const sources = [
  { name: "UEFA", scope: "Tirages et calendriers des sélections suivies", detail: "Les éditions et groupes doivent être reconnus et validés ; une réponse incomplète ne confirme pas le tirage.", href: "/admin/system-status", action: "Voir les tirages et la fiabilité" },
  { name: "FIFA", scope: "Classement mondial, éditions et compétitions suivies", detail: "Le classement peut être automatique ; la saisie manuelle reste disponible. Les autres données dépendent des éditions couvertes.", href: "/admin/rankings", action: "Voir le classement FIFA" },
  { name: "RBFA", scope: "Listes officielles des sélections belges", detail: "Le suivi des listes et les problèmes de liaison sont visibles dans l'état de fiabilité.", href: "/admin/system-status", action: "Voir les listes officielles" },
  { name: "Pro League", scope: "Compétitions et données du championnat belge", detail: "Consulte les sources configurées et le suivi des compétitions. Cela ne garantit pas une vérification automatique directe auprès de la Pro League.", href: "/admin/providers", action: "Voir les sources configurées" },
];
export default function OfficialSourcesPanel() {
  return <div className="space-y-6"><header><p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Centre de contrôle</p><h1 className="mt-1 text-2xl font-black">Sources officielles</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted">Retrouve les contrôles par organisme. Cette page ne lance aucune synchronisation ; les états détaillés se consultent dans les panneaux existants.</p></header>
    <div className="grid gap-3 md:grid-cols-2">{sources.map((source) => <section key={source.name} className="flex flex-col rounded-2xl border border-line/10 bg-surface p-5"><div className="flex items-center gap-2"><ShieldCheck size={18} className="text-accent" /><h2 className="font-black">{source.name}</h2></div><p className="mt-3 text-sm font-bold">{source.scope}</p><p className="mt-2 flex-1 text-sm leading-6 text-muted">{source.detail}</p><Link href={source.href} prefetch={false} className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-accent hover:underline">{source.action}<ArrowRight size={15} /></Link></section>)}</div>
    <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm text-muted">Une source configurée ou une dernière réussite ne garantit pas que toutes les compétitions et tous les matchs sont couverts.</p></div>;
}
