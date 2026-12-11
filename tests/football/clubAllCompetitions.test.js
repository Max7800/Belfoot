import { describe, expect, it } from "vitest";
import { selectClubSeasonMatches } from "@/lib/clubOverview";
const seasons = [{id:"league",label:"2026-2027"},{id:"europe",label:"2026-2027"},{id:"cup",label:"2026-2027"},{id:"old",label:"2025-2026"}];
const matches = [{id:"ajax",season_id:"europe"},{id:"cup",season_id:"cup"},{id:"league",season_id:"league"},{id:"old",season_id:"old"},{id:"unknown",season_id:null}];
describe("matchs d'une saison du club toutes compétitions", () => {
 it("réunit championnat, Europe et coupe sans mélanger l'archive", () => {
  expect(selectClubSeasonMatches(matches,seasons,{contextYear:2026,selectedSeasonId:"league"}).map((m)=>m.id)).toEqual(["ajax","cup","league"]);
 });
 it("respecte la saison explicitement demandée", () => {
  expect(selectClubSeasonMatches(matches,seasons,{requestedYear:2025,contextYear:2026,selectedSeasonId:"old"}).map((m)=>m.id)).toEqual(["old"]);
 });
 it("conserve le repli sans saison et ne mute pas les données", () => {
  const result=selectClubSeasonMatches(matches,seasons);
  expect(result).toEqual(matches); expect(result).not.toBe(matches);
 });
 it("ne classe pas une saison inconnue dans une saison demandée", () => {
  expect(selectClubSeasonMatches(matches,seasons,{requestedYear:2024})).toEqual([]);
 });
});
