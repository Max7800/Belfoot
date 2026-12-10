import { describe, expect, it } from "vitest";
import { canApplyRelink, nextRelinkCursor } from "@/lib/relinkSafety";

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
});
