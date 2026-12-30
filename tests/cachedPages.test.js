import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, it, vi } from "vitest";
import { loadPlayerIdentity } from "@/lib/pageMetadataLoaders";

const config = createRequire(import.meta.url)("../next.config.js");

it("fiches gardées par le réseau ; accueil, admin, compte et API : réglages propres", async () => {
  const rules = (await config.headers()).filter(({ headers }) => headers.some(({ key }) => key === "Vercel-CDN-Cache-Control"));
  expect(rules.map(({ source }) => source).sort()).toEqual(["/clubs", "/clubs/:id", "/competitions/:slug", "/competitions/:slug/transferts", "/joueurs", "/matchs/:id", "/players/:id"]);
  for (const { headers } of rules) expect(headers[0].value).toMatch(/^max-age=\d+, stale-while-revalidate=\d+$/);
});

it("base muette : trois essais avant de rendre une fiche sans son nom ; fiche absente : un seul", async () => {
  vi.useFakeTimers();
  const db = (answers) => { let calls = 0; return { calls: () => calls, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => answers[Math.min(calls++, answers.length - 1)] }) }) }) }; };
  const silent = { data: null, error: { code: "57014" } };
  const run = async (client) => { const result = loadPlayerIdentity(client, "p"); await vi.runAllTimersAsync(); return result; };
  const back = db([silent, silent, { data: { id: "p", name: "Jules Exemple", club_id: null }, error: null }]);
  expect(await run(back)).toMatchObject({ name: "Jules Exemple" });
  const down = db([silent]); expect(await run(down)).toBeUndefined(); expect(down.calls()).toBe(3);
  const absent = db([{ data: null, error: { code: "22P02" } }]); expect(await run(absent)).toBeNull(); expect(absent.calls()).toBe(1);
  vi.useRealTimers();
});

// Le 22/12/2026, chaque joueur affiché à l'écran faisait calculer sa fiche sans aucun clic,
// jusqu'à 23 dans la même seconde. Une adresse variable n'est jamais préchargée.
it("aucun lien vers une adresse variable ne précharge sa page", () => {
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith(".js") ? [`${dir}/${entry.name}`] : []);
  const isComputed = (path) => {
    const page = `app${path === "/" ? "" : path}/page.js`;
    return !existsSync(page) || /dynamic = "force-dynamic"/.test(readFileSync(page, "utf8"));
  };
  const offenders = [];
  for (const file of [...files("app"), ...files("components")].filter((name) => !name.includes("/admin"))) {
    const source = readFileSync(file, "utf8");
    for (const { index } of source.matchAll(/<Link(?=[\s>])/g)) {
      let end = index; let depth = 0;
      while (depth || source[end] !== ">") { if (source[end] === "{") depth++; if (source[end] === "}") depth--; end++; }
      const tag = source.slice(index, end);
      if (/prefetch=/.test(tag)) continue;
      if (/href=\{/.test(tag)) offenders.push(`${file} : ${tag.slice(0, 90)}`);
      // Adresse fixe, mais page calculée à chaque ouverture : les trois pages légales, liées
      // en bas de tout le site, faisaient 18 % du calcul le 24/12/2026.
      const fixed = tag.match(/href="(\/[^"#?]*)/)?.[1];
      if (fixed && isComputed(fixed)) offenders.push(`${file} : ${fixed}`);
    }
  }
  expect(offenders).toEqual([]);
});
