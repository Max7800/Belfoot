import { seasonLabel } from "@/modules/football/season";

export const IMPORT_GROUPS = [
  { key: "pro-league", label: "1. Pro League", externalIds: ["144"] },
  { key: "challenger", label: "2. Challenger Pro League", externalIds: ["145"] },
  { key: "croky", label: "3. Croky Cup", externalIds: ["147"] },
  { key: "national", label: "4. Sélections belges", externalIds: [] },
  { key: "international", label: "5. Compétitions internationales", externalIds: [] },
  { key: "europe", label: "6. Coupes d’Europe", externalIds: [] },
  { key: "foreign", label: "7. Compétitions étrangères", externalIds: [] },
];

export const IMPORT_SEASONS = [
  { label: "2024-2025", role: "archive", order: 10 },
  { label: "2025-2026", role: "archive", order: 20 },
  { label: "2026-2027", role: "rollout", order: 30 },
];

export const IMPORT_SCOPES = {
  base: { label: "Archive résultats", description: "Matchs, résultats, clubs et informations de compétition." },
  squads: { label: "Archive enrichie", description: "Ajoute les effectifs, entraîneurs et statistiques de saison." },
  complete: { label: "Saison complète", description: "Ajoute événements, compositions et performances des matchs." },
};

export const DEFAULT_IMPORT_PLAN = {
  version: 4,
  apiBudget: 7500,
  careerReserve: 500,
  liveReserve: 500,
  seasons: IMPORT_SEASONS.map((season) => ({ ...season, enabled: true })),
  competitions: {},
  nationalTeams: {},
};

export function suggestedGroup(competition) {
  const externalId = String(competition?.external_id || "");
  return IMPORT_GROUPS.find((group) => group.externalIds.includes(externalId))?.key
    || (competition?.competition_scope === "europe" ? "europe" : competition?.competition_scope === "international" ? "international" : "foreign");
}

export function defaultCompetitionEstimate(competition, season = null) {
  const externalId = String(competition?.external_id || "");
  const selectedSeason = season ? seasonLabel(season) : null;
  const nationsLeague = externalId === "5" || /nations?\s+league|ligue des nations/i.test(String(competition?.name || ""));
  if (externalId === "144") return { expected_clubs: selectedSeason === "2026-2027" || !selectedSeason ? 18 : 16, expected_matches: 306 };
  if (externalId === "145") {
    if (selectedSeason === "2025-2026") return { expected_clubs: 17, expected_matches: 272 };
    if (selectedSeason === "2026-2027") return { expected_clubs: 15, expected_matches: 210 };
    return { expected_clubs: 16, expected_matches: 240 };
  }
  if (externalId === "147") return { expected_clubs: 64, expected_matches: 63 };
  // FIFA U17 2026 : 48 sélections, 104 rencontres sur tout le tournoi.
  // Les phases à élimination peuvent ne pas encore être disponibles chez l'API.
  if (externalId === "587" && selectedSeason === "2026-2027") return { expected_clubs: 48, expected_matches: 104 };
  // Ce n'est pas un championnat à 20 clubs : l'ancien repli 20/380 empêchait
  // de valider une Nations League dont le calendrier provider est complet.
  if (nationsLeague) return { expected_clubs: 54, expected_matches: 156 };
  if (competition?.competition_scope === "europe") return { expected_clubs: 36, expected_matches: 189 };
  return { expected_clubs: 20, expected_matches: 380 };
}

function nonNegative(value, fallback) {
  if (value === null || value === undefined || value === "") return Math.max(0, Number(fallback) || 0);
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : Math.max(0, Number(fallback) || 0);
}

