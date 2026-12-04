import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

describe("preuve des titres automatiques", () => {
  it("conserve les finales et accepte une preuve de classement sans inventer de finale", async () => {
    const db = new PGlite();
    try {
      await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
        create table public.competitions (id uuid primary key, public_visible boolean);
        create table public.seasons (id uuid primary key, competition_id uuid, public_active boolean, import_status text);
        create table public.clubs (id uuid primary key);
        grant select on public.competitions, public.seasons to anon, authenticated;`);
      await db.exec(readFileSync("supabase/migrations/20261204130642_competition_auto_honours.sql", "utf8"));
      await db.exec(readFileSync("supabase/migrations/20261204133356_league_honours_evidence.sql", "utf8"));
      await db.exec(`insert into competitions values ('00000000-0000-0000-0000-000000000001', true);
        insert into seasons values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', true, 'active'), ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', true, 'active');
        insert into clubs values ('00000000-0000-0000-0000-000000000004');
        insert into competition_auto_honours (competition_id, season_id, season_label, club_id, winner_name, final_external_id)
        values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','2026-2027','00000000-0000-0000-0000-000000000004','Club','123');
        insert into competition_auto_honours (competition_id, season_id, season_label, club_id, winner_name, evidence_type, evidence)
        values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','2027-2028','00000000-0000-0000-0000-000000000004','Club','league_table','{"fixtures":306}');`);
      expect((await db.query("select evidence_type, final_external_id from competition_auto_honours order by season_label")).rows).toEqual([{ evidence_type: "cup_final", final_external_id: "123" }, { evidence_type: "league_table", final_external_id: null }]);
      await expect(db.exec("update competition_auto_honours set final_external_id = '123' where evidence_type = 'league_table'")).rejects.toThrow();
    } finally { await db.close(); }
  });
});
