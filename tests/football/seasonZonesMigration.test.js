import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { zonesForPhase } from "@/lib/standingsZones";

describe("migration des zones par phase — impact avant mise en production", () => {
  it("conserve les zones anciennes, mais ne les reporte pas sur 2026-2027", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        create table competitions (id integer primary key, zones jsonb not null);
        create table seasons (id integer primary key, competition_id integer, label text);
        insert into competitions values (1, '[{"label":"Europe","from":1,"to":2}]');
        insert into seasons values (1,1,'2025-2026'),(2,1,'2026-2027');
      `);
      const competition = (await db.query("select zones from competitions where id=1")).rows[0];
      expect(zonesForPhase(competition, {}, "Regular Season", "Regular Season")).toHaveLength(1);
      const sql = await readFile(new URL("../../modules/football/migrations/0015_season_phase_zones.sql", import.meta.url), "utf8");
      await db.exec(sql);
      const { rows } = await db.query("select id,zones_by_phase from seasons order by id");
      expect(zonesForPhase(competition, rows[0], "Regular Season", "Regular Season")).toHaveLength(1);
      expect(zonesForPhase(competition, rows[1], "Regular Season", "Regular Season")).toHaveLength(0);
      await db.exec(sql);
      expect((await db.query("select id,zones_by_phase from seasons order by id")).rows).toEqual(rows);
    } finally { await db.close(); }
  });
});
