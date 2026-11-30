// Catalogue des jobs : label + estimation de coût + GROUPE + dépendances.
// Les groupes rangent l'admin ; `requires` = jobs à lancer avant (indicatif) ;
// les pipelines enchaînent plusieurs jobs dans le bon ordre, budget partagé.

export const JOB_GROUPS = {
  base: { label: "Import de base", order: 0 },
  belges: { label: "Belges & sélections", order: 1 },
  direct: { label: "Direct", order: 2 },
};

export const JOB_CATALOG = {
  "football.sync": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "🔄 Synchroniser (import complet)", group: "base", target: "competition",
    requiresMigrations: [{ module: "football", version: "0023_season_safe_sync" }],
    estimate: ({ competitionCount }) => `environ ${Math.max(1, competitionCount) * 4} appels (matchs, clubs, infos ligue, classements)`,
  },
  "football.squads": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "👥 Effectifs (joueurs)", group: "base", target: "competition", requires: ["football.sync"],
    requiresMigrations: [{ module: "football", version: "0024_player_team_seasons" }],
    estimate: () => "jusqu’à 4 appels par club pour la saison actuelle",
  },
  "football.events": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "⚽ Événements de match", group: "base", target: "competition", requires: ["football.sync"],
    requiresMigrations: [{ module: "football", version: "0034_match_sync_state" }],
    estimate: ({ matchCap }) => `jusqu’à ${matchCap} appel(s)`,
  },
  "football.coaches": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "🧑‍🏫 Entraîneurs", group: "base", target: "competition", requires: ["football.sync"],
    estimate: () => "environ 1 appel par club",
  },
  "football.transfers": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "🔁 Transferts & mercato", group: "base", target: "competition", requires: ["football.sync"],
    requiresMigrations: [{ module: "football", version: "0037_player_transfers" }],
    estimate: () => "1 appel par club, avec reprise par lots",
  },
  "football.lineups": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "📋 Compositions & statistiques", group: "base", target: "competition", requires: ["football.sync"],
    requiresMigrations: [
      { module: "football", version: "0033_history_foundations" },
      { module: "football", version: "0034_match_sync_state" },
      { module: "football", version: "0035_match_team_stats" },
      { module: "football", version: "0045_partial_team_stats" },
    ],
    estimate: ({ matchCap }) => `jusqu’à ${matchCap * 3} appels`,
  },
  "football.team-test": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "🧪 Importer l’équipe test", group: "base", target: "competition",
    requiresMigrations: [{ module: "football", version: "0024_player_team_seasons" }],
    estimate: () => "jusqu’à 5 appels",
  },
  "football.discover-belgians": {
    // Périmètres acceptés (lib/jobScope.js). Plus de périmètre global depuis le 30/10/2026 :
    // la découverte « monde » est remplacée par le balayage des championnats (scan-leagues).
    scopes: ["competition"],
    label: "🔎 Découvrir les Belges", group: "belges", target: "competition",
    requiresMigrations: [{ module: "football", version: "0024_player_team_seasons" }],
    estimate: () => "jusqu’à 3 appels par club",
  },
  "football.abroad-follow": {
    // Périmètres acceptés (lib/jobScope.js) : tâche planifiée uniquement (global).
    scopes: ["global"],
    label: "🌍 Suivi des Belges à l'étranger", group: "belges", target: "global",
    requiresMigrations: [{ module: "football", version: "0040_player_history_work" }, { module: "football", version: "0045_partial_team_stats" }],
    estimate: () => "jusqu'à 12 appels par passage",
  },
  "football.belgian-season-stats": {
    // Périmètres acceptés (lib/jobScope.js) : uniquement le pipeline global.
    scopes: ["global"],
    label: "📊 Saisons passées des Belges", group: "belges", target: "global",
    requiresMigrations: [{ module: "football", version: "0033_history_foundations" }, { module: "football", version: "0040_player_history_work" }],
    estimate: () => "1 appel par joueur et par saison passée de son parcours (5 saisons au plus)",
  },
  "football.scan-belgians": {
    // Périmètres acceptés (lib/jobScope.js) : uniquement le pipeline global.
    scopes: ["global"],
    label: "🇧🇪 Balayer les championnats", group: "belges", target: "global",
    estimate: () => "1 appel par page de 20 joueurs (~30 pages par championnat)",
  },
  "football.track-belgians": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "📊 MAJ Belges suivis", group: "belges", target: "competition", requires: ["football.discover-belgians"],
    requiresMigrations: [{ module: "football", version: "0024_player_team_seasons" }],
    estimate: () => "environ 1 appel par joueur suivi",
  },
  "football.player-careers": {
    // Périmètres acceptés (lib/jobScope.js) ; global = pipeline « Parcours des Belges à l’étranger ».
    scopes: ["competition", "global"],
    label: "🧭 Historiques de carrière", group: "belges", target: "competition", requires: ["football.discover-belgians"],
    requiresMigrations: [{ module: "football", version: "0033_history_foundations" }, { module: "football", version: "0040_player_history_work" }],
    estimate: ({ batchSize }) => `jusqu’à ${batchSize || 5} appel(s), un par joueur du lot`,
  },
  "football.division-history": {
    scopes: ["competition"],
    label: "🧭 Historiques Pro League", group: "belges", target: "competition",
    requiresMigrations: [{ module: "football", version: "0024_player_team_seasons" }, { module: "football", version: "0033_history_foundations" }, { module: "football", version: "0040_player_history_work" }],
    estimate: () => "Budget strict : parcours et cinq saisons précédentes, avec reprise",
  },
  "football.league-check": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "🩺 Vérifier la compétition (lecture API)", group: "base", target: "competition",
    estimate: () => "2 appels au plus (saisons de la ligue + classement de la saison choisie), aucune écriture sportive",
  },
  "football.fixture-check": {
    scopes: ["competition"],
    label: "🔎 Comparer les matchs du fournisseur", group: "base", target: "competition",
    estimate: () => "1 appel API au plus, une saison et une compétition ; aucune écriture sportive",
  },
  "football.club-sync": {
    // Périmètres acceptés (lib/jobScope.js) : la compétition de référence du club.
    scopes: ["competition"],
    label: "🏟️ Synchroniser ce club", group: "base", target: "competition",
    requiresMigrations: [{ module: "football", version: "0024_player_team_seasons" }],
    estimate: () => "jusqu’à 9 appels : matchs de la compétition (≈4), effectif du club (≤4), entraîneur (1)",
  },
  "football.campaign-rollover": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition"],
    label: "🔁 Préparer la nouvelle campagne", group: "base", target: "competition",
    requiresMigrations: [{ module: "football", version: "0023_season_safe_sync" }],
    estimate: () => "1 appel (saisons de la ligue), puis ~4 si une nouvelle campagne est à importer",
  },
  "football.find-national-teams": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["none"],
    label: "🔎 Trouver les sélections belges", group: "belges",
    requiresMigrations: [{ module: "football", version: "0028_followed_national_teams" }],
    estimate: () => "1 appel de recherche, sans écriture sportive",
  },
  "football.national-team": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["national"],
    label: "🇧🇪 Synchroniser une sélection", group: "belges", target: "national",
    requiresMigrations: [{ module: "football", version: "0028_followed_national_teams" }, { module: "football", version: "0036_competition_scope" }, { module: "football", version: "0038_player_national_team" }],
    estimate: () => "4 appels : fiche équipe, matchs (saison courante + précédente) et effectif actuel",
  },
  "football.resolve-national-clubs": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["national"],
    label: "🌍 Compléter les clubs des internationaux", group: "belges", target: "national", requires: ["football.national-team"],
    requiresMigrations: [{ module: "football", version: "0028_followed_national_teams" }],
    estimate: ({ matchCap }) => `jusqu’à ${matchCap} appel(s), un par joueur sans club`,
  },
  "football.live-sync": {
    // Périmètres acceptés (lib/jobScope.js).
    scopes: ["competition", "live"],
    label: "🔴 Direct (scores + événements)", group: "direct",
    requiresMigrations: [
      { module: "football", version: "0026_match_center_live" },
      { module: "football", version: "0034_match_sync_state" },
    ],
    estimate: ({ competitionCount, matchCap }) => `jusqu’à ${Math.max(1, competitionCount) + matchCap} appel(s) : journée + événements live`,
  },
};

