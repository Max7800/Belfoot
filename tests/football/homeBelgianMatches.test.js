import { describe, expect, it } from "vitest";
import { homeBelgianMatches, homeBelgianUpcoming } from "@/lib/homeBelgianMatches";

const now = new Date(2026, 11, 3, 15, 0);
const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();
const players = [{ player: { id: "p", club_id: "club" }, club: { name: "Club" } }];
const match = (id, day, hour, status = "scheduled", extra = {}) => ({ id, kickoff: at(day, hour), status, home_club_id: "club", away_club_id: "autre", ...extra });

describe("matchs des Belges à suivre aujourd'hui", () => {
  it("retient uniquement les matchs du jour à venir ou en direct", () => {
    const rows = [match("demain", 4, 17), match("à venir", 3, 18), match("direct", 3, 14, "live"), match("terminé", 3, 12, "finished"), match("ancien", 2, 20, "live"), match("reporté", 3, 19, "postponed"), match("autre club", 3, 20, "scheduled", { home_club_id: "x" })];
    expect(homeBelgianMatches(rows, players, now).map(({ match }) => match.id)).toEqual(["direct", "à venir"]);
  });
  it("prochains rendez-vous : les jours suivants comptent, avec tous les Belges du match", () => {
    const both = [...players, { player: { id: "q", club_id: "autre" }, club: { name: "Autre" } }];
    const rows = [match("demain", 4, 17), match("direct", 3, 14, "live"), match("hier", 2, 20, "finished"), match("autre club", 3, 20, "scheduled", { home_club_id: "x", away_club_id: "y" })];
    expect(homeBelgianUpcoming(rows, both, now).map(({ match, players }) => [match.id, players.map(({ id }) => id)])).toEqual([["direct", ["p", "q"]], ["demain", ["p", "q"]]]);
    expect(homeBelgianUpcoming(rows, both, now, 1)).toHaveLength(1);
  });
  it("ne propose personne quand les matchs ne sont pas aujourd'hui", () => {
    expect(homeBelgianMatches([match("demain", 4, 17)], players, now)).toEqual([]);
  });
});
