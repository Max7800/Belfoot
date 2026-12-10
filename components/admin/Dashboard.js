"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Shield } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
const workflows = [
  { title: "Surveiller", detail: "État du site, des données et des sources", links: [["/admin/sync-overview", "État des traitements"], ["/admin/official-sources", "Sources officielles"], ["/admin/system-status", "Fiabilité des sources"], ["/admin/sync-history", "Journal des synchronisations"]] },
  { title: "Gérer les données", detail: "Joueurs, compétitions et synchronisations", links: [["/admin/jobs", "Synchronisations"], ["/admin/players", "Joueurs et effectifs"], ["/admin/competitions", "Compétitions"]] },
  { title: "Publier et animer", detail: "Rédaction et communauté", links: [["/admin/news", "Actualités"], ["/admin/contributions", "Contributions"], ["/admin/forum-moderation", "Forum"]] },
];

export default function Dashboard() {
  const [counts, setCounts] = useState({});
  const [jobs, setJobs] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const count = async (table, configure) => {
        let query = supabase.from(table).select("*", { count: "exact", head: true });
        if (configure) query = configure(query);
        const result = await query;
        if (result.error) throw result.error;
        return result.count;
      };
      const [tracked, clubs, matches, pending, jobsResult] = await Promise.all([
        count("players", (query) => query.eq("tracked", true)),
        count("clubs"),
        count("matches", (query) => query.gte("kickoff", today.toISOString())),
        count("contributions", (query) => query.eq("status", "pending")),
        supabase.from("job_runs").select("*").order("started_at", { ascending: false }).limit(6),
      ]);
      if (jobsResult.error) throw jobsResult.error;
      setCounts({ tracked, clubs, matches, pending });
      setJobs(jobsResult.data || []);
    })().catch(() => setLoadError("Impossible de charger les chiffres et le journal. Vérifie la connexion puis recharge cette page.")).finally(() => setLoading(false));
  }, []);

  const errors = jobs.filter((job) => job.status === "error");
  const Stat = ({ number, label }) => <div className="rounded-xl border border-line/10 bg-surface p-4"><div className="text-2xl font-black">{number ?? (loading ? "…" : "—")}</div><div className="text-xs text-muted">{label}</div></div>;

  return (
    <div>
      <div className="mb-6"><p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Centre de contrôle</p><h1 className="mt-1 text-2xl font-black">Vue d&apos;ensemble</h1><p className="mt-1 text-sm text-muted">Les accès utiles au quotidien et l&apos;état des données Belfoot.</p></div>

      {errors.length > 0 && <Link href="/admin/jobs" className="mb-5 flex items-start gap-3 rounded-xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm"><AlertTriangle className="mt-0.5 shrink-0 text-amber-300" size={18} /><span className="flex-1"><b className="block text-content">{errors.length} erreur{errors.length > 1 ? "s" : ""} parmi les six dernières exécutions</b><span className="text-muted">Le dernier incident concerne {errors[0].job_key}.</span></span><ArrowRight size={16} className="mt-1" /></Link>}

      {loadError && <p role="alert" className="mb-4 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{loadError}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat number={counts.tracked} label="Joueurs suivis" />
        <Stat number={counts.clubs} label="Clubs" />
        <Stat number={counts.matches} label="Matchs depuis aujourd’hui" />
        <Stat number={counts.pending} label="Contributions en attente" />
      </div>

      <h2 className="mb-2 mt-7 text-sm font-bold uppercase tracking-wider text-muted">Que veux-tu faire ?</h2>
      <div className="grid gap-3 lg:grid-cols-3">{workflows.map((workflow) => <section key={workflow.title} className="rounded-2xl border border-line/10 bg-surface p-4"><h3 className="font-black">{workflow.title}</h3><p className="mt-1 text-xs leading-5 text-muted">{workflow.detail}</p><div className="mt-3 divide-y divide-line/10">{workflow.links.map(([href, label]) => <Link key={href} href={href} prefetch={false} className="group flex items-center justify-between gap-3 py-3 text-sm font-bold hover:text-accent">{label}<ArrowRight size={15} className="text-muted group-hover:text-accent" /></Link>)}</div></section>)}</div>
      <div className="mt-7 flex items-center justify-between"><h2 className="text-sm font-bold uppercase tracking-wider text-muted">6 dernières exécutions enregistrées</h2><Link href="/admin/jobs" className="text-xs text-accent hover:underline">Tout afficher</Link></div>
      <div className="mt-2 divide-y divide-line/10 overflow-hidden rounded-xl border border-line/10 bg-surface">
        {jobs.map((job) => <div key={job.id} className="flex items-start gap-3 p-3 text-sm"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${job.status === "error" ? "bg-red-400" : job.status === "ok" ? "bg-green-400" : "bg-muted"}`} /><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{job.job_key}</b><span className="block truncate text-xs text-muted">{job.detail || new Date(job.started_at).toLocaleString("fr-BE")}</span></span><span className={`text-xs ${job.status === "error" ? "text-red-400" : job.status === "ok" ? "text-green-400" : "text-muted"}`}>{job.status}</span></div>)}
        {!loading && !loadError && jobs.length === 0 && <div className="flex items-center gap-2 p-4 text-sm text-muted"><Shield size={16} />Aucune exécution enregistrée.</div>}
      </div>
    </div>
  );
}
