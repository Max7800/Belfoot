import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("programme les soirs de coupe à 23 h 55 à Bruxelles et suspend les appels pendant la trêve", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema cron;
      create schema net;
      create schema vault;
      create table cron.job (jobname text primary key, schedule text, command text);
      create table vault.decrypted_secrets (name text, decrypted_secret text);
      insert into vault.decrypted_secrets values ('belfoot_site_url', 'https://example.test/'), ('belfoot_cron_secret', 'fixture');
      create function cron.schedule(text,text,text) returns bigint language sql as $$
        insert into cron.job values ($1,$2,$3)
        on conflict (jobname) do update set schedule = $2, command = $3
        returning 1::bigint
      $$;
      create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns text language sql as $$ select url $$;
      create table public.competitions (id integer primary key, provider text, external_id text);
      create table public.matches (competition_id integer, kickoff timestamptz, status text, ext jsonb);
      insert into public.competitions values (1,'apifootball','2'), (2,'apifootball','848'), (3,'apifootball','144');
      insert into public.matches values
        (1,'2027-01-19T20:00:00Z','finished','{"status_short":"FT"}'),
        (2,'2027-08-17T18:00:00Z','finished','{"status_short":"FT"}'),
        (2,'2027-08-18T18:00:00Z','scheduled','{"status_short":"TBD"}'),
        (3,'2026-12-22T20:00:00Z','finished','{"status_short":"FT"}');
    `);
    const setup = readFileSync(new URL("../../supabase/uefa_coefficient_cron_setup.sql", import.meta.url), "utf8");
    await db.exec(setup);
    await db.exec(setup);
    const { rows } = await db.query("select * from cron.job");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ jobname: "belfoot-uefa-coefficient", schedule: "55 21,22 * * 2-4" });
    const simulateAt = async (instant) => (await db.query(rows[0].command.replace("statement_timestamp()", "$1::timestamptz"), [instant])).rows;
    expect(await simulateAt("2026-12-22T22:55:00Z")).toEqual([]);
    expect(await simulateAt("2027-01-19T21:55:00Z")).toEqual([]);
    expect(await simulateAt("2027-08-17T22:55:00Z")).toEqual([]);
    expect(await simulateAt("2027-08-18T21:55:00Z")).toEqual([]);
    const request = [{ request_id: "https://example.test/api/cron/national-refresh?pass=uefa-coefficient" }];
    expect(await simulateAt("2027-01-19T22:55:00Z")).toEqual(request);
    expect(await simulateAt("2027-08-17T21:55:00Z")).toEqual(request);
  } finally {
    await db.close();
  }
}, 15000);
