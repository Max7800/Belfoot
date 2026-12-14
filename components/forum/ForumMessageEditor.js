"use client";

import { useId, useRef, useState } from "react";
import { Bold, Heading2, Italic, Link2, List, ListOrdered, Quote } from "lucide-react";
import ForumPostBody from "./ForumPostBody";

const tools = [
  { title: "Intertitre", Icon: Heading2, prefix: "## ", sample: "Intertitre", block: true },
  { title: "Gras", Icon: Bold, prefix: "**", suffix: "**", sample: "texte en gras" },
  { title: "Italique", Icon: Italic, prefix: "*", suffix: "*", sample: "texte en italique" },
  { title: "Liste à puces", Icon: List, prefix: "- ", sample: "Élément", block: true },
  { title: "Liste numérotée", Icon: ListOrdered, prefix: "1. ", sample: "Élément", block: true },
  { title: "Citation", Icon: Quote, prefix: "> ", sample: "Citation", block: true },
  { title: "Lien", Icon: Link2, prefix: "[", suffix: "](https://)", sample: "Texte du lien" },
];

export default function ForumMessageEditor({ id, label = "Message", value, onChange, limit = 10000, placeholder, disabled, large = false }) {
  const instanceId = useId();
  const fieldId = id || instanceId;
  const inputRef = useRef(null);
  const [preview, setPreview] = useState(false);

  function insert({ prefix, suffix = "", sample, block }) {
    const input = inputRef.current;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const selected = value.slice(start, end) || sample;
    const lead = block && before && !before.endsWith("\n") ? "\n" : "";
    const tail = block && after && !after.startsWith("\n") ? "\n" : "";
    const formatted = block ? selected.split("\n").map(line => prefix + line).join("\n") : prefix + selected + suffix;
    const next = before + lead + formatted + tail + after;
    if (next.length > limit) return;
    onChange(next);
    requestAnimationFrame(() => {
      input.focus();
      const selectionStart = start + lead.length + prefix.length;
      const selectionEnd = block ? start + lead.length + formatted.length : selectionStart + selected.length;
      input.setSelectionRange(selectionStart, selectionEnd);
    });
  }

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={fieldId} className="text-sm font-bold">{label}</label>
        <div role="group" aria-label="Mode d’affichage" className="flex items-center gap-1 text-xs">
          <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)} className="rounded-md px-2.5 py-1.5 text-muted aria-pressed:bg-surface2 aria-pressed:font-bold aria-pressed:text-content">Écrire</button>
          <button type="button" aria-pressed={preview} onClick={() => setPreview(true)} className="rounded-md px-2.5 py-1.5 text-muted aria-pressed:bg-surface2 aria-pressed:font-bold aria-pressed:text-content">Aperçu</button>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-line/20 bg-surface2">
        {!preview && <div role="group" aria-label="Mise en forme" className="flex flex-wrap gap-1 border-b border-line/15 p-1.5">
          {tools.map(({ title, Icon, ...format }) => (
            <button key={title} type="button" title={title} aria-label={title} disabled={disabled}
              onMouseDown={(event) => event.preventDefault()} onClick={() => insert(format)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-surface hover:text-content disabled:opacity-50">
              <Icon size={16} aria-hidden />
            </button>
          ))}
        </div>}
        {preview ? (
          <div className={large ? "min-h-72 p-4 sm:min-h-96 sm:p-5" : "min-h-36 p-4"} aria-label="Aperçu du message">
            {value.trim() ? <ForumPostBody body={value} /> : <p className="text-sm text-muted">Ton message s’affichera ici.</p>}
          </div>
        ) : (
          <textarea ref={inputRef} id={fieldId} value={value} maxLength={limit} disabled={disabled} onChange={(event) => onChange(event.target.value)}
            aria-describedby={fieldId + "-count"} placeholder={placeholder} rows={large ? 14 : 6}
            className="block w-full resize-y bg-transparent px-3 py-3 text-base leading-7 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/65 sm:px-4" />
        )}
      </div>
      <span id={fieldId + "-count"} className="mt-1 block text-right text-xs text-muted">{value.length.toLocaleString("fr-BE")} / {limit.toLocaleString("fr-BE")} caractères</span>
    </div>
  );
}
