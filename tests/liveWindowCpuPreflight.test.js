import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../supabase/live_window_cpu_preflight.sql", import.meta.url), "utf8");
const query = sql.split("-- BEGIN LIVE PREFLIGHT")[1].split("-- END LIVE PREFLIGHT")[0].replace(" into should_call", " as should_call");
let db;

describe("live scheduler preflight", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec("create table public.competitions (id integer primary key, live_enabled boolean, provider text); create table public.matches (competition_id integer, status text, kickoff timestamptz);");
  });
  beforeEach(async () => {
    await db.exec("truncate public.matches, public.competitions; insert into public.competitions values (1, true, 'apifootball'), (2, false, 'apifootball'), (3, true, null);");
  });
  afterAll(() => db.close());

  async function allowed() { return (await db.query(query)).rows[0].should_call; }
  async function match(competition, status, offset) {
    await db.query("insert into public.matches values ($1, $2, now() + $3 * interval '1 minute')", [competition, status, offset]);
  }

  it("skips empty windows and unrelated or finished matches", async () => {
    await match(1, "finished", 0); await match(2, "live", 0); await match(3, "scheduled", 0);
    await match(1, "scheduled", 130); await match(1, "live", -310);
    expect(await allowed()).toBe(false);
  });
  it.each([["scheduled", 120], ["live", -300], ["scheduled", 0], ["live", 0]])("preserves eligible %s match at %s minutes", async (status, offset) => {
    await match(1, status, offset);
    expect(await allowed()).toBe(true);
  });
  it("keeps a five minute safety margin", async () => {
    await match(1, "scheduled", 124); expect(await allowed()).toBe(true);
    await db.exec("truncate public.matches");
    await match(1, "live", -304); expect(await allowed()).toBe(true);
  });
});

describe("cron installation and fail-open dispatch", () => {
  let local;
  beforeAll(async () => {
    local = new PGlite();
    await local.exec(`
      create schema cron; create schema net; create schema vault;
      create table cron.job(jobid bigint, jobname text, command text, schedule text, active boolean);
      insert into cron.job values (1, 'belfoot-live-window', 'old', '*/15 * * * *', true);
      create function cron.alter_job(job_id bigint, command text) returns void language sql as
        'update cron.job set command = $2 where jobid = $1';
      create table vault.decrypted_secrets(name text, decrypted_secret text);
      insert into vault.decrypted_secrets values ('belfoot_site_url', 'https://test.invalid'), ('belfoot_cron_secret', 'local');
      create table public.competitions(id integer primary key, live_enabled boolean, provider text);
      create table public.matches(competition_id integer, status text, kickoff timestamptz);
      create table public.calls(url text);
      create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language sql as
        'insert into public.calls values ($1) returning 1::bigint';
    `);
    await local.exec(sql);
  });
  afterAll(() => local.close());

  it("retains the active schedule and dispatches eligible matches", async () => {
    const job = (await local.query("select command,schedule,active from cron.job")).rows[0];
    expect(job.schedule).toBe("*/15 * * * *"); expect(job.active).toBe(true);
    await local.exec(job.command);
    expect((await local.query("select count(*)::int as n from public.calls")).rows[0].n).toBe(0);
    await local.exec("insert into public.competitions values (1, true, 'api'); insert into public.matches values (1, 'live', now());");
    await local.exec(job.command);
    expect((await local.query("select count(*)::int as n from public.calls")).rows[0].n).toBe(1);
  });
  it("calls the existing endpoint if the preflight query fails", async () => {
    const job = (await local.query("select command from cron.job")).rows[0];
    await local.exec("drop table public.matches");
    await local.exec(job.command);
    expect((await local.query("select count(*)::int as n from public.calls")).rows[0].n).toBe(2);
  });
});