export function resolveCompetitionSeasonEstimate(competition, config = {}, season, planVersion = 4) {
  const target = config?.seasons?.[season] || {};
  const fallback = defaultCompetitionEstimate(competition, season);
  const knownVariableFormat = ["144", "145"].includes(String(competition?.external_id || ""));
  const staleNationsLeagueDefault = (String(competition?.external_id || "") === "5" || /nations?\s+league|ligue des nations/i.test(String(competition?.name || "")))
    && Number(target.expected_clubs) === 20 && Number(target.expected_matches) === 380;
  const staleU17Default = String(competition?.external_id || "") === "587" && season === "2026-2027"
    && Number(target.expected_clubs) === 20 && Number(target.expected_matches) === 380;
  // Une saison peut appartenir à un ancien doublon provider, volontairement
  // masqué dans le plan. Dans ce cas config vaut null : l'audit doit rester
  // lisible et reprendre les estimations sûres, jamais faire tomber le plan.
  const legacyClubs = planVersion < 4 && knownVariableFormat ? fallback.expected_clubs : config?.expected_clubs;
  const legacyMatches = planVersion < 4 && knownVariableFormat ? fallback.expected_matches : config?.expected_matches;
  return {
    expected_clubs: staleNationsLeagueDefault || staleU17Default ? fallback.expected_clubs : nonNegative(target.expected_clubs, nonNegative(legacyClubs, fallback.expected_clubs)),
    expected_matches: staleNationsLeagueDefault || staleU17Default ? fallback.expected_matches : nonNegative(target.expected_matches, nonNegative(legacyMatches, fallback.expected_matches)),
  };
}

// Saison ajoutée depuis l'administration (au-delà d'IMPORT_SEASONS) : libellé
// canonique « AAAA-AAAA+1 » uniquement (jamais l'année civile par défaut de
// seasonLabel), pour que les années suivantes ne demandent aucune modification
// du code. Une saison ajoutée reste désactivée partout tant qu'elle n'est pas
// explicitement activée : aucun import ni budget inattendu.
export const ADDED_SEASON_ROLE = "added";

export function isImportSeasonLabel(label) {
  const match = /^(\d{4})-(\d{4})$/.exec(String(label || "").trim());
  return Boolean(match) && Number(match[2]) === Number(match[1]) + 1 && Number(match[1]) >= 1990 && Number(match[1]) <= 2100;
}

const BASE_SEASON_LABELS = new Set(IMPORT_SEASONS.map((season) => season.label));

function normalizedSeasons(value) {
  const stored = Array.isArray(value?.seasons) ? value.seasons : [];
  const base = IMPORT_SEASONS.map((fallback) => {
    const configured = stored.find((season) => seasonLabel(season.label) === fallback.label);
    return { ...fallback, ...(configured || {}), label: fallback.label, enabled: stored.length ? configured?.enabled !== false : true };
  });
  const added = new Map();
  for (const season of stored) {
    const label = String(season?.label || "").trim();
    if (!isImportSeasonLabel(label) || BASE_SEASON_LABELS.has(label) || added.has(label)) continue;
    added.set(label, { label, role: ADDED_SEASON_ROLE, order: 100 + Number(label.slice(0, 4)), enabled: season.enabled === true });
  }
  return [...base, ...[...added.values()].sort((a, b) => a.label.localeCompare(b.label))];
}

// Saisons du plan (base + ajoutées), pour l'hydratation des cibles.
function planSeasons(options = {}) {
  return Array.isArray(options.seasons) && options.seasons.length ? options.seasons : IMPORT_SEASONS;
}

// Ajoute une saison au plan, désactivée partout (plan global, compétitions,
// sélections). Retourne { plan } ou { error } ; rien n'est enregistré ici.
export function addImportSeason(plan, label) {
  const value = String(label || "").trim();
  if (!isImportSeasonLabel(value)) return { error: "Libellé attendu : AAAA-AAAA (années consécutives), par exemple 2027-2028." };
  if ((plan?.seasons || []).some((season) => season.label === value)) return { error: `La saison ${value} figure déjà dans le plan.` };
  const target = (config) => ({ ...config, seasons: { ...(config?.seasons || {}), [value]: { enabled: false, scope: "base", expected_clubs: nonNegative(config?.expected_clubs, 0), expected_matches: nonNegative(config?.expected_matches, 0) } } });
  return { plan: {
    ...plan,
    seasons: [...(plan?.seasons || []), { label: value, role: ADDED_SEASON_ROLE, order: 100 + Number(value.slice(0, 4)), enabled: false }],
    competitions: Object.fromEntries(Object.entries(plan?.competitions || {}).map(([id, config]) => [id, target(config)])),
    nationalTeams: Object.fromEntries(Object.entries(plan?.nationalTeams || {}).map(([id, config]) => [id, target(config)])),
  } };
}

