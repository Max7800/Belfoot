import { describe, expect, it } from "vitest";
import { homeBelgianMatches, homeBelgianRecentResults } from "@/lib/homeBelgianMatches";

const now = new Date(2026, 11, 3, 15, 0);
const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();
const players = [{ player: { id: "p", club_id: "club" }, club: { name: "Club" } }];
const match = (id, day, hour, status = "scheduled", extra = {}) => ({ id, kickoff: at(day, hour), status, home_club_id: "club", away_club_id: "autre", ...extra });

describe("matchs des Belges à suivre aujourd'hui", () => {
  it("retient uniquement les matchs du jour à venir ou en direct", () => {
    const rows = [match("demain", 4, 17), match("à venir", 3, 18), match("direct", 3, 14, "live"), match("terminé", 3, 12, "finished"), match("ancien", 2, 20, "live"), match("reporté", 3, 19, "postponed"), match("autre club", 3, 20, "scheduled", { home_club_id: "x" })];
    expect(homeBelgianMatches(rows, players, now).map(({ match }) => match.id)).toEqual(["direct", "à venir"]);
  });
  it("affiche les résultats récents séparément du programme", () => {
    const rows = [match("hier", 2, 20, "finished"), match("à venir", 3, 18), match("ancien", 1, 12, "finished")];
    expect(homeBelgianRecentResults(rows, players, now).map(({ match }) => match.id)).toEqual(["hier"]);
  });
  it("ne propose personne quand les matchs ne sont pas aujourd'hui", () => {
    expect(homeBelgianMatches([match("demain", 4, 17)], players, now)).toEqual([]);
  });
});
