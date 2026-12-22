import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { movedNewsSlug } from "@/lib/movedNewsSlugs";
import { slugify } from "@/lib/slugify";

const cafe = "le-cafe-belfoot-1-courage-phil-onze-buts-et-un-petit-tour-a-beveren";
const oldCafe = "Le Café Belfoot #1 : les hommages à Philippe Clement, la folie à Groningen et la fête à Beveren.";

describe("anciennes adresses d'articles", () => {
  it("mène à la nouvelle adresse, propre et sans chaîne de redirections", () => {
    for (const old of ["test", oldCafe]) {
      const moved = movedNewsSlug(old);
      expect(moved).toBe(slugify(moved));
      expect(movedNewsSlug(moved)).toBeNull();
    }
    expect(movedNewsSlug(oldCafe)).toBe(cafe);
  });
  it("retrouve le Café #1 quand le lien s'arrête au dièse ou décompose les accents", () => {
    expect(movedNewsSlug("Le Café Belfoot ")).toBe(cafe);
    expect(movedNewsSlug("Le Café Belfoot")).toBe(cafe);
    expect(movedNewsSlug(oldCafe.normalize("NFD"))).toBe(cafe);
  });
  it("ne touche à aucune autre adresse", () => {
    for (const other of ["", null, undefined, " ", "tests", "le-cafe-belfoot-2-des-tifos-un-ou-dix-bieres-et-beaucoup-de-c-ur", "constructor"]) expect(movedNewsSlug(other)).toBeNull();
  });
  it("n'intervient que si l'article n'existe pas à l'adresse demandée", () => {
    const page = fs.readFileSync("app/[collection]/[slug]/page.js", "utf8");
    expect(page).toMatch(/if \(!e && c\.key === "news"\) \{\s+const moved = movedNewsSlug/);
  });
});