// Retire une saison AJOUTÉE (jamais une saison de base) du plan et des cibles.
export function removeImportSeason(plan, label) {
  const season = (plan?.seasons || []).find((item) => item.label === label);
  if (!season || season.role !== ADDED_SEASON_ROLE) return { error: "Seules les saisons ajoutées peuvent être retirées du plan." };
  const strip = (config) => { const seasons = { ...(config?.seasons || {}) }; delete seasons[label]; return { ...config, seasons }; };
  return { plan: {
    ...plan,
    seasons: plan.seasons.filter((item) => item.label !== label),
    competitions: Object.fromEntries(Object.entries(plan.competitions || {}).map(([id, config]) => [id, strip(config)])),
    nationalTeams: Object.fromEntries(Object.entries(plan.nationalTeams || {}).map(([id, config]) => [id, strip(config)])),
  } };
}

export function normalizeImportPlan(value = {}) {
  const multiSeason = Array.isArray(value.seasons);
  return {
    version: multiSeason ? Math.max(2, Number(value.version) || 2) : Number(value.version) || 1,
    apiBudget: Math.max(1, Number(value.apiBudget) || DEFAULT_IMPORT_PLAN.apiBudget),
    careerReserve: Math.max(0, Number(value.careerReserve) || 0),
    liveReserve: Math.max(0, Number(value.liveReserve) || 0),
    seasons: normalizedSeasons(value),
    competitions: value.competitions && typeof value.competitions === "object" ? value.competitions : {},
    nationalTeams: value.nationalTeams && typeof value.nationalTeams === "object" ? value.nationalTeams : {},
    legacySeason: value.season || "2026-2027",
  };
}

export function hydrateCompetitionConfig(competition, stored = {}, index = 0, options = {}) {
  const group = stored.group || suggestedGroup(competition);
  const enabledByDefault = ["pro-league", "challenger", "croky"].includes(group);
  const estimate = defaultCompetitionEstimate(competition);
  const storedSeasons = stored.seasons && typeof stored.seasons === "object" ? stored.seasons : {};
  return {
    // Réglages du renouvellement automatique conservés tels quels (avant, un
    // enregistrement depuis le panneau effaçait auto_rollover: false).
    ...(stored.watch === true ? { watch: true } : {}),
    ...(stored.auto_rollover === false ? { auto_rollover: false } : {}),
    ...(typeof stored.auto_publish === "boolean" ? { auto_publish: stored.auto_publish } : {}),
    ...(IMPORT_SCOPES[stored.watch_scope] && stored.watch_scope !== "base" ? { watch_scope: stored.watch_scope } : {}),
    enabled: stored.enabled ?? enabledByDefault,
    group,
    order: Number(stored.order) || (index + 1) * 10,
    expected_clubs: Math.max(0, Number(stored.expected_clubs) || estimate.expected_clubs),
    expected_matches: Math.max(0, Number(stored.expected_matches) || estimate.expected_matches),
    seasons: Object.fromEntries(planSeasons(options).map((season) => {
      const seasonEstimate = defaultCompetitionEstimate(competition, season.label);
      const rawTarget = storedSeasons[season.label] || {};
      // Corrige aussi l'affichage du plan pour éviter qu'il montre 20/380
      // alors que les contrôles de saison utilisent déjà 48/104.
      const obsoleteU17 = String(competition?.external_id || "") === "587" && season.label === "2026-2027"
        && Number(rawTarget.expected_clubs) === 20 && Number(rawTarget.expected_matches) === 380;
      const storedTarget = obsoleteU17 ? { ...rawTarget, ...seasonEstimate } : rawTarget;
      if (season.role === ADDED_SEASON_ROLE) return [season.label, {
        enabled: storedTarget.enabled === true,
        scope: IMPORT_SCOPES[storedTarget.scope] ? storedTarget.scope : "base",
        expected_clubs: nonNegative(storedTarget.expected_clubs, nonNegative(stored.expected_clubs, seasonEstimate.expected_clubs)),
        expected_matches: nonNegative(storedTarget.expected_matches, nonNegative(stored.expected_matches, seasonEstimate.expected_matches)),
      }];
      return [season.label, {
        enabled: storedTarget.enabled ?? (stored.enabled ?? enabledByDefault),
        scope: options.resetArchiveScopes && season.role === "archive"
          ? "squads"
          : IMPORT_SCOPES[storedTarget.scope]
            ? storedTarget.scope
            : season.role === "archive" ? "squads" : "complete",
        expected_clubs: nonNegative(storedTarget.expected_clubs, options.resetSeasonEstimates ? seasonEstimate.expected_clubs : nonNegative(stored.expected_clubs, seasonEstimate.expected_clubs)),
        expected_matches: nonNegative(storedTarget.expected_matches, options.resetSeasonEstimates ? seasonEstimate.expected_matches : nonNegative(stored.expected_matches, seasonEstimate.expected_matches)),
      }];
    })),
  };
}

