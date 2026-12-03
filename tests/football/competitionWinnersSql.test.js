import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

describe("migration du palmarès des compétitions", () => {
  it("ajoute une liste vide et conserve les données lorsqu'elle est rejouée", async () => {
    const db = new PGlite();
    try {
      await db.exec("create role anon; create role authenticated; create role service_role; create table competitions (id uuid primary key, name text); insert into competitions values ('00000000-0000-0000-0000-000000000001', 'Test');");
      const sql = await readFile("modules/football/migrations/0047_competition_winners.sql", "utf8");
      await db.exec(sql);
      expect((await db.query("select winners_history from competitions")).rows[0].winners_history).toEqual([]);
      await db.query("update competitions set winners_history = $1::jsonb", [JSON.stringify([{ season: "2025-2026", winner: "Club" }])]);
      await db.exec(sql);
      expect((await db.query("select winners_history from competitions")).rows[0].winners_history).toEqual([{ season: "2025-2026", winner: "Club" }]);
    } finally { await db.close(); }
  }, 30000);
  it("ajoute seulement les saisons absentes et conserve les corrections et années ambiguës", async () => {
    const db = new PGlite();
    try {
      await db.exec("create role anon; create role authenticated; create role service_role; create table competitions (id uuid primary key); insert into competitions values ('00000000-0000-0000-0000-000000000001');");
      await db.exec(await readFile("modules/football/migrations/0047_competition_winners.sql", "utf8"));
      const manual = [{ season: "2024-2025", winner: "Correction manuelle" }, { season: "2023", winner: "Année seule" }];
      await db.query("update competitions set winners_history = $1::jsonb, winners_history_exclusions = '[\"2021-2022\"]'::jsonb", [JSON.stringify(manual)]);
      const candidates = [{ season: "2024-2025", winner: "Ne pas remplacer" }, { season: "2022-2023", winner: "À ne pas dupliquer" }, { season: "2025-2026", winner: "Nouveau" }, { season: "2021-2022", winner: "Supprimé manuellement" }];
      const call = () => db.query("select public.append_competition_winners('00000000-0000-0000-0000-000000000001', $1::jsonb) as added", [JSON.stringify(candidates)]);
      expect((await call()).rows[0].added).toBe(1);
      expect((await call()).rows[0].added).toBe(0);
      expect((await db.query("select winners_history from competitions")).rows[0].winners_history).toEqual([...manual, candidates[2]]);
      const staleSave = await db.query("update competitions set winners_history = '[]'::jsonb where winners_history = $1::jsonb returning id", [JSON.stringify(manual)]);
      expect(staleSave.rows).toHaveLength(0);
      expect((await db.query("select has_function_privilege('authenticated', 'public.append_competition_winners(uuid,jsonb)', 'execute') as allowed")).rows[0].allowed).toBe(false);
    } finally { await db.close(); }
  }, 30000);
});
