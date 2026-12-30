import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./helpers/fakeSupabase";
import { forgetImportPlan, readImportPlan, readSettingsKeys } from "@/lib/settingsKeys";

const PLAN = { version: 2, seasons: [], competitions: { a: { enabled: true } } };
const counting = (data) => {
  const db = createFakeSupabase({ site_settings: [{ id: 1, data }] });
  const from = db.from.bind(db);
  const calls = { reads: 0 };
  return { calls, db: Object.assign(Object.create(db), { from: (name) => { calls.reads++; return from(name); } }) };
};

describe("lecture de quelques réglages", () => {
  beforeEach(() => { forgetImportPlan(); vi.useRealTimers(); });
  it("ne rend que les clés demandées, une clé absente reste absente", async () => {
    const { db } = counting({ labels: { a: 1 }, football_import_plan: PLAN, off: false });
    expect(await readSettingsKeys(db, ["labels", "off", "inconnue"])).toEqual({ labels: { a: 1 }, off: false });
  });
  it("le plan d'import est lu une fois par minute au plus, et relu ensuite", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] });
    const { db, calls } = counting({ football_import_plan: PLAN });
    await readImportPlan(db); await readImportPlan(db);
    expect(calls.reads).toBe(1);
    vi.setSystemTime(61_000);
    expect(await readImportPlan(db)).toEqual(PLAN);
    expect(calls.reads).toBe(2);
  });
  it("une lecture en échec n'est pas gardée", async () => {
    let fail = true;
    const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => fail ? { error: new Error("panne") } : { data: { football_import_plan: PLAN } } }) }) }) };
    await expect(readImportPlan(db)).rejects.toThrow("panne");
    fail = false;
    expect(await readImportPlan(db)).toEqual(PLAN);
  });
  it("le passage des compétitions demande chaque réglage qu'il lit", () => {
    const route = readFileSync("app/api/cron/competition-refresh/route.js", "utf8");
    const listed = route.match(/REFRESH_SETTINGS_KEYS = \[([\s\S]*?)\]/)[1].match(/football_\w+/g);
    const used = [...route.matchAll(/refreshSettings\.(\w+)/g)].map((match) => match[1]);
    // Transmis en entier à lib/finalMatchQueue.js.
    const queue = [...readFileSync("lib/finalMatchQueue.js", "utf8").matchAll(/settings\?\.(\w+)/g)].map((match) => match[1]);
    expect(used.length).toBeGreaterThan(5);
    expect([...used, ...queue].filter((key) => !listed.includes(key))).toEqual([]);
  });
  it("aucun cron fréquent ni aucune tâche ne télécharge tous les réglages", () => {
    for (const path of ["app/api/cron/live-window/route.js", "app/api/cron/competition-refresh/route.js", "lib/jobPreflight.js", "lib/importPlan.js", "modules/football/belgiansAbroadFollow.js", "modules/football/jobs/campaignRollover.js"]) {
      expect(readFileSync(path, "utf8"), path).not.toMatch(/from\("site_settings"\)\.select\("data"\)/);
    }
  });
});

describe("écriture par la base (patch_site_settings)", () => {
  const sql = readFileSync("supabase/migrations/20261230230000_patch_site_settings.sql", "utf8");
  // Le client imité lit et écrit dans la vraie base locale ; `table` compte les accès complets.
  const start = async (data) => {
    const pg = new PGlite();
    await pg.exec("create role anon; create role authenticated; create role service_role; create table public.site_settings(id int primary key, data jsonb);");
    await pg.query("insert into public.site_settings values (1, $1)", [JSON.stringify(data)]);
    await pg.exec(sql);
    const stored = async () => (await pg.query("select data from public.site_settings")).rows[0].data;
    const calls = { full: 0, rpc: 0 };
    const db = {
      from: () => ({ select: (columns) => ({ eq: () => ({ maybeSingle: async () => {
        const all = await stored();
        if (columns === "data") { calls.full++; return { data: { data: all } }; }
        return { data: Object.fromEntries(columns.split(",").map((column) => [column.split(":")[0], all[column.split(":")[0]] ?? null])) };
      } }) }) }),
      rpc: async (_name, { p_patch, p_rev }) => {
        calls.rpc++;
        const { rows } = await pg.query("select public.patch_site_settings($1::jsonb, $2::bigint) as rev", [JSON.stringify(p_patch), p_rev]);
        return { data: rows[0].rev === null ? null : Number(rows[0].rev), error: null };
      },
    };
    return { pg, db, stored, calls };
  };
  const fresh = async () => { vi.resetModules(); return (await import("@/lib/siteSettings")).updateSiteSettings; };

  it("change la clé, garde les autres, avance la révision, sans rien télécharger", async () => {
    const { db, stored, calls } = await start({ labels: { a: 1 }, football_import_plan: PLAN });
    const update = await fresh();
    await update(db, { labels: { b: 2 } });
    await update(db, { home: "x" });
    expect(await stored()).toEqual({ labels: { b: 2 }, football_import_plan: PLAN, home: "x", _rev: 2 });
    expect(calls).toEqual({ full: 0, rpc: 2 });
  });
  it("révision dépassée : rien n'est écrit, la fonction est rejouée sur les données relues", async () => {
    const { db, stored, calls } = await start({ count: 1, other: true, _rev: 4 });
    const update = await fresh();
    const rpc = db.rpc;
    let raced = false;
    db.rpc = async (name, args) => {
      if (!raced) { raced = true; await rpc(name, { p_patch: { count: 10 }, p_rev: null }); }
      return rpc(name, args);
    };
    const saved = await update(db, (current) => ({ count: current.count + 1 }), { keys: ["count"] });
    expect(saved).toEqual({ count: 11, _rev: 6 });
    expect(await stored()).toEqual({ count: 11, other: true, _rev: 6 });
    expect(calls.full).toBe(0);
  });
  it("la fonction qui renonce n'écrit rien ; un patch qui n'est pas un objet est refusé", async () => {
    const { db, stored, pg } = await start({ a: 1, _rev: 1 });
    const update = await fresh();
    expect(await update(db, () => null, { keys: ["a"] })).toBeNull();
    expect((await pg.query("select public.patch_site_settings('[1]'::jsonb) as rev")).rows[0].rev).toBeNull();
    expect(await stored()).toEqual({ a: 1, _rev: 1 });
  });
  it("fonction absente de la base : l'ancienne méthode prend le relais", async () => {
    const fake = createFakeSupabase({ site_settings: [{ id: 1, data: { a: 1 } }] });
    let asked = 0;
    fake.rpc = async () => { asked++; return { data: null, error: { code: "PGRST202", message: "introuvable" } }; };
    const update = await fresh();
    await update(fake, { a: 2 });
    await update(fake, (current) => ({ b: current.a }), { keys: ["a"] });
    expect(fake.rows("site_settings")[0].data).toEqual({ a: 2, b: 2, _rev: 2 });
    expect(asked).toBe(1);
  });
  it("visiteurs sans droit d'appel, et aucune suppression dans la migration", async () => {
    const { pg } = await start({ a: 1 });
    const { rows } = await pg.query("select has_function_privilege('anon','public.patch_site_settings(jsonb,bigint)','execute') as anon, has_function_privilege('service_role','public.patch_site_settings(jsonb,bigint)','execute') as server");
    expect(rows[0]).toEqual({ anon: false, server: true });
    expect(sql).not.toMatch(/\b(drop|delete|truncate)\b/i);
    expect(sql).toMatch(/security invoker/);
  });
});
