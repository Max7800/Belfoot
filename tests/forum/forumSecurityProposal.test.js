import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

const member = "40000000-0000-0000-0000-000000000001";
const admin = "40000000-0000-0000-0000-000000000002";
const topic = "10000000-0000-0000-0000-000000000001";
const otherTopic = "10000000-0000-0000-0000-000000000002";
const post = "20000000-0000-0000-0000-000000000001";
let db;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function public.is_admin() returns boolean language sql stable as $$ select auth.uid() = '${admin}'::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    create table profiles(id uuid primary key, username text);
    create table forum_topics(id uuid primary key, author uuid, author_name text, title text, pinned boolean default false, locked boolean default false, created_at timestamptz default now(), last_activity timestamptz default now());
    create table forum_posts(id uuid primary key, topic_id uuid, author uuid, author_name text, body text, created_at timestamptz default now(), deleted_at timestamptz);
    grant select on profiles to authenticated;
    grant select,insert,update on forum_topics,forum_posts to authenticated;
    alter table forum_topics enable row level security;
    alter table forum_posts enable row level security;
    create policy topic_read on forum_topics for select using (true);
    create policy topic_insert on forum_topics for insert with check (author = auth.uid());
    create policy topic_admin_update on forum_topics for update using (is_admin()) with check (is_admin());
    create policy "fpost_read" on forum_posts for select using (deleted_at is null or is_admin());
    create policy post_insert on forum_posts for insert with check (author = auth.uid() and exists(select 1 from forum_topics t where t.id=topic_id and not t.locked));
    create policy post_update on forum_posts for update using (is_admin() or author = auth.uid());
    insert into profiles values ('${member}', 'Maxime'), ('${admin}', 'Équipe');
    insert into forum_topics(id,author,title,locked) values ('${otherTopic}','${admin}','Verrouillé',true);
  `);
  const doc = await readFile(new URL("../../docs/BELFOOT_FORUM_PROTECTION_PROPOSITION.md", import.meta.url), "utf8");
  const sql = doc.match(/```sql\n([\s\S]*?)\n```/)?.[1];
  if (!sql) throw new Error("SQL de travail introuvable");
  await db.exec(sql);
  await db.exec(sql); // répétable sur une base d'essai
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${member}';`);
});
afterAll(async () => { await db?.close(); });

describe("proposition de protection du forum", () => {
  it("refuse les sujets épinglés ou verrouillés créés par un membre", async () => {
    await expect(db.query("insert into forum_topics(id,author,title,pinned) values ($1,$2,'test',true)", [topic, member])).rejects.toThrow(/modération/);
    await expect(db.query("insert into forum_topics(id,author,title,locked) values ($1,$2,'test',true)", [topic, member])).rejects.toThrow(/modération/);
  });
  it("autorise un sujet normal et impose le pseudo et les dates côté base", async () => {
    await db.query("insert into forum_topics(id,author,title,author_name,created_at,last_activity) values ($1,$2,'Sujet','Faux','2000-01-01','2100-01-01')", [topic, member]);
    const row = (await db.query("select author_name,created_at > '2020-01-01'::timestamptz as recent,last_activity < '2100-01-01'::timestamptz as not_future from forum_topics where id=$1", [topic])).rows[0];
    expect(row).toMatchObject({ author_name: "Maxime", recent: true, not_future: true });
  });
  it("autorise répondre et éditer son texte mais interdit l'usurpation et le déplacement vers un sujet verrouillé", async () => {
    await db.query("insert into forum_posts(id,topic_id,author,body,author_name,created_at) values ($1,$2,$3,'Bonjour','Faux','2000-01-01')", [post, topic, member]);
    const row = (await db.query("select author_name,created_at > '2020-01-01'::timestamptz as recent from forum_posts where id=$1", [post])).rows[0];
    expect(row).toEqual({ author_name: "Maxime", recent: true });
    await db.query("update forum_posts set body='Corrigé' where id=$1", [post]);
    await expect(db.query("update forum_posts set topic_id=$1 where id=$2", [otherTopic, post])).rejects.toThrow(/modération/);
    await expect(db.query("update forum_posts set author_name='Faux' where id=$1", [post])).rejects.toThrow(/modération/);
    await expect(db.query("update forum_posts set created_at='2000-01-01' where id=$1", [post])).rejects.toThrow(/modération/);
  });
  it("refuse une réponse à un sujet verrouillé et une publication au nom d'un autre membre", async () => {
    await expect(db.query("insert into forum_posts(id,topic_id,author,body) values ($1,$2,$3,'test')", ["20000000-0000-0000-0000-000000000002", otherTopic, member])).rejects.toThrow(/row-level security/);
    await expect(db.query("insert into forum_posts(id,topic_id,author,body) values ($1,$2,$3,'test')", ["20000000-0000-0000-0000-000000000003", topic, admin])).rejects.toThrow(/row-level security/);
  });
  it("autorise la suppression personnelle sans permettre sa restauration", async () => {
    await db.query("update forum_posts set deleted_at=now() where id=$1", [post]);
    expect((await db.query("select deleted_at is not null as deleted from forum_posts where id=$1", [post])).rows[0].deleted).toBe(true);
    await expect(db.query("update forum_posts set deleted_at=null where id=$1", [post])).rejects.toThrow(/modération/);
    await db.exec("set request.jwt.claim.sub = '40000000-0000-0000-0000-000000000003';");
    expect((await db.query("select id from forum_posts where id=$1", [post])).rows).toHaveLength(0);
    await db.exec(`set request.jwt.claim.sub = '${member}';`);
  });
  it("autorise la modération par un administrateur", async () => {
    await db.exec(`set request.jwt.claim.sub = '${admin}';`);
    await db.query("update forum_topics set pinned=true,locked=true where id=$1", [topic]);
    expect((await db.query("select pinned,locked from forum_topics where id=$1", [topic])).rows[0]).toEqual({ pinned: true, locked: true });
  });
});
