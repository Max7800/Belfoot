import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { formatForumPost } from "../../lib/forumFormatting";

it("rend la mise en forme, les retours à la ligne et les anciennes citations", () => {
  const html = formatForumPost("# Bienvenue\n\n**En gras** et *en italique*\nUne nouvelle ligne\n\n- Premier\n- Second\n\n> @Max · message #1\n> Bonjour\n\n[Le Noyau](/forum)");
  expect(html).toContain("<h2>Bienvenue</h2>");
  expect(html).toContain("<strong>En gras</strong> et <em>en italique</em><br />Une nouvelle ligne");
  expect(html).toContain("<li>Second</li>");
  expect(html).toContain("<blockquote>");
  expect(html).toContain('href="/forum"');
});

it("affiche le HTML collé comme du texte et limite les liens aux URL web", () => {
  const html = formatForumPost('<iframe src="https://example.test/"></iframe>\n\n[Cliquer](javascript:alert%281%29) et [Lancer](//example.test/).\n\n![Photo](https://example.test/photo.png) [Page](https://example.test/information).');
  expect(html).toContain("&lt;iframe");
  expect(html).toContain('href="https://example.test/information"');
  expect(html).not.toContain("<img");
  expect(html).not.toContain('href="javascript:');
  expect(html).not.toContain('href="//');
});

it("modifie le titre et le texte ensemble en respectant les droits sur chacun", async () => {
  const db = new PGlite();
  const author = "20000000-0000-0000-0000-000000000001";
  const member = "20000000-0000-0000-0000-000000000002";
  const admin = "20000000-0000-0000-0000-000000000003";
  const topic = "20100000-0000-0000-0000-000000000001";
  const post = "20200000-0000-0000-0000-000000000001";
  const removed = "20200000-0000-0000-0000-000000000002";
  const read = async () => (await db.query("select title, body, pinned, last_activity::text from forum_topics join forum_posts on topic_id=forum_topics.id where forum_posts.id=$1", [post])).rows[0];
  const edit = (bodyId, title, body) => db.query("select public.edit_forum_message($1,$2,$3,$4)", [topic, bodyId, title, body]);
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create function public.is_admin() returns boolean language sql stable as $$
        select coalesce(auth.uid() = '${admin}'::uuid, false)
      $$;
      create table forum_topics(id uuid primary key, author uuid, title text, pinned boolean default true, last_activity timestamptz default now());
      create table forum_posts(id uuid primary key, topic_id uuid references forum_topics(id), author uuid, body text, deleted_at timestamptz);
      alter table forum_topics enable row level security;
      create policy topic_read on forum_topics for select using (true);
      create policy topic_admin_update on forum_topics for update using (is_admin());
      grant select,update on forum_topics,forum_posts to authenticated;
      insert into forum_topics(id,author,title) values ('${topic}','${author}','Bienvenue');
      insert into forum_posts values
        ('${post}','${topic}','${author}','Bonjour',null),
        ('${removed}','${topic}','${author}','Archivé',now());
    `);
    await db.exec(await readFile(new URL("../../supabase/migrations/20261214120956_forum_edit_message.sql", import.meta.url), "utf8"));
    await db.exec("set role anon");
    await expect(edit(post, "Titre", null)).rejects.toThrow(/permission denied/);
    await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '${member}';`);
    await expect(edit(post, "Titre", null)).rejects.toThrow(/modifier le titre/);
    await expect(edit(post, null, "Autre texte")).rejects.toThrow(/ne peut plus être modifié/);
    await db.exec(`set request.jwt.claim.sub = '${author}';`);
    const previous = await read();
    await expect(edit(removed, "Titre temporaire", "Republié")).rejects.toThrow(/ne peut plus être modifié/);
    expect(await read()).toEqual(previous);
    await edit(post, "Bienvenue à tous", "## Présentation\n\nBonjour");
    expect(await read()).toEqual({ ...previous, title: "Bienvenue à tous", body: "## Présentation\n\nBonjour" });
    const direct = await db.query("update forum_topics set pinned=false where id=$1 returning pinned", [topic]);
    expect(direct.rows).toEqual([]);
    await db.exec(`set request.jwt.claim.sub = '${admin}';`);
    await edit(null, "Bienvenue à Belfoot", null);
    expect((await read()).title).toBe("Bienvenue à Belfoot");
  } finally {
    await db.close();
  }
}, 15000);