export function hydrateNationalConfig(stored = {}, index = 0, options = {}) {
  const storedSeasons = stored.seasons && typeof stored.seasons === "object" ? stored.seasons : {};
  return {
    enabled: stored.enabled ?? true,
    order: Number(stored.order) || (index + 1) * 10,
    expected_matches: Math.max(0, Number(stored.expected_matches) || 12),
    seasons: Object.fromEntries(planSeasons(options).map((season) => [season.label, season.role === ADDED_SEASON_ROLE ? {
      enabled: storedSeasons[season.label]?.enabled === true,
      scope: IMPORT_SCOPES[storedSeasons[season.label]?.scope] ? storedSeasons[season.label].scope : "base",
      expected_matches: nonNegative(storedSeasons[season.label]?.expected_matches, stored.expected_matches || 12),
    } : {
      enabled: storedSeasons[season.label]?.enabled ?? (stored.enabled ?? true),
      scope: options.resetArchiveScopes && season.role === "archive"
        ? "squads"
        : IMPORT_SCOPES[storedSeasons[season.label]?.scope]
          ? storedSeasons[season.label].scope
          : season.role === "archive" ? "squads" : "complete",
      expected_matches: nonNegative(storedSeasons[season.label]?.expected_matches, stored.expected_matches || 12),
    }])),
  };
}

export function estimateCompetitionSeason(config, season) {
  const target = config?.seasons?.[season];
  if (!config?.enabled || !target?.enabled) return 0;
  const clubs = nonNegative(target.expected_clubs, config.expected_clubs);
  const matches = nonNegative(target.expected_matches, config.expected_matches);
  if (target.scope === "base") return 4;
  if (target.scope === "squads") return 4 + clubs * 4;
  return 4 + clubs * 4 + matches * 3;
}

export function estimateNationalSeason(config, season) {
  const target = config?.seasons?.[season];
  if (!config?.enabled || !target?.enabled) return 0;
  if (target.scope !== "complete") return 3;
  return 3 + nonNegative(target.expected_matches, config.expected_matches) * 2;
}

export function importPlanEstimate(plan) {
  const normalized = normalizeImportPlan(plan);
  const bySeason = Object.fromEntries(normalized.seasons.map((season) => [season.label, 0]));
  for (const config of Object.values(normalized.competitions)) {
    for (const season of normalized.seasons) bySeason[season.label] += estimateCompetitionSeason(config, season.label);
  }
  for (const config of Object.values(normalized.nationalTeams)) {
    for (const season of normalized.seasons) bySeason[season.label] += estimateNationalSeason(config, season.label);
  }
  const imports = Object.values(bySeason).reduce((sum, value) => sum + value, 0);
  const reserved = normalized.careerReserve + normalized.liveReserve;
  const usableDaily = Math.max(0, normalized.apiBudget - reserved);
  const estimatedDays = imports === 0 ? 0 : usableDaily > 0 ? Math.ceil(imports / usableDaily) : null;
  return { bySeason, imports, reserved, usableDaily, estimatedDays };
}

