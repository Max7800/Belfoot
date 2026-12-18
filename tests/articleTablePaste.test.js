import { describe, expect, it, vi } from "vitest";
import { articleMarkdownTableHtml } from "@/lib/articleTablePaste";

vi.mock("server-only", () => ({}));
const { sanitizeRichHtml } = await import("@/lib/sanitizeRichHtml");

describe("tableaux rédactionnels", () => {
  it("convertit le tableau Markdown et garde les en-têtes, les cellules vides et le texte voisin", () => {
    const markdown = "Avant le tableau\n\n| Joueur | Minutes | Club |\n| --- | ---: | --- |\n| **Noah** | 90 | PSV |\n| A \\| B | | |\n\nAprès le tableau";
    const html = articleMarkdownTableHtml(markdown);
    expect(html).toContain("<p>Avant le tableau</p>");
    expect(html).toContain("<th>Joueur</th>");
    expect(html).toContain('<th align="right">Minutes</th>');
    expect(html).toContain("<td><strong>Noah</strong></td>");
    expect(html).toContain("<td>A | B</td>");
    expect(html).toContain('<td align="right"></td>');
    expect(html).toContain("<p>Après le tableau</p>");
    expect(articleMarkdownTableHtml(`\`\`\`markdown\n${markdown}\n\`\`\``)).toBe(html);
    expect(articleMarkdownTableHtml("Gand | Belgique")).toBeNull();
  });

  it("préserve le tableau et son alignement dans l’aperçu et le rendu public", () => {
    const html = '<div class="tableWrapper"><table style="width: 300px"><tbody><tr><th scope="col" onclick="alert(1)">Minutes</th></tr><tr><td style="text-align:right;color:red" colspan="2"><p><strong>90</strong></p><script>alert(1)</script></td></tr></tbody></table></div>';
    expect(sanitizeRichHtml(html)).toBe('<table><tbody><tr><th scope="col">Minutes</th></tr><tr><td style="text-align:right" colspan="2"><p><strong>90</strong></p></td></tr></tbody></table>');
  });

  it("convertit le HTML collé dans le Markdown en texte sans charger d’image", () => {
    const html = articleMarkdownTableHtml("| Club | Source |\n| --- | --- |\n| PSV | <img src=x onerror=alert(1)> ![Écusson](https://example.test/psv.png) |");
    expect(html).toContain("&lt;img");
    expect(html).toContain("Écusson");
    expect(html).not.toMatch(/<img|https:\/\/example\.test/);
  });
});
