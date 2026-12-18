"use client";

import { Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import ArticleMedia from "@/components/ArticleMedia";
import { articleMediaAttributes, articleMediaFromInput, normalizeArticleMedia, readArticleMediaAttributes } from "@/lib/articleMedia";

const FIELDS = [
  ["url", "Lien du média"], ["caption", "Légende"], ["credit", "Crédit"],
  ["source", "Source ou lien"], ["alt", "Texte alternatif"],
];
const ACTION = "rounded border border-line/15 px-2 py-1 text-xs font-semibold hover:border-accent/35";

function EditableMedia({ node, getPos, editor, updateAttributes, deleteNode }) {
  const media = normalizeArticleMedia(node.attrs);

  function move(direction) {
    const pos = getPos();
    if (!Number.isInteger(pos)) return;
    const end = pos + node.nodeSize;
    const state = editor.state;
    const neighbor = direction < 0 ? state.doc.resolve(pos).nodeBefore : state.doc.resolve(end).nodeAfter;
    if (!neighbor) return;
    const target = direction < 0 ? pos - neighbor.nodeSize : end + neighbor.nodeSize;
    const transaction = state.tr.delete(pos, end);
    editor.view.dispatch(transaction.insert(transaction.mapping.map(target), node));
  }

  return <NodeViewWrapper as="div" contentEditable={false} className="my-4 space-y-3 rounded-xl border border-line/20 bg-bg p-3">
    {media ? <ArticleMedia media={media} /> : <p className="text-sm text-muted">Saisis un lien média valide.</p>}
    <div className="grid gap-2 sm:grid-cols-2">
      {FIELDS.filter(([key]) => key !== "alt" || node.attrs.kind === "image").map(([key, label]) => <label key={key} className="text-xs font-semibold text-muted">
        {label}<input className="mt-1 block w-full rounded border border-line/20 bg-surface px-2 py-1.5 text-sm text-content" value={node.attrs[key] || ""}
          onPaste={(event) => {
            if (key !== "url") return;
            const replacement = articleMediaFromInput(event.clipboardData.getData("text/plain"));
            if (!replacement || replacement.kind !== "getty") return;
            event.preventDefault();
            updateAttributes({ url: replacement.url, kind: replacement.kind, width: replacement.width || "", height: replacement.height || "" });
          }}
          onChange={(event) => {
            const value = event.target.value;
            const updated = key === "url" ? normalizeArticleMedia({ url: value }) : null;
            updateAttributes({ [key]: value, ...(updated ? { kind: updated.kind, width: "", height: "" } : {}) });
          }} />
      </label>)}
      <label className="text-xs font-semibold text-muted">Taille
        <select value={node.attrs.size} onChange={(event) => updateAttributes({ size: event.target.value })} className="mt-1 block w-full rounded border border-line/20 bg-surface px-2 py-1.5 text-sm text-content">
          <option value="small">Petite</option><option value="medium">Moyenne</option><option value="full">Pleine largeur</option>
        </select>
      </label>
      <label className="text-xs font-semibold text-muted">Alignement
        <select value={node.attrs.align} onChange={(event) => updateAttributes({ align: event.target.value })} className="mt-1 block w-full rounded border border-line/20 bg-surface px-2 py-1.5 text-sm text-content">
          <option value="left">Gauche</option><option value="center">Centré</option><option value="right">Droite</option>
        </select>
      </label>
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={ACTION} onClick={() => move(-1)}>Monter le média</button>
      <button type="button" className={ACTION} onClick={() => move(1)}>Descendre le média</button>
      <button type="button" className={ACTION} onClick={deleteNode}>Retirer le média</button>
    </div>
  </NodeViewWrapper>;
}

export const ArticleMediaExtension = Node.create({
  name: "articleMedia",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return Object.fromEntries(Object.entries({ url: "", kind: "", caption: "", credit: "", source: "", alt: "", size: "full", align: "center", width: "", height: "" })
      .map(([name, value]) => [name, { default: value, rendered: false }]));
  },
  parseHTML() {
    return [{ tag: 'figure[data-belfoot-media="1"]', getAttrs: (element) => {
      const attributes = Object.fromEntries(Array.from(element.attributes, ({ name, value }) => [name, value]));
      return readArticleMediaAttributes(attributes) || false;
    } }];
  },
  renderHTML({ node }) { return ["figure", articleMediaAttributes(node.attrs)]; },
  addNodeView() { return ReactNodeViewRenderer(EditableMedia); },
});
