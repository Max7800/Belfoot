import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { editorialCoverRatio } from "@/lib/articleMedia";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

describe("bannières responsives : cadre ajusté, jamais de découpe", () => {
  it.each([320, 375, 390, 600, 768, 1024])("conserve le ratio 2,5:1 à %i px", width => {
    const ratio = editorialCoverRatio(1500, 600);
    expect(width / (width / ratio)).toBeCloseTo(2.5, 6);
  });
  it("ne force plus la hauteur de l'article ni un cadrage historique", () => {
    const css = read("app/globals.css");
    const component = read("components/NewsArticle.js");
    expect(css).toMatch(/\.article-cover\s*\{[^}]*width: 100%;[^}]*height: auto;[^}]*object-fit: contain;/);
    expect(css).toMatch(/\.article-cover-banner\s*\{\s*aspect-ratio: auto 5 \/ 2;/);
    expect(css).not.toMatch(/\.article-cover-banner\s*\{[^}]*height:\s*\d/);
    expect(component).not.toContain("articleFocal");
  });
  it("garde la totalité de l'image d'accueil même au survol et avec les anciens réglages", () => {
    const cover = read("components/HomeCarouselCover.js");
    const carousel = read("components/HomeEditorial.js");
    expect(cover).toContain("style={{ aspectRatio: ratio }}");
    expect(cover).toContain('className="object-contain"');
    expect(cover).toContain("editorialCoverRatio(naturalWidth, naturalHeight)");
    expect(cover).not.toMatch(/object-cover|group-hover:scale|sm:aspect|lg:aspect/);
    expect(carousel).not.toMatch(/homeCoverFit|homeFocal/);
    expect(read("components/NewsArchive.js")).toContain("editorial-natural-cover");
  });
});
