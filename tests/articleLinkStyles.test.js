import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

describe("hiérarchie visuelle rédactionnelle", () => {
  const css = read("app/globals.css");
  it("colore en doré les liens du corps et de l’éditeur sans modifier ceux du forum", () => {
    expect(css).toContain(".rich a { color: rgb(var(--accent)); text-decoration: underline; }");
    expect(css).toMatch(/\.rich:is\(\.article-body, \.article-editor\) a \{[^}]*color: rgb\(var\(--editorial-link\)\);[^}]*text-decoration: underline;[^}]*text-decoration-thickness: 1px;/);
    expect(read("components/ArticleBody.js")).toContain('className="rich article-body"');
    expect(read("components/ui/RichText.js")).toContain('editorial ? " article-editor" : ""');
  });
  it("garde les crédits, notes de média et sources gris, y compris au survol", () => {
    expect(css).toMatch(/:is\(\.article-media, figcaption\) a,\s*\.belfoot-article \.article-meta-link \{\s*color: rgb\(var\(--muted\)\)/);
    expect(css).toMatch(/:is\(\.article-media, figcaption\) a:hover,\s*\.belfoot-article \.article-meta-link:hover \{\s*color: rgb\(var\(--muted\)\)/);
    expect(read("components/ArticleMedia.js")).toMatch(/className="article-meta-link[^"]*text-xs">\s*Voir l’original/);
    expect(read("components/NewsArticle.js")).toContain('className="article-meta-link">Source');
  });
  it("distingue la rubrique et la discussion des actions secondaires", () => {
    const article = read("components/NewsArticle.js");
    const discuss = read("components/forum/DiscussButton.js");
    expect(css).toMatch(/\.article-rubric \{[^}]*color: rgb\(var\(--accent\)\);/);
    expect(article).toContain('className="article-rubric font-bold hover:underline"');
    expect(article).toMatch(/className="[^"]*border-line\/20 bg-surface[^"]*text-content[^"]*">\{isCafe \? "Tous les articles du Café Belfoot"/);
    expect(discuss).toMatch(/refType === "article"\s*\? "border-transparent bg-accent text-white hover:brightness-90"\s*:\s*"border-accent\/30 bg-accent\/5 text-accent hover:bg-accent\/10"/);
    expect(read("components/ArticleShare.js")).not.toContain("hover:border-accent");
  });
});
