import { describe, expect, it } from "vitest";
import { canApplyRelink, nextRelinkCursor } from "@/lib/relinkSafety";
import { relinkDigest } from "@/lib/relinkDigest";

describe("sécurité de la reliaison", () => {
  it("autorise uniquement un aperçu terminé et confirmé avec une liste chargée", () => {
    const state = { status: "done", report: { apply: false }, confirmation: "RELIER", competitionsLoaded: true };
    expect(canApplyRelink(state)).toBe(true);
    for (const change of [{ status: "error" }, { status: "previewing" }, { report: null }, { report: { apply: true } }, { confirmation: "" }, { competitionsLoaded: false }]) expect(Boolean(canApplyRelink({ ...state, ...change }))).toBe(false);
  });
  it("arrête les curseurs absents ou répétés et ne termine qu'en cas de fin explicite", () => {
    const seen = new Set();
    expect(nextRelinkCursor({ done: false, nextAfterId: "a" }, seen)).toBe("a");
    expect(() => nextRelinkCursor({ done: false, nextAfterId: "a" }, seen)).toThrow(/répété/);
    expect(() => nextRelinkCursor({ done: false, nextAfterId: null }, seen)).toThrow(/incomplète/);
    expect(nextRelinkCursor({ done: true, nextAfterId: null }, seen)).toBeNull();
  });
  it("lie l'aperçu à ses liens, ses avertissements et sa cible", () => {
    const report = { scanned: 2, linkable: 1, unresolved: 1, ambiguous: 0, noExternalId: 0, done: true, nextAfterId: "b", providerLeagues: { "1 Ligue": 2 }, links: [{ id: "a", side: "home", club_id: "c" }] };
    const input = { target: "matches", competitionId: "comp", afterId: null, report };
    const digest = relinkDigest(input);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(relinkDigest({ ...input, competitionId: "other" })).not.toBe(digest);
    expect(relinkDigest({ ...input, report: { ...report, providerLeagues: { "2 Autre": 2 } } })).not.toBe(digest);
    expect(relinkDigest({ ...input, report: { ...report, links: [{ id: "a", side: "home", club_id: "other" }] } })).not.toBe(digest);
  });
});
