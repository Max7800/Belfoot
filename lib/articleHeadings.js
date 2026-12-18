import { slugify } from "./slugify";

function nodeText(node) {
  if (node.type === "text") return node.data;
  if (node.name === "br") return " ";
  return node.children?.map(nodeText).join("") || "";
}

export function addArticleAnchors(nodes) {
  const headings = [];
  function collect(children) {
    for (const node of children) {
      if (node.name === "h2") {
        const title = nodeText(node).replace(/\s+/g, " ").trim();
        if (title) headings.push({ node, title });
      } else if (node.children) {
        collect(node.children);
      }
    }
  }
  collect(nodes);
  if (headings.length < 3) return [];

  const used = new Set();
  return headings.map(({ node, title }) => {
    const base = `section-${slugify(title).slice(0, 80) || "article"}`;
    let id = base;
    for (let suffix = 2; used.has(id); suffix++) id = `${base}-${suffix}`;
    used.add(id);
    node.attribs.id = id;
    node.attribs.tabindex = "-1";
    return { id, title };
  });
}
