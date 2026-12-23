"use client";

import { useState } from "react";

// Pièces communes aux pages des joueurs belges et à l'accueil : panneaux et tuiles à bord
// fin, photo, logo, titre de bloc et boutons d'un même choix.
export const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400";
export const tile = "rounded-2xl border border-line/10 bg-gradient-to-br from-surface to-bg/60 text-content transition hover:border-accent/40";

// Nom de famille seul, pour les petites places : « M. Delorge-Knieper » → « Delorge-Knieper ».
export const shortName = (name) => String(name || "").split(/\s+/).slice(1).join(" ") || name;

export function Portrait({ player, className = "" }) {
  const [failed, setFailed] = useState(null);
  const url = player.photo_url;
  const initials = (player.name || "BF").split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  // Une photo en échec avant l'arrivée du JavaScript ne déclenche plus onError.
  const check = (image) => { if (image?.complete && !image.naturalWidth) setFailed(url); };
  return <span className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-surface font-black text-content/70 ring-1 ring-line/10 ${className}`}><span aria-hidden="true">{initials}</span>{url && failed !== url && <img ref={check} src={url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-top" onError={() => setFailed(url)} />}</span>;
}

// Qui suivre dans un match : jusqu'à trois photos, puis les noms en doré. Même pied de tuile
// à l'accueil, chez les Belges à l'étranger et chez les espoirs.
export function MatchPlayers({ players }) {
  return <span className="flex min-w-0 items-center gap-3 border-t border-line/10 pt-3">
    <span className="flex shrink-0 -space-x-2.5">{players.slice(0, 3).map((player) => <Portrait key={player.id} player={player} className="h-9 w-9 rounded-full text-[10px] ring-2 ring-surface" />)}</span>
    <span className="min-w-0"><b className="block truncate text-xs text-amber-300 [[data-theme=light]_&]:text-amber-800">{players.slice(0, 2).map((player) => shortName(player.name)).join(", ")}{players.length > 2 ? ` et ${players.length - 2} de plus` : ""}</b>
      <span className="mt-0.5 block truncate text-[11px] text-muted">Présence à confirmer</span></span>
  </span>;
}

export function Logo({ url, className = "h-4 w-4" }) {
  const [failed, setFailed] = useState(false);
  const check = (image) => { if (image?.complete && !image.naturalWidth) setFailed(true); };
  return url && !failed ? <img ref={check} src={url} alt="" loading="lazy" className={`shrink-0 object-contain ${className}`} onError={() => setFailed(true)} /> : null;
}

export function Heading({ id, icon: Icon, color, title, text, suffix = "", children }) {
  return <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div className="flex min-w-0 items-start gap-2.5"><Icon className={`mt-1 h-5 w-5 shrink-0 ${color}`} aria-hidden="true" /><div><h2 id={id} className="text-xl font-black sm:text-2xl">{title}{suffix && <span className="text-muted">, {suffix}</span>}</h2>{text && <p className="mt-0.5 max-w-2xl text-xs leading-5 text-muted sm:text-sm">{text}</p>}</div></div>
    {children}
  </div>;
}

// Boutons d'un même choix : un seul est actif.
export function Choices({ label, options, value, onChange, className = "" }) {
  return <div role="group" aria-label={label} className={className}>{options.map((option) => <button key={option.key} type="button" aria-pressed={value === option.key} onClick={() => onChange(option.key)} className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm font-bold transition ${focus} ${value === option.key ? "border-accent bg-accent text-white" : "border-line/15 bg-surface text-content hover:border-accent/50"}`}><span>{option.label}</span>{option.count != null && <span className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${value === option.key ? "bg-black/20 text-white" : "bg-bg/70 text-muted"}`}>{option.count}</span>}</button>)}</div>;
}

export function Cell({ value, label }) {
  return <span><b className="block text-base font-black tabular-nums text-content">{value.toLocaleString("fr-BE")}</b>{label}</span>;
}
