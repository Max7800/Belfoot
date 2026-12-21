"use client";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import { TableKit } from "@tiptap/extension-table";
import { DOMParser as ProseMirrorDOMParser } from "@tiptap/pm/model";
import { useEffect, useRef, useState } from "react";
import { Bold, Italic, Heading2, Heading3, List, ListOrdered, Link as LinkIcon, Undo, Redo, Quote, ImagePlus, Upload, AlignLeft, AlignCenter, AlignRight, AlignJustify, Table2 } from "lucide-react";
import { uploadImage } from "@/lib/media";
import { articleMediaFromInput } from "@/lib/articleMedia";
import { articleMarkdownTableHtml } from "@/lib/articleTablePaste";
import { ArticleMediaExtension } from "./ArticleMediaExtension";

function Btn({ on, active, label, children }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={active || false}
    onMouseDown={(event) => event.preventDefault()} onClick={on}
    className={`rounded px-2 py-1 ${active ? "bg-accent text-white" : "text-muted hover:text-content"}`}>{children}</button>;
}

// Éditeur riche du moteur : rendu automatique de tout champ `type: "richtext"`.
export default function RichText({ value, onChange, uploadScope = "admin", editorial = false }) {
  const imageInput = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaError, setMediaError] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ link: false, heading: { levels: [2, 3, 4] } }), Link.configure({ openOnClick: false }), Image.configure({ allowBase64: false }), TextAlign.configure({ types: ["heading", "paragraph"] }), ...(editorial ? [ArticleMediaExtension, TableKit.configure({ table: { renderWrapper: true } })] : [])],
    shouldRerenderOnTransaction: true,
    content: value || "",
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: { class: `rich${editorial ? " article-editor" : ""} min-h-[160px] focus:outline-none`, role: "textbox", "aria-multiline": "true", "aria-label": "Corps de l’article" },
      handlePaste(view, event, slice) {
        if (!editorial) return false;
        let nativeTable = false;
        slice.content.descendants((node) => {
          if (node.type.name === "table" || node.type.name === "tableCell" || node.type.name === "tableHeader") nativeTable = true;
          return !nativeTable;
        });
        if (nativeTable) return false;
        const text = event.clipboardData?.getData("text/plain");
        const tableHtml = articleMarkdownTableHtml(text);
        if (tableHtml) {
          const parsed = new DOMParser().parseFromString(tableHtml, "text/html");
          const tableSlice = ProseMirrorDOMParser.fromSchema(view.state.schema).parseSlice(parsed.body, { context: view.state.selection.$from });
          view.dispatch(view.state.tr.replaceSelection(tableSlice).setMeta("paste", true).setMeta("uiEvent", "paste").scrollIntoView());
          return true;
        }
        const media = articleMediaFromInput(text);
        if (!media) return false;
        view.dispatch(view.state.tr.replaceSelectionWith(view.state.schema.nodes.articleMedia.create(media)).scrollIntoView());
        return true;
      },
    },
  });

  // Recharge le contenu quand on passe à une autre entrée.
  useEffect(() => {
    if (editor && (value || "") !== editor.getHTML()) editor.commands.setContent(value || "", { emitUpdate: false });
  }, [value, editor]);

  if (!editor) return null;

  const setLink = () => {
    if (editor.state.selection.empty && !editor.isActive("link")) { alert("Sélectionne d'abord le texte qui doit devenir un lien."); return; }
    const url = prompt("Adresse du lien (https://… ou chemin Belfoot) :", editor.getAttributes("link").href || "");
    if (url === null) return;
    if (url && !/^(https?:\/\/|\/[^/]|mailto:)/i.test(url)) { alert("Utilise une adresse http(s), mailto ou un chemin Belfoot commençant par /."); return; }
    url ? editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run() : editor.chain().focus().extendMarkRange("link").unsetLink().run();
  };
  function insertMedia(url, kind) {
    const media = articleMediaFromInput(url, kind);
    if (!media) { setMediaError("Colle un lien HTTPS YouTube, X, Instagram, une adresse d’image ou le code d’intégration fourni par Getty Images."); return; }
    editor.chain().focus().insertContent({ type: "articleMedia", attrs: media }).run();
    setMediaUrl("");
    setMediaError("");
  }
  const addImage = () => {
    const url = prompt("Adresse HTTPS de l'image :");
    if (!url) return;
    if (!/^https:\/\//i.test(url)) { alert("Utilise une adresse HTTPS."); return; }
    if (editorial) return insertMedia(url, "image");
    const alt = prompt("Description de l'image (texte alternatif) :") || "";
    editor.chain().focus().setImage({ src: url, alt }).run();
  };
  const uploadInlineImage = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImage(file, { scope: uploadScope });
      if (editorial) return insertMedia(url, "image");
      const alt = prompt("Description de l'image (texte alternatif) :") || "";
      editor.chain().focus().setImage({ src: url, alt }).run();
    } catch (error) { alert(`Envoi de l'image impossible : ${error.message}`); }
    finally { setUploading(false); event.target.value = ""; }
  };

  return (
    <div className="rounded border border-line/10 bg-surface2">
      <div className="flex flex-wrap items-center gap-1 border-b border-line/10 p-1">
        <Btn label="Gras" on={() => editor.chain().focus().toggleBold().run()} active={editor.isActive("bold")}><Bold className="h-4 w-4" /></Btn>
        <Btn label="Italique" on={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive("italic")}><Italic className="h-4 w-4" /></Btn>
        <Btn label="Intertitre" on={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive("heading", { level: 2 })}><Heading2 className="h-4 w-4" /></Btn>
        <Btn label="Sous-titre" on={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive("heading", { level: 3 })}><Heading3 className="h-4 w-4" /></Btn>
        <Btn label="Aligner à gauche" on={() => editor.chain().focus().setTextAlign("left").run()} active={editor.isActive({ textAlign: "left" })}><AlignLeft className="h-4 w-4" /></Btn>
        <Btn label="Centrer" on={() => editor.chain().focus().setTextAlign("center").run()} active={editor.isActive({ textAlign: "center" })}><AlignCenter className="h-4 w-4" /></Btn>
        <Btn label="Aligner à droite" on={() => editor.chain().focus().setTextAlign("right").run()} active={editor.isActive({ textAlign: "right" })}><AlignRight className="h-4 w-4" /></Btn>
        <Btn label="Justifier" on={() => editor.chain().focus().setTextAlign("justify").run()} active={editor.isActive({ textAlign: "justify" })}><AlignJustify className="h-4 w-4" /></Btn>
        <Btn label="Liste à puces" on={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive("bulletList")}><List className="h-4 w-4" /></Btn>
        <Btn label="Liste numérotée" on={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive("orderedList")}><ListOrdered className="h-4 w-4" /></Btn>
        <Btn label="Citation" on={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive("blockquote")}><Quote className="h-4 w-4" /></Btn>
        <Btn label="Ajouter ou modifier un lien" on={setLink} active={editor.isActive("link")}><LinkIcon className="h-4 w-4" /></Btn>
        <Btn label="Insérer une image par URL" on={addImage}><ImagePlus className="h-4 w-4" /></Btn>
        <Btn label={uploading ? "Envoi en cours" : "Ajouter une image depuis l’appareil"} on={() => { if (!uploading) imageInput.current?.click(); }}><Upload className="h-4 w-4" /></Btn>
        <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={uploadInlineImage} />
        {editorial && <Btn label="Insérer un tableau" on={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 className="h-4 w-4" /></Btn>}
        <span className="mx-1 h-4 w-px bg-line/20" />
        <Btn label="Annuler" on={() => editor.chain().focus().undo().run()}><Undo className="h-4 w-4" /></Btn>
        <Btn label="Rétablir" on={() => editor.chain().focus().redo().run()}><Redo className="h-4 w-4" /></Btn>
      </div>
      {editorial && editor.isActive("table") && <div role="group" aria-label="Modifier le tableau" className="flex flex-wrap gap-1 border-b border-line/10 px-2 py-1.5">
        <Btn label="Ajouter une ligne en dessous" on={() => editor.chain().focus().addRowAfter().run()}>+ Ligne</Btn>
        <Btn label="Supprimer la ligne" on={() => editor.chain().focus().deleteRow().run()}>− Ligne</Btn>
        <Btn label="Ajouter une colonne à droite" on={() => editor.chain().focus().addColumnAfter().run()}>+ Colonne</Btn>
        <Btn label="Supprimer la colonne" on={() => editor.chain().focus().deleteColumn().run()}>− Colonne</Btn>
        <Btn label="Supprimer le tableau" on={() => editor.chain().focus().deleteTable().run()}>Retirer le tableau</Btn>
      </div>}
      {editorial && <div className="flex flex-wrap items-center gap-2 border-b border-line/10 px-2 py-2">
        <textarea rows={1} aria-label="Lien du média ou code Getty Images" value={mediaUrl} onChange={(event) => setMediaUrl(event.target.value)} placeholder="Lien du média ou code Getty Images" className="min-w-[14rem] flex-1 rounded border border-line/15 bg-bg px-2 py-1.5 text-sm"
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); insertMedia(mediaUrl); } }} />
        <button type="button" onClick={() => insertMedia(mediaUrl)} className="rounded border border-accent/35 px-3 py-1.5 text-sm font-bold">Insérer le média</button>
        {mediaError && <p role="alert" className="w-full text-xs text-red-400">{mediaError}</p>}
      </div>}
      <EditorContent editor={editor} className="px-3 py-2" />
      {editor.getText().includes("�") && <div className="border-t border-line/10 p-2 text-xs text-amber-300">Des caractères illisibles sont présents. Vérifie le texte puis <button type="button" className="underline" onClick={() => { if (confirm("Retirer les caractères de remplacement � ? Vérifie ensuite le texte avant d’enregistrer.")) editor.commands.setContent(editor.getHTML().replaceAll("�", ""), { emitUpdate: true }); }}>retirer les symboles �</button>.</div>}
    </div>
  );
}