export function orderedImportTargets(plan, competitions = [], nationalTeams = [], selectedSeason = null) {
  const normalized = normalizeImportPlan(plan);
  const seasons = selectedSeason ? normalized.seasons.filter((season) => season.label === seasonLabel(selectedSeason)) : normalized.seasons;
  const targets = [];
  for (const season of seasons.filter((item) => item.enabled)) {
    for (const competition of competitions) {
      const config = normalized.competitions[competition.id];
      if (!config?.enabled || !config.seasons?.[season.label]?.enabled) continue;
      targets.push({ type: "competition", id: competition.id, label: competition.name, season: season.label, scope: config.seasons[season.label].scope, group: config.group || suggestedGroup(competition), order: Number(config.order) || 999 });
    }
    for (const team of nationalTeams) {
      const externalId = String(team.external_id || "");
      const config = normalized.nationalTeams[externalId];
      if (!config?.enabled || !config.seasons?.[season.label]?.enabled) continue;
      targets.push({ type: "national-team", id: externalId, label: team.name, season: season.label, scope: config.seasons[season.label].scope, group: "national", order: Number(config.order) || 999 });
    }
  }
  const groupOrder = Object.fromEntries(IMPORT_GROUPS.map((group, index) => [group.key, index]));
  const seasonOrder = Object.fromEntries(normalized.seasons.map((season, index) => [season.label, index]));
  return targets.sort((a, b) => (seasonOrder[a.season] ?? 99) - (seasonOrder[b.season] ?? 99) || (groupOrder[a.group] ?? 99) - (groupOrder[b.group] ?? 99) || a.order - b.order || a.label.localeCompare(b.label));
}

export function importPlanSchedule(plan, competitions = [], nationalTeams = []) {
  const normalized = normalizeImportPlan(plan);
  const capacity = Math.max(0, normalized.apiBudget - normalized.careerReserve - normalized.liveReserve);
  const targets = orderedImportTargets(normalized, competitions, nationalTeams).map((target) => {
    const config = target.type === "competition" ? normalized.competitions[target.id] : normalized.nationalTeams[target.id];
    const cost = target.type === "competition"
      ? estimateCompetitionSeason(config, target.season)
      : estimateNationalSeason(config, target.season);
    return { ...target, cost };
  });
  const days = [];
  for (const target of targets) {
    let day = days.at(-1);
    if (!day || (day.cost > 0 && day.cost + target.cost > capacity)) {
      day = { day: days.length + 1, cost: 0, targets: [] };
      days.push(day);
    }
    day.targets.push(target);
    day.cost += target.cost;
  }
  return { capacity, days, oversized: targets.filter((target) => target.cost > capacity) };
}

