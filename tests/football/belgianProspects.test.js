import { describe, expect, it } from "vitest";
import { selectProspects } from "@/lib/belgianProspects";

const now = new Date("2026-12-07T10:00:00Z");
const clubs = { local: { id: "local", name: "Club belge" }, away: { id: "away", name: "Club étranger" } };
const player = (id, birth, club = "local") => ({ id, name: id, nationality: "Belgium", birth_date: birth, club_id: club });
const stat = (id, club, minutes) => ({ player_id: id, club_id: club, season: "2026-2027", appearances: 5, minutes });

describe("repérage de la relève", () => {
  it("inclut les 21 ans en Belgique et à l'étranger, mais jamais les 22 ans ou les dates inconnues", () => {
    const players = [player("21 ans", "2005-12-07"), player("21 étranger", "2005-12-08", "away"), player("22 ans", "2004-12-07"), player("âge inconnu", null)];
    const rows = players.map((p) => stat(p.id, p.club_id, 800));
    expect(selectProspects(players, clubs, rows, [], now).map((item) => item.player.id)).toEqual(["21 ans", "21 étranger"]);
  });
  it("accepte une sélection officielle active même sans minutes et ignore les clubs précédents", () => {
    const players = [player("sélectionné", "2007-01-01"), player("ancien club", "2007-01-01")];
    const rows = [stat("ancien club", "away", 900)];
    const callups = [{ player_id: "sélectionné", active: true }, { player_id: "ancien club", active: false }];
    const result = selectProspects(players, clubs, rows, callups, now);
    expect(result.map((item) => item.player.id)).toEqual(["sélectionné"]);
    expect(result[0].official).toBe(true);
    expect(result[0].totals.minutes).toBe(0);
  });
  it("n'affiche pas un joueur sans convocation et en dessous du seuil de minutes", () => {
    const players = [player("449", "2007-01-01"), player("450", "2007-01-01")];
    expect(selectProspects(players, clubs, [stat("449", "local", 449), stat("450", "local", 450)], [], now).map((item) => item.player.id)).toEqual(["450"]);
  });
});
