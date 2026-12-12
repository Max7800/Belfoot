import { describe, expect, it } from "vitest";
import { liveResultsFirst, refreshPriority } from "@/lib/competitionRefresh";

describe("priorités du suivi des compétitions", () => {
  it("réserve un passage au suivi étranger reporté même pendant un direct", () => {
    expect(refreshPriority({ abroadTimeSkipped: true, hasLive: true, statsDue: true, previousStats: { due: 2, attempted: 0 } })).toEqual({ abroad: true, stats: false });
    const results = [{ competition: { id: "autre" } }, { competition: { id: "direct" } }];
    expect(liveResultsFirst(results, new Set(["direct"])).map((item) => item.competition.id)).toEqual(["direct", "autre"]);
  });
  it("redonne un tour aux statistiques après leur report sans direct", () => {
    expect(refreshPriority({ abroadTimeSkipped: false, hasLive: false, statsDue: true, previousStats: { due: 2, attempted: 0 } })).toEqual({ abroad: false, stats: true });
  });
  it("ne lance ni priorité sur le passage dédié aux détails", () => {
    expect(refreshPriority({ detailsOnly: true, abroadTimeSkipped: true, statsDue: true, previousStats: { due: 2, attempted: 0 } })).toEqual({ abroad: false, stats: false });
  });
});
