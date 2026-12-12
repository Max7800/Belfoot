import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../supabase/pipeline_idle_preflight.sql", import.meta.url), "utf8");
const query = sql.split("-- BEGIN PIPELINE PREFLIGHT")[1].split("-- END PIPELINE PREFLIGHT")[0].replace(" into should_call", " as should_call");
let db;
const check = async () => (await db.query(query)).rows[0].should_call;

describe("pipeline preflight", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec("create table public.site_settings(id integer, data jsonb); create table public.job_runs(status text); create table public.pipeline_runs(status text, params jsonb);");
  });
  beforeEach(async () => {
    await db.exec(`truncate public.site_settings, public.job_runs, public.pipeline_runs;
      insert into public.site_settings values (1, '{"football_jpl_history_enabled":false,"football_champions_history_enabled":false,"football_challenger_history_enabled":false}');`);
  });
  afterAll(() => db.close());
  it("saute un passage réellement vide", async () => { expect(await check()).toBe(false); });
  it("surveille les baux de jobs et pipelines", async () => {
    await db.exec("insert into public.job_runs values ('running')"); expect(await check()).toBe(true);
    await db.exec("truncate public.job_runs; insert into public.pipeline_runs values ('running', '{}')"); expect(await check()).toBe(true);
  });
  it("préserve les reprises automatiques et ignore les pauses manuelles", async () => {
    await db.exec(`insert into public.pipeline_runs values ('paused', '{"auto_continue":false}')`); expect(await check()).toBe(false);
    await db.exec(`insert into public.pipeline_runs values ('paused', '{"auto_continue":true}')`); expect(await check()).toBe(true);
  });
  it("conserve le passage si un historique est activé ou si le réglage manque", async () => {
    await db.exec(`update public.site_settings set data = jsonb_set(data,'{football_champions_history_enabled}','true')`); expect(await check()).toBe(true);
    await db.exec("delete from public.site_settings"); expect(await check()).toBe(true);
  });
});

describe("installation et repli", () => {
  let local;
  beforeAll(async () => {
    local = new PGlite();
    await local.exec(`create schema cron; create schema net; create schema vault;
      create table cron.job(jobid bigint, jobname text, command text, schedule text, active boolean);
      insert into cron.job values(1,'belfoot-pipeline-continue','old','*/5 * * * *',true);
      create function cron.alter_job(job_id bigint, command text) returns void language sql as 'update cron.job set command=$2 where jobid=$1';
      create table vault.decrypted_secrets(name text,decrypted_secret text);
      insert into vault.decrypted_secrets values('belfoot_site_url','https://test.invalid'),('belfoot_cron_secret','local');
      create table public.site_settings(id integer,data jsonb); create table public.job_runs(status text); create table public.pipeline_runs(status text,params jsonb);
      create table public.calls(url text);
      create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language sql as 'insert into public.calls values ($1) returning 1::bigint';
      insert into public.site_settings values(1,'{"football_jpl_history_enabled":false,"football_champions_history_enabled":false,"football_challenger_history_enabled":false}');`);
    await local.exec(sql);
  });
  afterAll(() => local.close());
  it("conserve l'horaire, puis appelle en présence d'un travail", async () => {
    const job = (await local.query("select command,schedule,active from cron.job")).rows[0];
    expect(job.schedule).toBe("*/5 * * * *"); expect(job.active).toBe(true);
    await local.exec(job.command);
    expect((await local.query("select count(*)::int as n from public.calls")).rows[0].n).toBe(0);
    await local.exec("insert into public.job_runs values ('running')"); await local.exec(job.command);
    expect((await local.query("select count(*)::int as n from public.calls")).rows[0].n).toBe(1);
  });
  it("appelle la route si la vérification SQL échoue", async () => {
    const job = (await local.query("select command from cron.job")).rows[0];
    await local.exec("drop table public.job_runs"); await local.exec(job.command);
    expect((await local.query("select count(*)::int as n from public.calls")).rows[0].n).toBe(2);
  });
});
