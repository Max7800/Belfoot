import { Marked } from "marked";
import sanitizeHtml from "sanitize-html";

const markdown = new Marked({
  breaks: true,
  renderer: {
    html({ text }) {
      return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
    image({ text }) {
      return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
  },
});

export function formatForumPost(body) {
  return sanitizeHtml(markdown.parse(body || ""), {
    allowedTags: ["p", "br", "strong", "em", "del", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "a", "pre", "code", "hr"],
    allowedAttributes: { a: ["href"], ol: ["start"] },
    allowedSchemes: ["http", "https"],
    allowProtocolRelative: false,
    transformTags: {
      h1: "h2",
      h5: "h4",
      h6: "h4",
    },
  });
}
