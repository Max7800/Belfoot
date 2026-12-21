"use client";

import { Link2 } from "lucide-react";
import { useState } from "react";

export default function ArticleShare({ title, url }) {
  const [feedback, setFeedback] = useState("");
  const x = `https://twitter.com/intent/tweet?${new URLSearchParams({ text: title, url })}`;
  const facebook = `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: url })}`;
  const style = "inline-flex items-center gap-1.5 rounded-lg border border-line/20 px-2.5 py-1.5 font-bold text-content hover:border-line/40 hover:bg-surface";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("Lien copié.");
    } catch {
      setFeedback("Tu peux copier le lien depuis la barre d’adresse.");
    }
  }

  return <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="Partager l’article" role="group">
    <a className={style} href={x} target="_blank" rel="noopener noreferrer">Partager sur X</a>
    <a className={style} href={facebook} target="_blank" rel="noopener noreferrer">Partager sur Facebook</a>
    <button className={style} type="button" onClick={copyLink}><Link2 size={14} aria-hidden />Copier le lien</button>
    <span role="status" className="text-muted">{feedback}</span>
  </div>;
}