export async function assertImportTargetAllowed(db, key, ctx, catalogEntry = {}, options = {}) {
  if (catalogEntry.target === "competition" && !ctx.competitionId && !ctx.globalScope) throw new Error("Choisis une compétition : les imports globaux sont désactivés pour protéger le quota.");
  if (catalogEntry.target === "national" && !ctx.teamExternalId) throw new Error("Renseigne la sélection ciblée : les imports nationaux globaux sont désactivés.");
  // Lecture seule (aucun import) : la whitelist d'import ne s'applique pas, la
  // compétition reste obligatoire (contrôle ci-dessus) et le budget strict.
  if (key === "football.find-national-teams" || key === "football.league-check" || key === "football.fixture-check") return;
  // Renouvellement de campagne : il autorise lui-même la nouvelle saison pour
  // CETTE compétition, à condition qu'elle soit déjà autorisée dans le plan.
  if (key === "football.campaign-rollover") {
    const { data, error } = await db.from("site_settings").select("data").eq("id", 1).maybeSingle();
    if (error) throw new Error(`Impossible de lire le plan d'import : ${error.message}`);
    if (!data?.data?.football_import_plan?.competitions?.[String(ctx.competitionId)]?.enabled) throw new Error("Cette compétition n'est pas autorisée dans le plan d'import : renouvellement automatique impossible.");
    return;
  }
  // Les pipelines « monde » (globalScope) parcourent TOUTES les compétitions, chacune
  // avec sa propre saison : la whitelist saison-par-compétition ne s'applique pas ici.
  // Le quota reste protégé par le budget strict + la reprise automatique du pipeline.
  if (ctx.globalScope) return;

  let planInput = options.planSnapshot;
  if (!Object.hasOwn(options, "planSnapshot")) {
    const { data, error } = await db.from("site_settings").select("data").eq("id", 1).maybeSingle();
    if (error) throw new Error(`Impossible de lire le plan d'import : ${error.message}`);
    planInput = data?.data?.football_import_plan;
  }
  const plan = normalizeImportPlan(planInput);
  const requestedSeason = seasonLabel(ctx.season);

  // Amorçage d'une sélection pas encore suivie : le sync « fiche » (football.national-team,
  // 3 appels) sert justement à la découvrir et la marquer suivie — elle n'est donc pas
  // encore dans le plan. On l'autorise pour amorcer ; une fois suivie et le plan
  // enregistré, ses saisons sont gérées normalement par la whitelist.
  if (key === "football.national-team" && catalogEntry.target === "national" && !plan.nationalTeams[String(ctx.teamExternalId)]) return;

  // Compatibilité avec le plan 2026 à saison unique jusqu'au premier
  // enregistrement volontaire de la nouvelle version multi-saisons.
  if (plan.version < 2) {
    if (Number(requestedSeason.slice(0, 4)) < 2026) return;
    if (seasonLabel(plan.legacySeason) !== requestedSeason) throw new Error(`Le plan autorisé concerne ${plan.legacySeason}, pas ${requestedSeason}.`);
    if (catalogEntry.target === "competition" && !plan.competitions[String(ctx.competitionId)]?.enabled) throw new Error("Cette compétition n'est pas autorisée dans la whitelist 2026.");
    if (catalogEntry.target === "national" && !plan.nationalTeams[String(ctx.teamExternalId)]?.enabled) throw new Error("Cette sélection n'est pas autorisée dans la whitelist 2026.");
    return;
  }

  const seasonConfig = plan.seasons.find((season) => season.label === requestedSeason);
  if (!seasonConfig?.enabled) throw new Error(`La saison ${requestedSeason} n'est pas autorisée dans le plan d'import.`);
  const scopeLevel = { base: 0, squads: 1, complete: 2 };
  const requiredLevel = ["football.events", "football.lineups"].includes(key) ? 2
    : ["football.squads", "football.coaches", "football.club-sync", "football.team-test", "football.discover-belgians", "football.track-belgians", "football.player-careers", "football.division-history", "football.resolve-national-clubs"].includes(key) ? 1
      : 0;
  if (catalogEntry.target === "competition") {
    const config = plan.competitions[String(ctx.competitionId)];
    if (!config?.enabled || !config.seasons?.[requestedSeason]?.enabled) throw new Error(`Cette compétition n'est pas autorisée pour ${requestedSeason}.`);
    const configuredScope = config.seasons[requestedSeason].scope || "base";
    if ((scopeLevel[configuredScope] ?? 0) < requiredLevel) throw new Error(`Le niveau « ${IMPORT_SCOPES[configuredScope]?.label || configuredScope} » n'autorise pas ce job pour ${requestedSeason}.`);
  }
  if (catalogEntry.target === "national") {
    const config = plan.nationalTeams[String(ctx.teamExternalId)];
    if (!config?.enabled || !config.seasons?.[requestedSeason]?.enabled) throw new Error(`Cette sélection n'est pas autorisée pour ${requestedSeason}.`);
    const configuredScope = config.seasons[requestedSeason].scope || "base";
    if ((scopeLevel[configuredScope] ?? 0) < requiredLevel) throw new Error(`Le niveau « ${IMPORT_SCOPES[configuredScope]?.label || configuredScope} » n'autorise pas ce job pour ${requestedSeason}.`);
  }
}

// Saisons proposées par le panneau Jobs : saisons du plan d'import (de base et
// ajoutées, ex. 2027-2028), saisons déjà en base pour la compétition choisie
// et saison sélectionnée. Plus de liste figée : une saison ajoutée au plan est
// proposée même si elle n'existe pas encore en base (le job la crée).
export function jobSeasonOptions({ plan = null, availableSeasons = [], competitionId = null, selected = null } = {}) {
  const planLabels = normalizeImportPlan(plan || {}).seasons.map((season) => season.label);
  const own = availableSeasons.filter((item) => !competitionId || String(item.competition_id) === String(competitionId)).map((item) => item.label);
  return [...new Set([...planLabels, ...own, selected].filter(Boolean))].sort((a, b) => String(b).localeCompare(String(a)));
}
