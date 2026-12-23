import "server-only";
import sanitizeHtml from "sanitize-html";
import { ARTICLE_MEDIA_ATTRIBUTES, articleMediaAttributes, readArticleMediaAttributes } from "./articleMedia";
import { siteOrigin } from "./siteUrl";

// Adresse d'un lien d'article : sans marqueur de suivi (« utm_source=chatgpt.com » s'ajoute
// aux liens copiés depuis un assistant), et relative quand elle mène à Belfoot.
export function cleanLink(value, origin = siteOrigin()) {
  if (!/^https?:\/\//i.test(value || "")) return { href: value, internal: /^\/(?!\/)/.test(value || "") };
  try {
    const url = new URL(value);
    const internal = url.origin === origin;
    const marked = [...url.searchParams.keys()].filter((key) => /^utm_/i.test(key));
    marked.forEach((key) => url.searchParams.delete(key));
    if (internal) return { href: url.pathname + url.search + url.hash, internal };
    return { href: marked.length ? url.href : value, internal };
  } catch { return { href: value, internal: false }; }
}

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
      a: (_tagName, attribs) => {
        const { href, internal } = cleanLink(attribs.href);
        const { target, rel, ...rest } = attribs;
        // Un lien vers Belfoot s'ouvre dans la même page et compte pour le référencement.
        return { tagName: "a", attribs: { ...rest, ...(href && { href }), ...(!internal && target && { target }), ...(!internal && (target === "_blank" ? { rel: "noopener noreferrer" } : rel && { rel })) } };
      },
    },
  });
}
