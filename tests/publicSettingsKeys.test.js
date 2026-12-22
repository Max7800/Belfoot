import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FIFA_PROGRAM_KEYS, OFFICIAL_FIXTURE_KEYS, UEFA_DRAW_KEYS } from "@/lib/officialSettingsKeys";
import { allUefaDrawEvents } from "@/lib/internationalDrawWatch";
import { findOfficialFixture } from "@/lib/officialFixtures";
import { selectUefaDrawState } from "@/lib/uefaDrawSelection";

// Une clé oubliée ne provoque aucune erreur : le bloc disparaît de la page. On
// enregistre donc chaque clé réellement demandée par les fonctions d'affichage.
const spy = () => {
  const read = new Set();
  return { read, settings: new Proxy({}, { get: (_, key) => { if (typeof key === "string") read.add(key); return undefined; } }) };
};
const files = (directory) => readdirSync(directory).flatMap((name) => {
  const path = join(directory, name);
  return statSync(path).isDirectory() ? files(path) : path.endsWith(".js") ? [path] : [];
});

describe("réglages publics", () => {
  it("les tirages UEFA demandent toutes les clés qu'ils lisent", () => {
    const { read, settings } = spy();
    for (const event of allUefaDrawEvents(settings)) selectUefaDrawState(event, settings);
    selectUefaDrawState({ id: "euro-2028-qualifying" }, settings);
    expect(read.size).toBeGreaterThan(2);
    expect([...read].filter((key) => !UEFA_DRAW_KEYS.includes(key))).toEqual([]);
  });
  it("une rencontre officielle demande toutes les clés qu'elle lit, FIFA comme UEFA", () => {
    const { read, settings } = spy();
    for (const source of ["fifa-u17-2026", "fifa-calendar-102-292937", "fifa-calendar-17-1", ...allUefaDrawEvents({}).map((event) => `uefa-${event.id}`)]) findOfficialFixture(source, "1", settings);
    expect(read.size).toBeGreaterThan(3);
    expect([...read].filter((key) => !OFFICIAL_FIXTURE_KEYS.includes(key))).toEqual([]);
    expect(FIFA_PROGRAM_KEYS.every((key) => OFFICIAL_FIXTURE_KEYS.includes(key))).toBe(true);
  });
  it("aucune page publique ne télécharge tous les réglages", () => {
    const client = [...files("app"), ...files("components")].filter((path) => !/[/\\](admin|api)[/\\]/.test(path));
    const hooks = files("lib").filter((path) => /^["']use client["']/.test(readFileSync(path, "utf8")));
    const heavy = [...client, ...hooks].filter((path) => /from\(["']site_settings["']\)\s*\.select\(["']data["']\)/.test(readFileSync(path, "utf8")));
    expect(heavy).toEqual([]);
  });
});
