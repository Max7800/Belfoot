import { describe, expect, it, vi } from "vitest";
import { applyRelinkJournaled } from "@/lib/relinkAudit";

const options = { actor: "admin", target: "performances", competitionId: "c", afterId: null, operationId: "op-1", planned: [{ id: "one", player_id: "p" }, { id: "two", player_id: "p" }] };
function auditDb(failAt = null) {
  const rows = [];
  return { rows, db: { from: () => ({ insert: async (row) => {
    if (rows.length === failAt) return { error: { message: "journal indisponible" } };
    rows.push(row); return { error: null };
  } }) } };
}
describe("journal de reliaison", () => {
  it("consigne d'abord le plan puis uniquement les liens réellement posés", async () => {
    const { db, rows } = auditDb();
    const applied = [options.planned[0]];
    const apply = vi.fn(async () => { expect(rows[0].meta.planned_links).toEqual(options.planned); return applied; });
    const result = await applyRelinkJournaled(db, options, apply);
    expect(result).toEqual({ applied, auditWarning: null });
    expect(rows[1]).toMatchObject({ action: "football.relink.match_player_stats.result", meta: { operation_id: "op-1", applied_links: applied } });
  });
  it("n'écrit rien si le journal du plan échoue", async () => {
    const { db } = auditDb(0), apply = vi.fn();
    await expect(applyRelinkJournaled(db, options, apply)).rejects.toThrow(/aucun lien posé/);
    expect(apply).not.toHaveBeenCalled();
  });
  it("signale l'échec du journal final sans prétendre annuler les modifications", async () => {
    const { db, rows } = auditDb(1), applied = [options.planned[0]];
    const result = await applyRelinkJournaled(db, options, async () => applied);
    expect(result.applied).toEqual(applied);
    expect(result.auditWarning).toMatch(/journal du résultat indisponible/);
    expect(rows).toHaveLength(1);
  });
  it("ne crée pas de journal ni d'écriture pour un plan vide", async () => {
    const { db, rows } = auditDb(), apply = vi.fn();
    expect(await applyRelinkJournaled(db, { ...options, planned: [] }, apply)).toEqual({ applied: [], auditWarning: null });
    expect(rows).toHaveLength(0); expect(apply).not.toHaveBeenCalled();
  });
});
