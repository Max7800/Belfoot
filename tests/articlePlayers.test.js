import { describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (read) => read }));
import { buildPlayerIndex, linkArticlePlayers, loadArticlePlayerIndex } from "@/lib/articlePlayers";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const index = buildPlayerIndex([
  { id: id(1), name: "N. Raskin", tracked: true }, { id: id(2), name: "Mika Godts", tracked: true }, { id: id(3), name: "I. Van der Brempt", tracked: true },
  { id: id(4), name: "R. Garcia", tracked: true }, { id: id(5), name: "R. García", tracked: false },
  { id: id(6), name: "Lenn De Smet", tracked: true }, { id: id(7), name: "Liam De Smet", tracked: true },
  { id: id(8), name: "S. McTominay", tracked: false }, { id: id(9), name: "J. Doku", tracked: true }, { id: id(10), name: "M. Fernandez-Pardo", tracked: true },
]);
const link = (n, label) => `<a href="/players/${id(n)}" class="player-link">${label}</a>`;
const run = (html) => linkArticlePlayers(html, index);

describe("liens automatiques vers les joueurs", () => {
  it("prénom et nom, accents, particules et traits d'union", () => {
    expect(run("<p>Avec Nicolas Raskin, Jérémy Doku et Matias Fernandez-Pardo.</p>")).toBe(`<p>Avec ${link(1, "Nicolas Raskin")}, ${link(9, "Jérémy Doku")} et ${link(10, "Matias Fernandez-Pardo")}.</p>`);
    expect(run("<p>Ignace Van der Brempt marque.</p>")).toBe(`<p>${link(3, "Ignace Van der Brempt")} marque.</p>`);
    expect(run("<p><strong>Mika Godts</strong> d'abord</p>")).toBe(`<p><strong>${link(2, "Mika Godts")}</strong> d'abord</p>`);
  });
  it("aucun lien au moindre doute", () => {
    for (const text of ["Rayan Garcia", "Raskin", "Marc Godts", "Luc De Smet", "Scott McTominay", "N. Raskin", "le Raskin FC", "Constructor Prototype"]) expect(run(`<p>${text}</p>`), text).toBe(`<p>${text}</p>`);
    expect(run("<p>Lenn De Smet</p>")).toBe(`<p>${link(6, "Lenn De Smet")}</p>`);
  });
  it("une seule fois par joueur, y compris s'il est déjà lié à la main", () => {
    expect(run("<p>Nicolas Raskin.</p><p>Nicolas Raskin.</p>")).toBe(`<p>${link(1, "Nicolas Raskin")}.</p><p>Nicolas Raskin.</p>`);
    const manual = `<p>Nicolas Raskin et <a href="/players/${id(1)}">sa fiche</a></p>`;
    expect(run(manual)).toBe(manual);
  });
  it("jamais dans un titre, un lien, une légende ou un attribut", () => {
    const html = '<h2>Nicolas Raskin</h2><p><a href="https://x.be">Nicolas <em>Raskin</em></a><img alt="Nicolas Raskin"></p><figcaption>Nicolas Raskin</figcaption>';
    expect(run(html)).toBe(html);
    expect(run(`${html}<p>Nicolas Raskin</p>`)).toBe(`${html}<p>${link(1, "Nicolas Raskin")}</p>`);
  });
  it("un prénom suivi d'un autre nom n'empêche pas le nom suivant", () => {
    expect(run("<p>Samedi Nicolas Raskin</p>")).toBe(`<p>Samedi ${link(1, "Nicolas Raskin")}</p>`);
  });
  it("sans index, l'article reste intact", async () => {
    expect(linkArticlePlayers("<p>Nicolas Raskin</p>", null)).toBe("<p>Nicolas Raskin</p>");
    expect(await loadArticlePlayerIndex()).toBeNull();
  });
});
