import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: state }));
const { saveNewsEntryChecked } = await import("@/lib/entries");
const { forumDescriptionParagraphs, visibleForumTopics } = await import("@/lib/forum");
const db = new PGlite();

beforeAll(async () => {
  await db.exec(`
    create table entries (
      id text primary key, title text not null, collection text not null default 'news',
      updated_at text, data jsonb not null default '{}',
      search tsvector generated always as (to_tsvector('simple', title)) stored
    );
    insert into entries(id, title, updated_at) values ('cafe', 'Ancien Café', 'version-1');
  `);
}, 20000);
afterAll(() => db.close());

it("réenregistre une ligne chargée en actualisant son index généré et protège la version lue", async () => {
  let payload;
  const filters = {};
  const write = {
    update: vi.fn((value) => { payload = value; return write; }),
    eq: vi.fn((key, value) => { filters[key] = value; return write; }),
    select: vi.fn(() => write),
    async maybeSingle() {
      const fields = Object.keys(payload);
      const assignments = fields.map((key, index) => `"${key}" = $${index + 1}`).join(", ");
      const values = [...fields.map((key) => payload[key]), filters.id, filters.collection, filters.updated_at];
      const result = await db.query(
        `update entries set ${assignments} where id=$${fields.length + 1} and collection=$${fields.length + 2} and updated_at=$${fields.length + 3} returning *`,
        values,
      );
      return { data: result.rows[0] ?? null, error: null };
    },
  };
  state.from.mockReturnValueOnce(write).mockReturnValueOnce(write);
  const { rows: [previous] } = await db.query("select * from entries where id = 'cafe'");
  expect(previous.search).toContain("ancien");
  const saved = await saveNewsEntryChecked({ ...previous, title: "Chronique du Café", data: { rubric: "cafe-belfoot" } });
  expect(write.update.mock.calls[0][0]).not.toHaveProperty("search");
  expect(saved.search).toContain("chronique");
  expect(saved.data.rubric).toBe("cafe-belfoot");
  await expect(saveNewsEntryChecked(previous)).rejects.toThrow("L’article a changé");
});

it("filtre les discussions à partir d’un message visible et conserve les paragraphes de bienvenue", () => {
  const query = { select: vi.fn(), is: vi.fn(), limit: vi.fn() };
  Object.values(query).forEach((fn) => fn.mockReturnValue(query));
  const client = { from: vi.fn().mockReturnValue(query) };
  expect(visibleForumTopics("id,title", client)).toBe(query);
  expect(query.select).toHaveBeenCalledWith("id,title,forum_posts!inner(id)");
  expect(query.is).toHaveBeenCalledWith("forum_posts.deleted_at", null);
  expect(query.limit).toHaveBeenCalledWith(1, { referencedTable: "forum_posts" });
  expect(forumDescriptionParagraphs("Bienvenue.\n\nLes objectifs du projet.")).toEqual(["Bienvenue.", "Les objectifs du projet."]);
});
