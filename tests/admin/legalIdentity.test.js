import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { missingLegal, normalizeLegal } from "@/lib/legalIdentity";
import { readLegalIdentity } from "@/lib/readLegalIdentity";
import { adminPanelIndex } from "@/config/admin";

const full = { publisher: "Société Exemple", status: "Société", address: "Rue Exemple 1, 1000 Bruxelles", email: "contact@example.test", court: "Bruxelles", minAge: 16 };
it("éditeur complet accepté ; e-mail, âge ou champ manquant signalés", () => {
  expect(missingLegal(full)).toEqual([]);
  expect(missingLegal({ ...full, email: "contact", minAge: 9 }).map(({ key }) => key)).toEqual(["email", "minAge"]);
  expect(missingLegal(null)).toHaveLength(6);
  expect(normalizeLegal({ ...full, publisher: "  Société Exemple " }).publisher).toBe("Société Exemple");
});
it("base muette : pages affichées sans information inventée", async () => {
  const broken = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { throw new Error("panne"); } }) }) }) };
  expect((await readLegalIdentity(broken)).publisher).toBe("");
});
it("plus aucun « à compléter » sur les pages légales, saisie dans l'administration", () => {
  for (const page of ["mentions-legales", "cgu", "confidentialite"]) expect(readFileSync(`app/${page}/page.js`, "utf8")).not.toMatch(/À COMPLÉTER/i);
  expect(adminPanelIndex.legal).toMatchObject({ label: "Mentions légales" });
});
