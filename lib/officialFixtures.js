import { FIFA_U17_FIXTURES_KEY, FIFA_U17_OFFICIAL_SOURCE, FIFA_U17_PUBLIC_SOURCE, FIFA_U17_STAGES, fifaFixtureInMatches, validFifaStage } from "./fifaU17Fixtures";
import { FIFA_U17_COMPETITION_ID } from "./fifaTournamentRoster";
import { phaseLabel } from "./phaseLabels";

// Chaque source doit définir explicitement son édition et ses règles de validation.
// Les noms d'équipes ne suffisent jamais à relier des compétitions différentes.
const SOURCES = {
  [FIFA_U17_OFFICIAL_SOURCE]: {
    settingsKey: FIFA_U17_FIXTURES_KEY, competitionId: FIFA_U17_COMPETITION_ID, season: "2026-2027",
    competitionName: "Coupe du monde U17", competitionPath: "/competitions/mondial-u17?tab=classement",
    sourceName: "FIFA", sourceUrl: FIFA_U17_PUBLIC_SOURCE, stages: FIFA_U17_STAGES,
    validStage: validFifaStage, matchesFixture: fifaFixtureInMatches,
  },
};

export function officialFixturePath(source, id) {
  return `/matchs/officiel/${encodeURIComponent(source)}/${encodeURIComponent(id)}`;
}

export function findOfficialFixture(source, id, settings) {
  const config = SOURCES[source];
  if (!config || !id) return null;
  const snapshot = settings?.[config.settingsKey];
  if (!snapshot?.observedAt) return null;
  const hits = Object.entries(snapshot.stages || {}).flatMap(([stage, fixtures]) =>
    config.validStage(stage, fixtures) ? fixtures.filter((fixture) => String(fixture.id) === String(id)).map((fixture) => ({ fixture, stage })) : []);
  if (hits.length !== 1) return null;
  const { fixture, stage } = hits[0];
  return { ...config, fixture, stageLabel: config.stages[stage].label };
}

// Ne raccorder que si une seule fiche du même tour correspond aux deux équipes
// et à la date. Plusieurs correspondances restent explicitement non résolues.
export function findLinkedMatch(official, matches = [], clubs = {}) {
  if (!official) return { status: "missing" };
  const candidates = matches.filter((match) => phaseLabel(match.phase) === official.stageLabel && official.matchesFixture(official.fixture, [match], clubs));
  if (candidates.length === 1 && candidates[0].id) {
    const offset = Math.abs(Date.parse(candidates[0].kickoff) - Date.parse(official.fixture.kickoff));
    return { status: offset <= 5 * 60000 ? "linked" : "time_conflict", id: candidates[0].id };
  }
  return { status: candidates.length > 1 ? "ambiguous" : "missing" };
}
