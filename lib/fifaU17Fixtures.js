import { frenchNationName } from "./frenchNations";
import { matchOfficialFixture } from "./officialFixtureMatching";

export const FIFA_U17_FIXTURES_KEY = "football_fifa_u17_2026_fixtures";
export const FIFA_U17_FIXTURES_URL = "https://api.fifa.com/api/v3/calendar/matches?language=en&count=500&idCompetition=102&idSeason=292937";
export const FIFA_U17_PUBLIC_SOURCE = "https://www.fifa.com/en/tournaments/mens/u17worldcup/qatar-2026/scores-fixtures";
export const FIFA_U17_OFFICIAL_SOURCE = "fifa-u17-2026";
export const FIFA_U17_STAGES = {
  "292957": { label: "16es de finale", count: 16 },
  "292952": { label: "8es de finale", count: 8 },
  "292953": { label: "Quarts de finale", count: 4 },
  "292954": { label: "Demi-finales", count: 2 },
  "292955": { label: "Match pour la 3e place", count: 1 },
  "292956": { label: "Finale", count: 1 },
};
const normalize = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bu\s*-?\s*17\b/g, "").replace(/[^a-z0-9]+/g, "");
function key(name) {
  const plain = String(name || "").replace(/\s+U\s*-?\s*17$/i, "");
  const alias = { "Côte d'Ivoire": "Ivory Coast", "Côte d’Ivoire": "Ivory Coast", "Republic of Ireland": "Ireland", "Korea Republic": "South Korea" };
  return normalize(frenchNationName(alias[plain] || plain));
}
export function fifaFixtureInMatches(fixture, matches = [], clubs = {}) {
  const names = [key(fixture.home.name), key(fixture.away.name)].sort();
  return matches.some((match) => {
    const home = clubs[match.home_club_id]?.name, away = clubs[match.away_club_id]?.name;
    const time = Date.parse(match.kickoff), official = Date.parse(fixture.kickoff);
    if (!home || !away || !Number.isFinite(time) || !Number.isFinite(official) || Math.abs(time - official) > 48 * 3600000) return false;
    const actual = [key(home), key(away)].sort();
    return actual[0] === names[0] && actual[1] === names[1];
  });
}
export function validFifaStage(stage, fixtures) {
  const info = FIFA_U17_STAGES[stage];
  if (!info || !Array.isArray(fixtures) || fixtures.length !== info.count) return false;
  const teamIds = [], matchIds = [];
  for (const item of fixtures) {
    if (!item?.id || !item.home?.id || !item.away?.id || !item.home?.name || !item.away?.name || !Number.isFinite(Date.parse(item.kickoff))) return false;
    matchIds.push(item.id); teamIds.push(item.home.id, item.away.id);
  }
  return new Set(matchIds).size === fixtures.length && new Set(teamIds).size === fixtures.length * 2;
}

export function fifaFixtureLink(fixture, stage, matches, clubs) {
  return matchOfficialFixture(fixture, FIFA_U17_STAGES[stage]?.label, matches, clubs, fifaFixtureInMatches);
}

// La source FIFA peut publier les horaires définitifs avant le fournisseur de
// matchs. Sur la page de compétition seulement, appliquer ces horaires aux
// rencontres futures identifiées sans ambiguïté ; les scores restent intacts.
export function withFifaU17Kickoffs(matches = [], clubs = {}, snapshot) {
  if (!snapshot?.observedAt) return matches;
  const fixtures = Object.entries(snapshot.stages || {}).flatMap(([stage, rows]) => validFifaStage(stage, rows) ? rows.map((fixture) => ({ fixture, stage })) : []);
  const byMatch = new Map();
  for (const { fixture, stage } of fixtures) {
    const link = fifaFixtureLink(fixture, stage, matches, clubs);
    if (link.status !== "linked" && link.status !== "time_conflict") continue;
    const found = byMatch.get(link.id) || [];
    found.push(fixture);
    byMatch.set(link.id, found);
  }
  return matches.map((match) => {
    if (match.status !== "scheduled" || !match.id) return match;
    const candidates = byMatch.get(match.id) || [];
    if (candidates.length !== 1 || Date.parse(candidates[0].kickoff) === Date.parse(match.kickoff)) return match;
    return { ...match, kickoff: candidates[0].kickoff };
  });
}

const BRACKET_PHASES = {
  "292957": "Round of 32", "292952": "Round of 16", "292953": "Quarter-finals",
  "292954": "Semi-finals", "292956": "Final",
};

// Complète uniquement le tableau visuel avec les affiches officielles non
// encore importées. Aucun match fictif n'est écrit en base ni lié à une fiche.
export function fifaU17BracketExtras(matches = [], clubs = {}, snapshot) {
  const extraClubs = {};
  const extraMatches = [];
  if (!snapshot?.observedAt) return { matches: extraMatches, clubs: extraClubs };
  const byName = new Map();
  for (const [id, club] of Object.entries(clubs)) {
    const name = key(club?.name);
    if (!name) continue;
    const ids = byName.get(name) || [];
    ids.push(id); byName.set(name, ids);
  }
  const teamId = (team) => {
    const ids = byName.get(key(team.name)) || [];
    if (ids.length === 1) return ids[0];
    const id = `fifa-u17-team:${team.id}`;
    extraClubs[id] = { name: `${frenchNationName(team.name)} U17` };
    return id;
  };
  for (const [stage, fixtures] of Object.entries(snapshot.stages || {})) {
    if (!BRACKET_PHASES[stage] || !validFifaStage(stage, fixtures)) continue;
    for (const fixture of fixtures) {
      const link = fifaFixtureLink(fixture, stage, matches, clubs);
      if (link.status === "linked" || link.status === "time_conflict") continue;
      extraMatches.push({ id: `fifa-u17-match:${fixture.id}`, phase: BRACKET_PHASES[stage], kickoff: fixture.kickoff,
        home_club_id: teamId(fixture.home), away_club_id: teamId(fixture.away), status: "scheduled", officialFixture: true,
        officialSource: FIFA_U17_OFFICIAL_SOURCE, officialId: fixture.id });
    }
  }
  return { matches: extraMatches, clubs: extraClubs };
}
