"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { slugify } from "@/lib/slugify";
import { supabase } from "@/lib/supabaseClient";

const box = "rounded border border-line/10 bg-surface2 px-2 py-1.5 text-sm text-content";
const button = "rounded-lg border border-line/15 px-3 py-1.5 text-sm font-bold hover:border-accent/40 disabled:opacity-50";

export default function ForumModerationPanel() {
  const [categories, setCategories] = useState([]);
  const [topics, setTopics] = useState([]);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const [cats, tops] = await Promise.all([
      supabase.from("forum_categories").select("id,name,slug,position,description").order("position").order("id"),
      supabase.from("forum_topics").select("id,title,author_name,pinned,locked,forum_posts(id)")
        .is("forum_posts.deleted_at", null).limit(1, { referencedTable: "forum_posts" }).order("created_at", { ascending: false }).limit(50),
    ]);
    if (cats.error || tops.error) {
      setNotice({ error: "Les espaces ou les sujets n’ont pas pu être chargés." });
      return;
    }
    setCategories(cats.data || []);
    setTopics(tops.data || []);
  }
  useEffect(() => { load(); }, []);

  async function write(request, success) {
    setBusy(true);
    setNotice(null);
    try {
      const { error, data } = await request;
      if (error) throw error;
      if (!data?.length) throw new Error("Cette modification n’a pas été enregistrée.");
      setNotice({ message: success });
      await load();
      return true;
    } catch (error) {
      setNotice({ error: error.code === "23505" ? "Un espace porte déjà ce nom." : error.message });
      return false;
    } finally { setBusy(false); }
  }

  async function addSpace(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const name = values.get("name").trim();
    const slug = slugify(name);
    if (!slug) {
      setNotice({ error: "Donne un nom à l’espace." });
      return;
    }
    const positions = categories.map((space) => space.position ?? 0);
    const position = !positions.length ? 0
      : values.has("first") ? Math.min(...positions) - 1 : Math.max(...positions) + 1;
    const created = await write(
      supabase.from("forum_categories").insert({ name, slug, description: values.get("description").trim() || null, position }).select("id"),
      "Espace ajouté.",
    );
    if (created) form.reset();
  }

  async function editSpace(event, id) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const name = values.get("name").trim();
    const position = Number(values.get("position"));
    if (!name || !Number.isInteger(position)) {
      setNotice({ error: "Indique un nom et un ordre d’affichage entier." });
      return;
    }
    await write(
      supabase.from("forum_categories").update({ name, position, description: values.get("description").trim() || null }).eq("id", id).select("id"),
      "Espace enregistré.",
    );
  }

  const delCat = async (id) => {
    if (confirm("Supprimer cet espace et tous ses sujets ?")) {
      await write(supabase.from("forum_categories").delete().eq("id", id).select("id"), "Espace supprimé.");
    }
  };
  const patchTopic = (id, patch) => write(supabase.from("forum_topics").update(patch).eq("id", id).select("id"), "Sujet mis à jour.");
  const delTopic = async (id) => {
    if (confirm("Supprimer ce sujet et ses messages ?")) {
      await write(supabase.from("forum_topics").delete().eq("id", id).select("id"), "Sujet supprimé.");
    }
  };

  return <div>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">Le Noyau</h2>
      <Link href="/forum" className="text-sm font-bold text-accent">Voir le Noyau</Link>
    </div>
    {notice && <p role={notice.error ? "alert" : "status"} className={`mb-3 text-sm ${notice.error ? "text-red-300" : "text-muted"}`}>{notice.error || notice.message}</p>}

    <section aria-labelledby="noyau-spaces" className="mb-6 space-y-3 rounded-xl border border-line/10 bg-surface p-3">
      <h3 id="noyau-spaces" className="text-sm font-bold">Espaces du Noyau</h3>
      <form className="grid gap-2 rounded-lg border border-line/15 bg-surface2 p-3" onSubmit={addSpace}>
        <label className="text-sm font-semibold">Nom du nouvel espace
          <input name="name" required maxLength={100} className={`mt-1 block w-full ${box}`} />
        </label>
        <label className="text-sm font-semibold">Présentation
          <textarea name="description" rows={3} maxLength={5000} className={`mt-1 block w-full ${box}`} />
        </label>
        <label className="flex items-center gap-2 text-sm"><input name="first" type="checkbox" /> Afficher en premier</label>
        <div><button type="submit" disabled={busy} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50">Ajouter l’espace</button></div>
      </form>
      {categories.map((space) => <form key={space.id} onSubmit={(event) => editSpace(event, space.id)} className="grid gap-2 rounded-lg border border-line/10 bg-surface2 p-3">
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
          <label className="text-xs font-semibold text-muted">Nom
            <input name="name" required maxLength={100} defaultValue={space.name} className={`mt-1 block w-full ${box}`} />
          </label>
          <label className="text-xs font-semibold text-muted">Ordre
            <input name="position" type="number" step={1} required defaultValue={space.position ?? 0} className={`mt-1 block w-full ${box}`} />
          </label>
        </div>
        <label className="text-xs font-semibold text-muted">Présentation de {space.name}
          <textarea name="description" defaultValue={space.description || ""} rows={3} maxLength={5000} className={`mt-1 block w-full ${box}`} />
        </label>
        <div className="flex items-center gap-2">
          <button type="submit" disabled={busy} className={button}>Enregistrer</button>
          <Link href={`/forum/c/${space.slug}`} className="text-xs text-accent">Ouvrir</Link>
          <button type="button" disabled={busy} onClick={() => delCat(space.id)} className="ml-auto px-2 text-xs text-muted hover:text-red-300">Supprimer l’espace</button>
        </div>
      </form>)}
    </section>

    <section aria-labelledby="noyau-moderation" className="rounded-xl border border-line/10 bg-surface p-3">
      <h3 id="noyau-moderation" className="mb-2 text-sm font-bold">Sujets récents</h3>
      <div className="divide-y divide-line/10">
        {topics.map((topic) => <div key={topic.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <Link href={`/forum/${topic.id}`} className="min-w-0 flex-1 truncate hover:text-accent">{topic.title}
            <span className="text-[11px] text-muted"> · {topic.forum_posts?.length ? topic.author_name || "Membre" : "Sans message visible"}</span>
          </Link>
          <button type="button" disabled={busy} onClick={() => patchTopic(topic.id, { pinned: !topic.pinned })} className={`rounded px-2 py-0.5 text-xs ${topic.pinned ? "bg-amber-400/20 text-amber-300" : "text-muted hover:text-content"}`}>{topic.pinned ? "Désépingler" : "Épingler"}</button>
          <button type="button" disabled={busy} onClick={() => patchTopic(topic.id, { locked: !topic.locked })} className={`rounded px-2 py-0.5 text-xs ${topic.locked ? "bg-red-400/20 text-red-300" : "text-muted hover:text-content"}`}>{topic.locked ? "Déverrouiller" : "Verrouiller"}</button>
          <button type="button" disabled={busy} onClick={() => delTopic(topic.id)} className="px-2 text-xs text-muted hover:text-red-300">Supprimer</button>
        </div>)}
        {topics.length === 0 && <p className="py-2 text-xs text-muted">Aucun sujet.</p>}
      </div>
    </section>
  </div>;
}
