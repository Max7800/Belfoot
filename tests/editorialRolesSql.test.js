import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

const admin = "10000000-0000-0000-0000-000000000001";
const writer = "10000000-0000-0000-0000-000000000002";
const other = "10000000-0000-0000-0000-000000000003";
const reviewer = "10000000-0000-0000-0000-000000000004";
const member = "10000000-0000-0000-0000-000000000005";
let db;
const identity = (id) => db.exec(`set request.jwt.claim.sub = '${id}'`);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    create table profiles(id uuid primary key, role text not null);
    create function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from profiles where id=auth.uid() and role='admin') $$;
    create table entries(id uuid primary key, collection text, title text, published boolean not null default false, deleted_at timestamptz);
    create table audit_log(actor uuid, action text, target_table text, target_id uuid, meta jsonb);
    grant select on profiles to authenticated;
    grant select,insert,update,delete on entries to authenticated;
    alter table profiles enable row level security; alter table entries enable row level security;
    create policy profiles_self_read on profiles for select to authenticated using (id=auth.uid() or is_admin());
    create policy entries_public_read on entries for select using ((published and deleted_at is null) or is_admin());
    create policy entries_admin_write on entries for all using (is_admin()) with check (is_admin());
    insert into auth.users values ('${admin}'),('${writer}'),('${other}'),('${reviewer}'),('${member}');
    insert into profiles values ('${admin}','admin'),('${writer}','writer'),('${other}','writer'),('${reviewer}','reviewer'),('${member}','member');
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261211215538_editorial_roles.sql", import.meta.url), "utf8"));
  await db.exec(`insert into entries(id,collection,title,published,created_by) values
    ('20000000-0000-0000-0000-000000000001','news','Brouillon',false,'${writer}'),
    ('20000000-0000-0000-0000-000000000002','news','Autre brouillon',false,'${other}'),
    ('20000000-0000-0000-0000-000000000003','news','Publié',true,'${admin}');
    set role authenticated;`);
});
afterAll(async () => { await db?.close(); });

describe("droits de la rédaction", () => {
  it("limite le rédacteur à ses brouillons sans pouvoir publier", async () => {
    await identity(writer);
    const rows = (await db.query("select title from entries order by title")).rows.map((x) => x.title);
    expect(rows).toEqual(["Brouillon", "Publié"]);
    await db.query("update entries set title='Corrigé' where id=$1", ["20000000-0000-0000-0000-000000000001"]);
    await expect(db.query("update entries set published=true where id=$1", ["20000000-0000-0000-0000-000000000001"])).rejects.toThrow(/row-level security/);
    await expect(db.query("insert into entries(id,collection,published,created_by) values ($1,'news',false,$2)", ["30000000-0000-0000-0000-000000000001", other])).rejects.toThrow(/row-level security/);
  });
  it("permet la relecture des brouillons sans transfert de propriété ni publication", async () => {
    await identity(reviewer);
    expect((await db.query("select id from entries where not published")).rows).toHaveLength(2);
    await db.query("update entries set title='Relu' where id=$1", ["20000000-0000-0000-0000-000000000002"]);
    await expect(db.query("update entries set created_by=$1 where id=$2", [reviewer, "20000000-0000-0000-0000-000000000002"])).rejects.toThrow(/administrators/);
    await expect(db.query("update entries set published=true where id=$1", ["20000000-0000-0000-0000-000000000002"])).rejects.toThrow(/row-level security/);
  });
  it("empêche un membre de lire les brouillons et protège le dernier administrateur", async () => {
    await identity(member);
    expect((await db.query("select id from entries where not published")).rows).toHaveLength(0);
    await expect(db.query("select set_profile_role($1,'admin')", [member])).rejects.toThrow(/Admin access required/);
    await identity(admin);
    await expect(db.query("select set_profile_role($1,'writer')", [admin])).rejects.toThrow(/last admin/);
    await db.query("select set_profile_role($1,'reviewer')", [member]);
  });
  it("réserve la mise hors ligne à l'administrateur puis masque le brouillon aux lecteurs", async () => {
    const id = "20000000-0000-0000-0000-000000000003";
    for (const roleId of [writer, reviewer]) {
      await identity(roleId);
      expect((await db.query("update entries set published=false where id=$1 returning id", [id])).rows).toHaveLength(0);
    }
    await identity(admin);
    expect((await db.query("update entries set published=false where id=$1 returning id", [id])).rows).toHaveLength(1);
    await identity(writer);
    expect((await db.query("select id from entries where id=$1", [id])).rows).toHaveLength(0);
    await identity(admin);
    expect((await db.query("update entries set published=true where id=$1 returning id", [id])).rows).toHaveLength(1);
    await identity(writer);
    expect((await db.query("select id from entries where id=$1", [id])).rows).toHaveLength(1);
  });
});
