"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { unpublishNewsEntryChecked } from "@/lib/entries";
import { revalidateHomeNews } from "@/app/admin/revalidateHomeNews";

export default function ArticleEditBoundary({ entry, rubrics, children }) {
  const { isAdmin, session } = useAuth();
  const router = useRouter();
  const [Form, setForm] = useState(null);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // L'éditeur riche pèse plusieurs centaines de Ko : il se télécharge au clic,
  // jamais à la simple lecture d'un article.
  async function open() {
    setOpening(true); setError("");
    try {
      const { default: ArticleEditForm } = await import("@/components/admin/ArticleEditForm");
      setForm(() => ArticleEditForm);
    } catch { setError("L’éditeur n’a pas pu être chargé. Vérifie ta connexion et réessaie."); }
    finally { setOpening(false); }
  }
  async function unpublish() {
    if (!isAdmin || busy || !confirm("Mettre cet article hors ligne ? Il sera conservé dans les brouillons et pourra être republié.")) return;
    setBusy(true); setError("");
    try {
      await unpublishNewsEntryChecked(entry);
      const refreshed = await revalidateHomeNews(session?.access_token, entry.slug).catch(() => false);
      if (!refreshed) alert("Article mis hors ligne, mais le rafraîchissement des caches éditoriaux a échoué.");
      router.replace("/admin/news");
    } catch (e) { setError(e.message || "La mise hors ligne a échoué."); }
    finally { setBusy(false); }
  }
  if (!isAdmin) return children;
  if (!Form) return <><div className="mx-auto mb-4 max-w-3xl"><div className="flex flex-wrap gap-2"><button type="button" disabled={busy || opening} onClick={open} className="rounded-lg border border-accent/50 px-3 py-2 text-sm font-bold text-accent disabled:opacity-50">{opening ? "Ouverture de l’éditeur…" : "Modifier cet article"}</button>
    <button type="button" disabled={busy || opening} onClick={unpublish} className="rounded-lg border border-amber-400/40 px-3 py-2 text-sm font-bold text-amber-400 disabled:opacity-50">{busy ? "Retrait…" : "Mettre hors ligne"}</button></div>
    {error && <p role="status" className="mt-2 text-sm text-muted">{error}</p>}</div>{children}</>;
  return <Form entry={entry} rubrics={rubrics} token={session?.access_token}
    onClose={(message) => { setForm(null); setError(message); }} />;
}
