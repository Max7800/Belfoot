import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const sql = await readFile(new URL("../../supabase/migrations/20261205122558_auto_publish_competition_season.sql", import.meta.url), "utf8");
const comp = "00000000-0000-0000-0000-000000000001", old = "00000000-0000-0000-0000-000000000002", current = "00000000-0000-0000-0000-000000000003";
describe("publication automatique des saisons", () => {
  it("publie atomiquement et refuse les autres rôles et les calendriers vides", async () => {
    const db = new PGlite();
    try {
      await db.exec(`create role anon; create role authenticated; create role service_role;
        create table public.competitions(id uuid primary key, locked boolean not null default false, provider text, public_visible boolean);
        create table public.seasons(id uuid primary key, competition_id uuid, label text, import_status text, public_active boolean, activated_at timestamptz);
        create unique index one_active on public.seasons(competition_id) where public_active;
        create table public.matches(competition_id uuid, season_id uuid, home_club_id uuid, away_club_id uuid);
        create table public.site_settings(id integer primary key, data jsonb);`);
      await db.exec(sql);
      const plan = { football_import_plan: { seasons: [{ label: "2027-2028", enabled: true }], competitions: { [comp]: { enabled: true, watch: true, seasons: { "2027-2028": { enabled: true } } } } } };
      await db.query("insert into site_settings values (1,$1)", [JSON.stringify(plan)]);
      await db.query("insert into competitions values ($1,false,'apifootball',false)", [comp]);
      await db.query("insert into seasons values ($1,$3,'2025-2026','active',true,now()), ($2,$3,'2027-2028','ready',false,null)", [old, current, comp]);
      expect((await db.query("select has_function_privilege('anon','public.auto_publish_competition_season(uuid)','EXECUTE') as allowed")).rows[0].allowed).toBe(false);
      expect((await db.query("select has_function_privilege('service_role','public.auto_publish_competition_season(uuid)','EXECUTE') as allowed")).rows[0].allowed).toBe(true);
      await expect(db.query("select auto_publish_competition_season($1)", [current])).rejects.toThrow(/Calendrier/);
      await db.query("insert into matches values ($1,$2,$3,$4)", [comp, current, old, current]);
      await db.query("update site_settings set data = jsonb_set(data, $1::text[], 'false'::jsonb)", [["football_import_plan", "competitions", comp, "auto_publish"]]);
      await expect(db.query("select auto_publish_competition_season($1)", [current])).rejects.toThrow(/non autorisée/);
      expect((await db.query("select public_active from seasons where id=$1", [old])).rows[0].public_active).toBe(true);
      await db.query("update site_settings set data = data #- $1::text[]", [["football_import_plan", "competitions", comp, "auto_publish"]]);
      await db.query("select auto_publish_competition_season($1)", [current]);
      expect((await db.query("select label,public_active,import_status from seasons order by label")).rows).toEqual([{ label: "2025-2026", public_active: false, import_status: "ready" }, { label: "2027-2028", public_active: true, import_status: "active" }]);
      expect((await db.query("select public_visible from competitions")).rows[0].public_visible).toBe(true);
      await expect(db.query("select auto_publish_competition_season($1)", [old])).rejects.toThrow();
    } finally { await db.close(); }
  }, 15000);
});
