import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

describe("stockage des palmarès automatiques", () => {
  it("expose les compétitions publiques en lecture seule et empêche les doublons", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        create role anon; create role authenticated; create role service_role bypassrls;
        create table public.competitions (id uuid primary key, public_visible boolean);
        create table public.seasons (id uuid primary key, competition_id uuid, public_active boolean, import_status text);
        create table public.clubs (id uuid primary key);
        grant select on public.competitions, public.seasons to anon, authenticated;
      `);
      await db.exec(readFileSync("supabase/migrations/20261204130642_competition_auto_honours.sql", "utf8"));
      await db.exec(`
        insert into competitions values ('00000000-0000-0000-0000-000000000001', true), ('00000000-0000-0000-0000-000000000002', false);
        insert into seasons values ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', true, 'active'), ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', false, 'draft'), ('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000002', true, 'active');
        insert into clubs values ('00000000-0000-0000-0000-000000000004');
        insert into competition_auto_honours (competition_id, season_id, season_label, club_id, winner_name, final_external_id)
        values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', '2026-2027', '00000000-0000-0000-0000-000000000004', 'A', '1'),
               ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000006', '2026-2027', '00000000-0000-0000-0000-000000000004', 'B', '2'),
               ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', '2027-2028', '00000000-0000-0000-0000-000000000004', 'C', '3');
      `);
      await expect(db.exec(`insert into competition_auto_honours (competition_id, season_id, season_label, club_id, winner_name, final_external_id) values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', '2026-2027', '00000000-0000-0000-0000-000000000004', 'C', '3')`)).rejects.toThrow();
      await db.exec("set role anon");
      expect((await db.query("select winner_name from competition_auto_honours")).rows).toEqual([{ winner_name: "A" }]);
      await expect(db.exec("delete from competition_auto_honours")).rejects.toThrow();
    } finally { await db.close(); }
  });
});
