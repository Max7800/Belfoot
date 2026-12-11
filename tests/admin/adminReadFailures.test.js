import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ byTable: {}, updates: {} }));
vi.mock("@/lib/supabaseClient", () => ({ supabase: { from(table) {
  return {
    select() { return this; }, eq(key, value) { if (key === "id") return Promise.resolve(state.updates[value] || {}); return this; },
    order() { return Promise.resolve(state.byTable[table] || {}); },
    update() { return this; },
  };
} } }));
const { listCategories } = await import("@/lib/categories");
const { listContributions } = await import("@/lib/contributions");
const { reorderEntries } = await import("@/lib/entries");
beforeEach(() => { state.byTable = {}; state.updates = {}; });
describe("erreurs visibles dans l'administration", () => {
  it("signale une lecture de catégories échouée en mode strict", async () => {
    state.byTable.categories = { data: null, error: new Error("base indisponible") };
    await expect(listCategories("news", { strict: true })).rejects.toThrow("base indisponible");
    expect(await listCategories("news")).toEqual([]);
  });
  it("signale une lecture de contributions échouée", async () => {
    state.byTable.contributions = { data: null, error: new Error("droits insuffisants") };
    await expect(listContributions()).rejects.toThrow("droits insuffisants");
  });
  it("signale une erreur même si les autres mises à jour ont réussi", async () => {
    state.updates = { a: {}, b: { error: new Error("modification refusée") } };
    await expect(reorderEntries(["a", "b"])).rejects.toThrow("modification refusée");
  });
});
