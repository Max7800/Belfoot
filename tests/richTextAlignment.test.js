import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { sanitizeRichHtml } from "@/lib/sanitizeRichHtml";

describe("article alignment", () => {
  it("preserves supported alignment on paragraphs and headings", () => {
    expect(sanitizeRichHtml('<p style="text-align: right">Texte</p><h2 style="text-align: center">Titre</h2>'))
      .toBe('<p style="text-align:right">Texte</p><h2 style="text-align:center">Titre</h2>');
  });
  it("removes unrelated and unsafe styles", () => {
    expect(sanitizeRichHtml('<p style="color:red;text-align:right;background-image:url(https://example.com)">Texte</p>'))
      .toBe('<p style="text-align:right">Texte</p>');
    expect(sanitizeRichHtml('<p style="text-align:evil">Texte</p>')).toBe('<p>Texte</p>');
  });
});
