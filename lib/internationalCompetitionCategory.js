import { competitionActivity } from "./homeCompetitionPriority";
import { seasonScopedMatches, sortPublicSeasons } from "./publicSeasons";

// Les compétitions internationales de qualification peuvent venir de plusieurs
// fournisseurs et porter un nom français ou anglais.
export function isInternationalQualification(competition = {}) {
  const values = [competition.name, competition.slug, competition.ext?.providerName, competition.ext?.type];
  return values.some((value) => /(?:^|[^a-z])qualif(?:ication|ications|ying|iers|ier)?(?:[^a-z]|$)/i.test(String(value || "")));
}

export function matchesInternationalFilter(competition, filter = "all") {
  if (filter === "all") return true;
  if (filter === "qualifications") return isInternationalQualification(competition);
  const text = [competition?.name, competition?.slug, competition?.ext?.providerName]
    .map((value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-_]/g, " ")).join(" ");
  if (filter === "euro") return /\beuro\b|\beuro(?:pean|pe)?\b|\buefa u\d+ championship\b/.test(text);
  if (filter === "world") return /\bcoupe du monde\b|\bworld cup\b/.test(text);
  if (filter === "nations") return /\bligue des nations\b|\bnations? league\b/.test(text);
  return false;
}

// Toutes les compétitions restent visibles ; seules celles qui ont une activité
// récente ou imminente sont mises en avant. Les brouillons ne servent jamais au tri.
export function sortInternationalCompetitions(competitions = [], matches = [], seasons = [], now = Date.now()) {
  const matchMap = new Map(), seasonMap = new Map();
  for (const match of matches) { if (!matchMap.has(match.competition_id)) matchMap.set(match.competition_id, []); matchMap.get(match.competition_id).push(match); }
  for (const season of seasons) { if (!seasonMap.has(season.competition_id)) seasonMap.set(season.competition_id, []); seasonMap.get(season.competition_id).push(season); }
  return competitions.map((competition, index) => {
    const ownSeasons = seasonMap.get(competition.id) || [];
    const active = sortPublicSeasons(ownSeasons)[0];
    const scoped = seasonScopedMatches(ownSeasons, matchMap.get(competition.id) || [], active?.id);
    return { competition, index, activity: competitionActivity(scoped, now) };
  }).sort((a, b) => Number(Boolean(b.activity)) - Number(Boolean(a.activity))
    || (b.activity?.live || 0) - (a.activity?.live || 0)
    || (a.activity?.distance ?? Infinity) - (b.activity?.distance ?? Infinity)
    || (b.activity?.future || 0) - (a.activity?.future || 0)
    || a.index - b.index).map((item) => item.competition);
}
