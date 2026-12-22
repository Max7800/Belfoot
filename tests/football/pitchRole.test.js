import { describe, expect, it } from "vitest";
import { pitchRole, usualRole } from "@/lib/pitchRole";

const role = (formation, grid) => pitchRole(formation, grid)?.role ?? null;

describe("poste réel d'après la feuille de match", () => {
  it("lit le côté et la ligne selon le système", () => {
    expect(["1:1", "2:1", "2:2", "2:4", "3:1", "4:1", "4:2", "4:3", "5:1"].map((grid) => role("4-2-3-1", grid))).toEqual(["GK", "LB", "CB", "RB", "CM", "LW", "AM", "RW", "ST"]);
    expect(["3:2", "4:1", "4:2", "4:3"].map((grid) => role("4-3-3", grid))).toEqual(["CM", "LW", "ST", "RW"]);
    expect(["2:1", "3:1", "3:2", "3:4", "4:1", "5:1"].map((grid) => role("3-4-2-1", grid))).toEqual(["CB", "LWB", "CM", "RWB", "AM", "ST"]);
    expect(["2:1", "2:3", "2:5", "4:2"].map((grid) => role("5-3-2", grid))).toEqual(["LWB", "CB", "RWB", "ST"]);
    expect(["3:1", "3:2", "3:4", "4:2"].map((grid) => role("4-4-2", grid))).toEqual(["LW", "CM", "RW", "ST"]);
  });
  it("ne devine rien si le système et la place se contredisent", () => {
    expect([role(null, "2:1"), role("4-3-3", "5:1"), role("4-4-2", "4:3"), role("4-3", "2:1"), role("4-3-3", null)]).toEqual([null, null, null, null, null]);
  });
  it("garde le poste le plus occupé, à partir de deux titularisations", () => {
    const start = (formation, grid, minutes = 90) => ({ formation, grid, minutes });
    expect(usualRole([start("4-2-3-1", "2:4"), start("4-2-3-1", "2:4"), start("4-2-3-1", "4:3")], "Defender")).toEqual({ slot: "RB", role: "RB", flank: 1 });
    expect(usualRole([start("4-3-3", "4:1")], "Attacker")).toBeNull();
    expect(usualRole([start("4-3-3", "3:1"), start("4-3-3", "3:1"), start("4-3-3", "2:4"), start("4-3-3", "4:2"), start("4-3-3", "4:3")], "Midfielder")).toBeNull();
    const cover = [start("4-3-3", "2:4"), start("4-3-3", "2:4"), start("4-3-3", "3:1")];
    expect(usualRole(cover, "Midfielder")).toBeNull();
    expect(usualRole(cover, "Defender").slot).toBe("RB");
    const wingBack = [start("3-4-2-1", "3:4"), start("3-4-2-1", "3:4")];
    expect(usualRole(wingBack, "Defender")).toEqual({ slot: "RB", role: "RWB", flank: 1 });
    expect(usualRole(wingBack, "Midfielder")).toEqual({ slot: "RW", role: "RWB", flank: 1 });
  });
});
