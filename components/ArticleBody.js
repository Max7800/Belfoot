import parse from "html-react-parser";
import ArticleMedia from "./ArticleMedia";
import { readArticleMediaAttributes } from "@/lib/articleMedia";

// Le rendu public et l'aperçu reçoivent le HTML assaini sur le serveur.
export default function ArticleBody({ html }) {
  if (!html) return null;
  return <div className="rich article-body">
    {parse(html, { replace: (node) => {
      if (node.name !== "figure") return undefined;
      const media = readArticleMediaAttributes(node.attribs);
      return media ? <ArticleMedia media={media} /> : undefined;
    } })}
  </div>;
}
