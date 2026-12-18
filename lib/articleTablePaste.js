import { Marked } from "marked";

function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

const markdown = new Marked({
  renderer: {
    html: ({ text }) => escapeHtml(text),
    image: ({ text }) => escapeHtml(text),
  },
});

export function articleMarkdownTableHtml(text) {
  if (!text?.includes("|")) return null;
  const blocks = markdown.lexer(text);
  const [first, ...rest] = blocks.filter(({ type }) => type !== "space");
  if (first?.type === "code" && /^(markdown|md)$/i.test(first.lang) && rest.length === 0) {
    return articleMarkdownTableHtml(first.text);
  }
  return blocks.some(({ type }) => type === "table") ? markdown.parser(blocks) : null;
}
