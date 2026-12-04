import { describe, expect, it } from "vitest";
import { competitionHonours, clubCompetitionHonours, mergeClubHonours } from "@/lib/competitionHonours";

describe("palmarès de la Pro League", () => {
  const honours = competitionHonours({ id: "72bd27e6-04d2-4aa9-b6d7-622efbdb611f" });
  it("couvre les éditions depuis la création sans inventer les années de guerre", () => {
    expect(honours.editions).toHaveLength(123);
    expect(honours.editions[0]).toMatchObject({ season: "2025-2026", winner: "Club Bruges" });
    expect(honours.editions.at(-1)).toMatchObject({ season: "1895-1896", winner: "FC Liège" });
    expect(new Set(honours.editions.map((row) => row.season)).size).toBe(123);
    expect(honours.editions.some((row) => [1915, 1940, 1945].includes(row.endYear))).toBe(false);
    expect(honours.editions.find((row) => row.endYear === 1983)?.winner).toBe("Standard de Liège");
    expect(honours.editions.find((row) => row.endYear === 1997)?.winner).toBe("Lierse SK");
  });
  it("compte les titres des éditions recensées et distingue les compétitions", () => {
    expect(honours.ranking.reduce((sum, row) => sum + row.titles, 0)).toBe(123);
    expect(honours.ranking.find((row) => row.winner === "Anderlecht")?.titles).toBe(34);
    expect(honours.ranking.find((row) => row.winner === "Club Bruges")?.titles).toBe(20);
    expect(honours.ranking.find((row) => row.winner === "SK Beveren")?.titles).toBe(2);
    expect(competitionHonours({ id: "another-competition", external_id: "144" })).toBeNull();
  });
  it("alimente le club identifié sans doubler une entrée manuelle ni confondre les clubs disparus", () => {
    const linked = clubCompetitionHonours("1dd8dc41-0a5d-4e53-9d7e-b7024cdffca1");
    expect(linked[0].count).toBe(34);
    expect(mergeClubHonours([{ title: "Champion de Belgique", count: 33 }, { title: "Coupe de Belgique", count: 9 }], linked)).toHaveLength(4);
    expect(clubCompetitionHonours("97f2b450-320e-42bd-a97d-5d29c5bf7372").find((item) => item.title === "Champion de Belgique")).toMatchObject({ count: 2, heritageLabel: "KSK Beveren historique · matricule 2300" });
  });
  it("relie les éditions de coupe à la bonne compétition et aux fiches vérifiées", () => {
    const cup = competitionHonours({ id: "dd0ab0e9-0bd4-4039-ab44-b6249650007a" });
    expect(cup.editions).toHaveLength(71);
    expect(cup.editions.at(-1)).toMatchObject({ season: "1911-1912", winner: "Racing Bruxelles" });
    expect(cup.editions[0]).toMatchObject({ season: "2025-2026", winner: "Union Saint-Gilloise" });
    expect(cup.ranking.find((item) => item.winner === "Club Bruges")?.titles).toBe(12);
    expect(clubCompetitionHonours("6ce140ec-b484-4fcf-967f-bdd8a7322a44").find((item) => item.title === "Coupe de Belgique")?.count).toBe(4);
    expect(clubCompetitionHonours("127e0d8c-4dba-4c5a-8364-17436f721591").map((item) => item.count)).toEqual([1, 4, 4]);
  });
  it("conserve les deux champions de groupe sans confondre réserve et équipe première", () => {
    const challenger = competitionHonours({ id: "74eb8198-be11-443a-a09e-44d47233c841" });
    expect(new Set(challenger.editions.map((row) => row.season)).size).toBe(113);
    expect(challenger.editions.filter((row) => row.season === "1923-1924").map((row) => row.winner)).toEqual(["Anderlecht", "White Star AC"]);
    expect(challenger.editions.find((row) => row.endYear === 1906)).toMatchObject({ winner: "Union Saint-Gilloise II", clubId: null });
    expect(challenger.editions.find((row) => row.endYear === 2026).winner).toBe("Beveren actuel");
  });
  it("sépare les titres du club actuel et ceux rattachés à son histoire", () => {
    const rwdm = clubCompetitionHonours("3d6a316c-4a4e-4456-9e9b-00c73116b8bc");
    expect(rwdm.find((x) => x.title === "Champion de Belgique")).toMatchObject({ count: 1, heritageLabel: "RWDM historique · matricule 47" });
    expect(rwdm.filter((x) => x.title === "Champion de D2 belge").map((x) => [x.count, x.heritageLabel])).toEqual([[1, ""], [2, "RWDM historique · matricule 47"]]);
    expect(clubCompetitionHonours("63f47d26-ec35-4af6-9e01-56cf57f87cae").find((x) => x.title === "Champion de Belgique")).toMatchObject({ count: 4, heritageLabel: "Lierse historique · matricule 30" });
    expect(clubCompetitionHonours("c855c329-2811-40fd-b777-1195f31bf677").find((x) => x.title === "Champion de Belgique")).toMatchObject({ count: 4, heritageLabel: "" });
    expect(clubCompetitionHonours("ca7a476c-ee5c-4f42-b022-506d73e6d07e").find((x) => x.title === "Champion de Belgique")).toMatchObject({ count: 7, heritageLabel: "" });
    expect(clubCompetitionHonours("c23fc43c-25af-4ecc-9268-13262e8e29f4").find((x) => x.title === "Champion de Belgique")).toMatchObject({ count: 2, heritageLabel: "" });
  });
  it("reprend les trois palmarès européens et les relie aux clubs identifiés", () => {
    const champions = competitionHonours({ id: "a9fdcedd-0bcd-42ed-8457-a401aa365556" });
    const europa = competitionHonours({ id: "a8408beb-72fb-48b1-b53b-e6d923f045e1" });
    const conference = competitionHonours({ id: "c22aa24a-5b40-4d2d-a438-77812b451871" });
    expect(champions.editions).toHaveLength(71);
    expect(champions.editions.at(-1)).toMatchObject({ season: "1955-1956", winner: "Real Madrid" });
    expect(champions.editions[0]).toMatchObject({ season: "2025-2026", winner: "Paris Saint-Germain" });
    expect(champions.ranking.find((item) => item.winner === "Real Madrid").titles).toBe(15);
    expect(europa.editions).toHaveLength(55);
    expect(europa.editions.at(-1)).toMatchObject({ season: "1971-1972", winner: "Tottenham" });
    expect(europa.editions[0].winner).toBe("Aston Villa");
    expect(europa.ranking.find((item) => item.winner === "Séville").titles).toBe(7);
    expect(conference.editions).toHaveLength(5);
    expect(conference.editions[0].winner).toBe("Crystal Palace");
    expect(clubCompetitionHonours("1dd8dc41-0a5d-4e53-9d7e-b7024cdffca1").find((item) => item.title === "Ligue Europa")).toMatchObject({ count: 1, seasons: ["1982-1983"] });
  });
});
