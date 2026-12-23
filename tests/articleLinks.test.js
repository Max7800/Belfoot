import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cleanLink, sanitizeRichHtml } from "@/lib/sanitizeRichHtml";
import { siteOrigin } from "@/lib/siteUrl";

describe("liens des articles", () => {
  it("retire les marqueurs de suivi, garde le reste de l'adresse", () => {
    expect(cleanLink("https://exemple.dk/a/?id=3&utm_source=chatgpt.com#b").href).toBe("https://exemple.dk/a/?id=3#b");
    expect(cleanLink("https://exemple.dk/a?q=un%20deux&x=[1]").href).toBe("https://exemple.dk/a?q=un%20deux&x=[1]");
    expect(cleanLink("pas une adresse").href).toBe("pas une adresse");
  });
  it("lien vers Belfoot : relatif, même page, sans nofollow", () => {
    expect(sanitizeRichHtml(`<a target="_blank" rel="noopener noreferrer nofollow" href="${siteOrigin()}/players/1">Fiche</a>`)).toBe('<a href="/players/1">Fiche</a>');
    expect(sanitizeRichHtml('<a target="_blank" rel="nofollow" href="https://exemple.dk/?utm_source=x">Source</a>')).toBe('<a href="https://exemple.dk/" target="_blank" rel="noopener noreferrer">Source</a>');
    expect(sanitizeRichHtml('<a href="javascript:alert(1)">x</a>')).toBe("<a>x</a>");
  });
});
