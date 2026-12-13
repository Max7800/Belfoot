import { describe, expect, it } from "vitest";
import { orderPortalCompetitions } from "@/lib/competitionPortalOrder";

const champions = { id: "c1", external_id: "2", provider: "apifootball", name: "Ligue des champions", position: 100 };
const europa = { id: "c3", external_id: "3", provider: "apifootball", name: "Ligue Europa", position: 100 };
const conference = { id: "c4", external_id: "848", provider: "apifootball", name: "Ligue Conférence", position: 100 };

describe("ordre du portail des compétitions", () => {
  it("affiche les trois coupes européennes dans l’ordre C1, C3, C4", () => {
    expect(orderPortalCompetitions([conference, champions, europa], "europe")).toEqual([champions, europa, conference]);
  });

  it("applique l’ordre enregistré même si une compétition a été ajoutée ou retirée", () => {
    expect(orderPortalCompetitions([conference, champions, europa], "europe", ["c1", "retirée", "c4", "c4"]))
      .toEqual([champions, conference, europa]);
  });

  it("conserve l’ordre par position hors Europe avant toute personnalisation", () => {
    const proLeague = { id: "jpl", name: "Pro League", position: 1 };
    const crokyCup = { id: "croky", name: "Croky Cup", position: 3 };
    expect(orderPortalCompetitions([crokyCup, proLeague], "national")).toEqual([proLeague, crokyCup]);
    expect(orderPortalCompetitions([crokyCup, proLeague], "national", ["croky", "jpl"])).toEqual([crokyCup, proLeague]);
  });
});
