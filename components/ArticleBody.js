import Link from "next/link";
import { domToReact, htmlToDOM } from "html-react-parser";
import ArticleMedia from "./ArticleMedia";
import { readArticleMediaAttributes } from "@/lib/articleMedia";
import { addArticleAnchors } from "@/lib/articleHeadings";

// Le rendu public et l'aperçu reçoivent le HTML assaini sur le serveur.
export default function ArticleBody({ html, dossier }) {
  if (!html) return null;
  const nodes = htmlToDOM(html);
  const headings = dossier ? addArticleAnchors(nodes) : [];
  const options = { replace: (node) => {
    if (node.name === "table") return <div className="article-table" role="region" tabIndex={0} aria-label="Tableau de l’article">
      <table>{domToReact(node.children, options)}</table>
    </div>;
    // Lien automatique vers une fiche (lib/articlePlayers.js) : ouvert sans recharger le site.
    if (node.name === "a" && node.attribs.class === "player-link") return <Link href={node.attribs.href} prefetch={false} className="player-link">{domToReact(node.children, options)}</Link>;
    if (node.name !== "figure") return undefined;
    const media = readArticleMediaAttributes(node.attribs);
    return media ? <ArticleMedia media={media} /> : undefined;
  } };
  return <>
    {headings.length > 0 && <details className="mb-2 text-sm text-muted">
      <summary className="w-fit cursor-pointer py-1 font-semibold hover:text-content">Sommaire</summary>
      <nav aria-label="Sommaire du dossier" className="mt-1 border-l border-line/25 pl-3">
        <ul className="space-y-1">
          {headings.map(({ id, title }) => <li key={id}><a href={`#${id}`} className="block w-fit py-1 hover:text-content hover:underline">{title}</a></li>)}
        </ul>
      </nav>
    </details>}
    <div className="rich article-body">
      {domToReact(nodes, options)}
    </div>
  </>;
}
