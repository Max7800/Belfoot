import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";
import { fullPlayerName, givenName } from "@/lib/officialNames";
import { providerIdentityPatch } from "@/lib/playerIdentity";
import { readPublicDirectory } from "@/lib/publicDirectory";
import { playerSearch } from "@/modules/football/search";

vi.mock("@/lib/supabaseClient", () => ({ supabase: null }));

// Noms fictifs : aucune donnée personnelle réelle dans le dépôt.
describe("prénoms complets", () => {
  it("affichage : prénom connu, sinon l'initiale ; un nom déjà complet n'est jamais touché", () => {
    expect(fullPlayerName({ name: "K. Van Exemple", first_name: "Karim" })).toBe("Karim Van Exemple");
    expect(fullPlayerName({ name: "K. Exemple", first_name: null })).toBe("K. Exemple");
    expect(fullPlayerName({ name: "Kevin Exemple", first_name: "Karim" })).toBe("Kevin Exemple");
    // Fiche renommée à la main depuis : l'ancien prénom ne s'applique plus.
    expect(fullPlayerName({ name: "B. Exemple", first_name: "Karim" })).toBe("B. Exemple");
  });
  it("état civil : le prénom qui correspond à l'initiale connue, jamais le premier venu", () => {
    expect(givenName("Karim Marc S.", "K. Exemple")).toBe("Karim");
    expect(givenName("Anselme Élio", "E. Exemple")).toBe("Élio");
    expect(givenName("Karim S.", "S. Exemple")).toBeNull();
    expect(givenName("Karim", "Karim Exemple")).toBeNull();
    expect(givenName(null, "K. Exemple")).toBeNull();
  });
  it("synchronisation : complète un prénom absent, ne remplace jamais celui des feuilles", () => {
    const incoming = { name: "K. Exemple", first_names: "Karim Marc" };
    expect(providerIdentityPatch(null, incoming).first_name).toBe("Karim");
    expect(providerIdentityPatch({ first_name: null }, incoming).first_name).toBe("Karim");
    expect(providerIdentityPatch({ first_name: "Kaïs" }, incoming)).not.toHaveProperty("first_name");
    expect(providerIdentityPatch({}, incoming)).not.toHaveProperty("first_name");
  });
  it("annuaire : prénom affiché, classement par nom de famille", async () => {
    const club = { id: "c", name: "Club", team_type: "first_team" };
    const rows = [{ id: "1", name: "A. Zoulou", first_name: "Alan", club }, { id: "2", name: "Z. Alpha", first_name: null, club }];
    const query = { select: () => query, or: () => query, is: () => query, eq: () => query, abortSignal: () => query, order: () => query, limit: () => query, gt: () => query, range: () => query, then: (done) => done({ data: rows.splice(0), error: null }) };
    expect((await readPublicDirectory({ from: () => query })).players.map(({ name }) => name)).toEqual(["Z. Alpha", "Alan Zoulou"]);
  });
  it("recherche : chaque mot dans le nom ou le prénom, sans syntaxe de filtre injectée", () => {
    const filters = [];
    const query = { select: () => query, is: () => query, or: (value) => { filters.push(value); return query; }, order: () => query, limit: () => query };
    playerSearch({ from: () => query }, "Karim, Exemple)");
    expect(filters).toEqual(["name.ilike.%Karim%,first_name.ilike.%Karim%", "name.ilike.%Exemple%,first_name.ilike.%Exemple%"]);
  });
});

it("base : prénom lu sur les feuilles de match, rien au moindre doute", async () => {
  const uuid = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table players(id uuid primary key,name text,active boolean default true,tracked boolean default true,nationality text);
      create table match_player_stats(player_id uuid,player_name text);`);
    const cases = [["K. Exemple", ["Karim Exemple", "K. Exemple"], "Karim"], ["É. Rôdes", ["Élio Rodes"], "Élio"], ["M. Exemple-Fictif", ["Mathias Exemple"], "Mathias"], ["J. Fictif", ["Josué Autre Fictif"], "Josué"],
      ["B. Exemple", ["Karim Exemple"], null], ["K. Double", ["Karim Double", "Kevin Double"], null], ["K. Inconnu", ["Karim Autre"], null], ["Karim Complet", ["Kevin Complet"], null]];
    for (const [index, [name, sheets]] of cases.entries()) {
      await db.query("insert into players(id,name) values($1,$2)", [uuid(index), name]);
      for (const sheet of sheets) await db.query("insert into match_player_stats values($1,$2)", [uuid(index), sheet]);
    }
    await db.query("insert into players(id,name,tracked,nationality) values($1,'K. Étranger',false,'France')", [uuid(99)]);
    await db.query("insert into match_player_stats values($1,'Karim Étranger')", [uuid(99)]);
    await db.exec("begin;" + await readFile(new URL("../../supabase/migrations/20261223040000_player_first_names.sql", import.meta.url), "utf8") + "commit;");
    const { rows } = await db.query("select first_name from players order by id");
    expect(rows.map((row) => row.first_name)).toEqual([...cases.map(([, , first]) => first), null]);
    // Une seconde fois : plus rien à écrire, un prénom connu n'est jamais relu.
    expect((await db.query("select fill_player_first_names() n")).rows[0].n).toBe(0);
    expect((await db.query("select has_function_privilege('anon','fill_player_first_names()','execute') ok")).rows[0].ok).toBe(false);
  } finally { await db.close(); }
});
