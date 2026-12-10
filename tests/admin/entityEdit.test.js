import { describe, expect, it } from "vitest";
import { changedEntityFields, seasonZonesEditable, updateEntityFields } from "@/lib/entityEdit";
import { createFakeSupabase } from "../helpers/fakeSupabase";
import { createClient } from "@supabase/supabase-js";
import { PGlite } from "@electric-sql/pglite";

describe("édition d'une fiche administrative", () => {
  it("ne propose les zones de saison que si le schéma est confirmé par une ligne lue", () => {
    expect(seasonZonesEditable("seasons", { id: "s" })).toBe(false);
    expect(seasonZonesEditable("seasons", { id: "s", zones_by_phase: null })).toBe(true);
    expect(seasonZonesEditable("seasons", null, [])).toBe(false);
    expect(seasonZonesEditable("seasons", null, [{ id: "s", zones_by_phase: {} }])).toBe(true);
    expect(seasonZonesEditable("clubs", null, [])).toBe(true);
  });
  it("ne renvoie que les champs modifiés, y compris les valeurs effacées", () => {
    expect(changedEntityFields({ id: "1", name: "A", score: 2, note: "x" }, { id: "1", name: "B", score: 2, note: null })).toEqual({ name: "B", note: null });
  });
  it("préserve les champs modifiés en arrière-plan et refuse les conflits", async () => {
    const original = { id: "1", name: "A", live_enabled: false };
    const db = createFakeSupabase({ competitions: [{ ...original, live_enabled: true }] });
    await updateEntityFields(db, "competitions", original, { name: "B" });
    expect(db.rows("competitions")[0]).toMatchObject({ name: "B", live_enabled: true });
    await expect(updateEntityFields(db, "competitions", original, { name: "C" })).rejects.toThrow(/changé/);
    expect(db.rows("competitions")[0].name).toBe("B");
  });
  it("ne recrée pas une fiche supprimée et ne lance pas d'écriture inutile", async () => {
    const db = createFakeSupabase({ competitions: [] });
    await expect(updateEntityFields(db, "competitions", { id: "1", name: "A" }, { name: "B" })).rejects.toThrow(/n’est plus accessible/);
    expect(db.rows("competitions")).toEqual([]);
    expect(await updateEntityFields(db, "competitions", { id: "1" }, {})).toEqual({ unchanged: true });
  });
  it("filtre les objets JSON sur leur valeur de référence", async () => {
    const calls = [];
    const query = { update() { return this; }, eq(key, value) { calls.push([key, value]); return this; }, select: async () => ({ data: [{ id: "1" }] }) };
    await updateEntityFields({ from: () => query }, "players", { id: "1", ext: { origine: "API" } }, { ext: { origine: "API", editorial_fields: ["name"] } });
    expect(calls).toContainEqual(["ext", '{"origine":"API"}']);
  });
  it("encode le filtre JSONB et la mise à jour dans la requête PostgREST", async () => {
    let captured;
    const fetch = async (url, options) => {
      captured = { url: new URL(url), options };
      return new Response('[{"id":"1"}]', { status: 200, headers: { "content-type": "application/json" } });
    };
    const db = createClient("http://localhost:54321", "local-test", { global: { fetch } });
    await updateEntityFields(db, "players", { id: "1", ext: { origine: "API" } }, { ext: { origine: "API", editorial_fields: ["name"] } });
    expect(captured.url.searchParams.get("ext")).toBe('eq.{"origine":"API"}');
    expect(JSON.parse(captured.options.body)).toEqual({ ext: { origine: "API", editorial_fields: ["name"] } });
    expect(captured.options.method).toBe("PATCH");
  });
  it("refuse un JSON modifié entre la lecture et l'écriture sur PostgreSQL isolé", async () => {
    const pg = new PGlite();
    try {
      await pg.exec(`create table players (id text primary key, name text, ext jsonb); insert into players values ('1','A','{"origine":"API"}');`);
      // Transport simulé : le client Supabase produit la requête, puis son
      // filtre JSON est évalué par PostgreSQL. Ce n'est pas un serveur PostgREST.
      const fetch = async (url, options) => {
        const search = new URL(url).searchParams;
        const original = search.get("ext").slice(3);
        const id = search.get("id").slice(3);
        const patch = JSON.parse(options.body);
        const result = await pg.query("update players set ext=$1::jsonb where id=$2 and ext=$3::jsonb returning id", [JSON.stringify(patch.ext), id, original]);
        return new Response(JSON.stringify(result.rows), { status: 200, headers: { "content-type": "application/json" } });
      };
      const db = createClient("http://localhost:54321", "local-test", { global: { fetch } });
      const original = { id: "1", ext: { origine: "API" } };
      await pg.query("update players set ext=$1::jsonb where id='1'", ['{"origine":"API","mise_a_jour":true}']);
      await expect(updateEntityFields(db, "players", original, { ext: { origine: "API", editorial_fields: ["name"] } })).rejects.toThrow(/changé/);
      expect((await pg.query("select ext from players where id='1'")).rows[0].ext).toEqual({ origine: "API", mise_a_jour: true });
      const fresh = { id: "1", ext: { origine: "API", mise_a_jour: true } };
      await updateEntityFields(db, "players", fresh, { ext: { ...fresh.ext, editorial_fields: ["name"] } });
      expect((await pg.query("select ext from players where id='1'")).rows[0].ext).toEqual({ origine: "API", mise_a_jour: true, editorial_fields: ["name"] });
    } finally { await pg.close(); }
  });
});
