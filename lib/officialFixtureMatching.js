import { phaseLabel } from "./phaseLabels";

// L'appelant limite les matchs à la compétition et à la saison de la source.
// Une confrontation ne suffit pas : le tour et une fiche unique sont requis.
export function matchOfficialFixture(fixture, stageLabel, matches, clubs, matchesFixture) {
  if (!fixture || !stageLabel || typeof matchesFixture !== "function") return { status: "missing" };
  const candidates = (matches || []).filter((match) => phaseLabel(match.phase) === stageLabel && matchesFixture(fixture, [match], clubs));
  if (candidates.length > 1) return { status: "ambiguous" };
  if (candidates.length !== 1 || !candidates[0].id) return { status: "missing" };
  const offset = Math.abs(Date.parse(candidates[0].kickoff) - Date.parse(fixture.kickoff));
  return { status: offset <= 5 * 60000 ? "linked" : "time_conflict", id: candidates[0].id };
}
