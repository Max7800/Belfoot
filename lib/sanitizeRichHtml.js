import "server-only";
import sanitizeHtml from "sanitize-html";
import { ARTICLE_MEDIA_ATTRIBUTES, articleMediaAttributes, readArticleMediaAttributes } from "./articleMedia";

// Allowlist volontairement alignée sur les fonctionnalités de l'éditeur Tiptap.
// Cette fonction reste serveur-only afin qu'un client ne puisse pas contourner
// le contrôle en modifiant le JavaScript dans son navigateur.
export function sanitizeRichHtml(value) {
  if (typeof value !== "string") return "";
  return sanitizeHtml(value, {
    allowedTags: [
      "p", "br", "hr", "h2", "h3", "h4", "strong", "b", "em", "i", "s",
      "ul", "ol", "li", "blockquote", "code", "pre", "a", "img", "figure", "figcaption",
      "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title"],
      figure: ARTICLE_MEDIA_ATTRIBUTES,
      p: ["style"], h2: ["style"], h3: ["style"], h4: ["style"],
      th: ["style", "colspan", "rowspan", "scope"], td: ["style", "colspan", "rowspan"],
    },
    allowedStyles: { "*": { "text-align": [/^(left|center|right|justify)$/] } },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    transformTags: {
      figure: (_name, attrs) => ({ tagName: "figure", attribs: articleMediaAttributes(readArticleMediaAttributes(attrs)) }),
      a: (_tagName, attribs) => ({
        tagName: "a",
        attribs: {
          ...attribs,
          ...(attribs.target === "_blank" ? { rel: "noopener noreferrer" } : {}),
        },
      }),
    },
  });
}