// Pipelines : séquences ordonnées lancées en un clic (budget partagé, stop si erreur).
export const JOB_PIPELINES = [
  { key: "weekly", label: "🗓️ MAJ hebdomadaire", jobs: ["football.sync", "football.lineups", "football.track-belgians"], description: "Résultats + compos + statistiques + Belges suivis." },
  { key: "matchday", label: "📅 Préparer une journée", jobs: ["football.sync", "football.lineups"], description: "Résultats, compositions et statistiques des matchs plafonnés." },
  { key: "setup", label: "🏗️ Mise en place saison", jobs: ["football.sync", "football.squads", "football.coaches"], description: "Import de base : matchs, effectifs, entraîneurs." },
  {
    key: "complete-season",
    label: "✅ Compléter la saison",
    jobs: ["football.events", "football.lineups"],
    description: "Événements, compositions et statistiques de tous les matchs terminés encore incomplets.",
    drainJobs: ["football.events", "football.lineups"],
    batchCaps: { "football.events": 15, "football.lineups": 2 },
    allowPartialBudget: true,
  },
  {
    key: "transfers",
    label: "🔁 Mettre à jour le mercato",
    jobs: ["football.transfers"],
    description: "Transferts de la saison et correction des arrivées/départs dans les effectifs.",
    drainJobs: ["football.transfers"],
  },
  {
    key: "discover",
    label: "🔎 Découvrir les Belges",
    jobs: ["football.discover-belgians"],
    description: "Détecte les joueurs belges club par club (repris automatiquement, sans dépassement).",
    drainJobs: ["football.discover-belgians"],
  },
  {
    key: "careers-division",
    label: "🧭 Carrières d'une division",
    jobs: ["football.player-careers"],
    description: "Historique + stats (étranger, saisons passées) de tous les joueurs du championnat, repris automatiquement.",
    drainJobs: ["football.player-careers"],
  },
  {
    key: "jpl-history",
    label: "🧭 Historiques Pro League : cinq saisons",
    jobs: ["football.division-history"],
    description: "Parcours et cinq saisons précédentes des joueurs de Pro League, avec reprise et suivi.",
    drainJobs: ["football.division-history"],
    allowPartialBudget: true,
  },
  {
    key: "abroad-follow",
    label: "🌍 Suivi des Belges à l'étranger",
    jobs: ["football.abroad-follow"],
    description: "Un passage du suivi automatique (programme d'un championnat, 2 feuilles de match, 3 pages de balayage). La tâche planifiée le lance d'elle-même ; à la main, seulement pour forcer un passage.",
    globalScope: true,
  },
  {
    key: "belgian-careers",
    label: "🧭 Parcours des Belges à l’étranger",
    jobs: ["football.player-careers"],
    description: "Clubs passés, saison par saison, de chaque Belge trouvé par le balayage des championnats : un appel par joueur (~240 au total), repris automatiquement.",
    drainJobs: ["football.player-careers"],
    globalScope: true,
  },
  {
    key: "belgian-season-stats",
    label: "📊 Saisons passées des Belges à l’étranger",
    jobs: ["football.belgian-season-stats"],
    description: "Matchs, buts, passes et notes des 5 dernières saisons, toutes compétitions, de chaque Belge trouvé par le balayage : un appel par joueur et par saison de son parcours (~1 200 au plus), repris automatiquement.",
    drainJobs: ["football.belgian-season-stats"],
    globalScope: true,
    allowPartialBudget: true,
  },
  {
    key: "scan-leagues",
    label: "🇧🇪 Balayer les championnats",
    jobs: ["football.scan-belgians"],
    description: "Parcourt ~45 championnats étrangers (page par page) pour trouver les joueurs belges ou nés en Belgique : club, championnat et chiffres de saison. ~1 500 appels au total, budget strict + reprise automatique.",
    drainJobs: ["football.scan-belgians"],
    globalScope: true,
    allowPartialBudget: true,
  },
];

export function jobKeys() {
  return Object.keys(JOB_CATALOG);
}

export function jobsInGroup(group) {
  return jobKeys().filter((k) => (JOB_CATALOG[k]?.group || "base") === group);
}

export function jobPipelines() {
  return JOB_PIPELINES;
}

export function describeJobCost(key, options = {}) {
  const competitionCount = options.competitionId ? 1 : Number(options.competitionCount) || 1;
  const matchCap = Math.max(1, Number(options.matchCap) || 1);
  return JOB_CATALOG[key]?.estimate?.({ ...options, competitionCount, matchCap }) || "coût variable";
}
