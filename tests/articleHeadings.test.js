import { htmlToDOM } from "html-react-parser";
import { describe, expect, it } from "vitest";
import { addArticleAnchors } from "@/lib/articleHeadings";

describe("sommaire d’un dossier", () => {
  it("ignore les sous-titres et les intertitres vides", () => {
    const nodes = htmlToDOM("<h2>Début</h2><h3>Contexte</h3><h2><br> </h2><h2>Fin</h2>");
    expect(addArticleAnchors(nodes)).toEqual([]);
    expect(nodes.every((node) => !node.attribs.id)).toBe(true);
  });

  it("conserve l’ordre, les styles et des ancres distinctes pour tous les intertitres", () => {
    const nodes = htmlToDOM('<h2 style="text-align:center">L’<em>équipe</em></h2><h2>L’équipe 2</h2><h2>L’équipe</h2><h2>🇧🇪</h2>');
    expect(addArticleAnchors(nodes)).toEqual([
      { id: "section-l-equipe", title: "L’équipe" },
      { id: "section-l-equipe-2", title: "L’équipe 2" },
      { id: "section-l-equipe-3", title: "L’équipe" },
      { id: "section-article", title: "🇧🇪" },
    ]);
    expect(nodes[0].attribs).toMatchObject({ id: "section-l-equipe", style: "text-align:center", tabindex: "-1" });
  });
});
