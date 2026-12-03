// Renouvellement automatique des campagnes (mode « automatique jusqu'à prête »).
//
// Pour une compétition VISIBLE, déjà suivie en entier (au moins une saison
// importée complètement) et autorisée dans le plan d'import : quand l'API
// annonce une nouvelle saison « en cours », ou une prochaine saison datée
// lorsque la précédente est terminée, qui n'est pas encore importée en
// entier, la saison est ajoutée au plan pour CETTE compétition seulement
// (« Archive résultats »), importée, contrôlée, puis marquée PRÊTE si tous les
// contrôles passent. L'activation comme saison par défaut reste un clic de
// l'administrateur (dernier contrôle humain).
//
// Compétitions SURVEILLÉES (case « Surveiller » du plan d'import, config.watch) :
// même mécanisme pour une compétition encore masquée et jamais importée (ex.
// qualifications de l'Euro 2028) ; la campagne est importée, contrôlée et
// marquée prête en restant MASQUÉE — la publication reste un geste de
// l'administrateur.
//
// Une campagne n'est « à jour » que si elle est importée en entier ET contient
// au moins un match : l'API annonce souvent une saison avant d'en publier le
// calendrier ; un import vide est retenté (tous les WAITING_RETRY_HOURS) au lieu
// d'être considéré comme fait pour toujours.
//
// Ce module ne fait que décider (fonctions pures) ; le job
// football.campaign-rollover exécute.
import { IMPORT_SCOPES, isImportSeasonLabel } from "./importPlan";
import { seasonLabel } from "@/modules/football/season";

// Nouvelle campagne à préparer, ou la raison pour laquelle il n'y en a pas.
export const WAITING_RETRY_HOURS = 72;
const MAX_ADVANCE_DAYS = 400;

// Fin de campagne annoncée par l'API (« 2024-07-14 », fin de journée UTC).
const ended = (season, now) => {
  const end = Date.parse(`${String(season?.end || "").slice(0, 10)}T23:59:59Z`);
  return Number.isFinite(end) && end < now;
};

const validDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return null;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : null;
};

// `importedMatches` : matchs déjà en base pour la campagne (null = inconnu).
// Une campagne « en cours » pour l'API mais TERMINÉE (date de fin passée) n'est
// pas importée : entre deux éditions, l'API garde l'ancienne comme courante
// (constaté le 27/10/2026 : qualifications de l'Euro 2024 importées par la
// surveillance au lieu d'attendre celles de l'Euro 2028).
export function detectNewCampaign({ competition, league, importedMatches = null, now = Date.now() } = {}) {
  const seasons = league?.seasons || [];
  const active = seasons.filter((season) => season?.current === true);
  if (active.length > 1) return { skip: "plusieurs saisons « en cours » annoncées par l'API" };
  let current = active[0];
  // Ne préparer une saison future que si l'ancienne est clairement terminée
  // (ou s'il n'y a pas de saison courante), avec des dates fournisseur valides.
  if (!current || ended(current, now)) {
    const future = seasons.filter((season) => {
      const start = validDate(season?.start), end = validDate(season?.end);
      return Number.isInteger(Number(season?.year)) && start !== null && end !== null && end >= start && start > now && start - now <= MAX_ADVANCE_DAYS * 86400000;
    }).sort((a, b) => String(a.start).localeCompare(String(b.start)));
    if (future.length > 1 && future[0].start === future[1].start) return { skip: "plusieurs saisons futures commencent à la même date" };
    if (future.length) current = future[0];
  }
  if (!current) return { skip: "aucune saison « en cours » ou future datée annoncée par l'API" };
  const year = Number(current.year);
  if (!Number.isInteger(year)) return { skip: "saison API illisible" };
  const label = seasonLabel(String(year));
  if (!isImportSeasonLabel(label)) return { skip: `libellé ${label} invalide` };
  if (competition?.ext?.full_competition_seasons?.[label]) {
    if (importedMatches !== 0) return { skip: `campagne ${label} déjà importée`, label, upToDate: true };
    if (!ended(current, now)) return { label, year: String(year), refill: true }; // importée vide : calendrier attendu
  }
  if (ended(current, now)) return { skip: `campagne ${label} terminée le ${String(current.end).slice(0, 10)}, en attente de la suivante`, label, ended: true };
  return { label, year: String(year) };
}

// Compétition éligible : autorisée, pas désactivée, et soit visible et suivie
// en entier, soit SURVEILLÉE (même masquée, même jamais importée).
export function rolloverEligibility(competition, rawPlan) {
  if (!competition) return "compétition introuvable";
  const config = rawPlan?.competitions?.[competition.id];
  const watched = config?.watch === true;
  if (competition.public_visible === false && !watched) return "compétition masquée (cocher « Surveiller » dans le plan d'import pour suivre ses nouvelles campagnes)";
  if (competition.provider !== "apifootball" || !competition.external_id) return "fournisseur non pris en charge";
  if (!watched && !Object.keys(competition.ext?.full_competition_seasons || {}).length) return "compétition jamais importée en entier";
  if (!config?.enabled) return "compétition non autorisée dans le plan d'import";
  if (config.auto_rollover === false) return "renouvellement automatique désactivé pour cette compétition";
  return null;
}

// Plan d'import avec la nouvelle campagne autorisée pour CETTE compétition.
// Une saison présente dans le plan mais désactivée globalement est un choix de
// l'administrateur : elle n'est jamais réactivée automatiquement.
// Niveau d'import d'une nouvelle campagne : celui choisi pour la compétition
// (« Niveau » à côté de « Surveiller » : Saison complète pour une grande
// compétition), sinon Archive résultats.
export const rolloverScope = (config) => (IMPORT_SCOPES[config?.watch_scope] ? config.watch_scope : "base");

export function planWithCampaign(rawPlan, label, competitionId) {
  if (!Array.isArray(rawPlan?.seasons)) return { skip: "plan d'import à saison unique (ancien format)" };
  if (!isImportSeasonLabel(label)) return { skip: `libellé ${label} invalide` };
  const config = rawPlan.competitions?.[competitionId];
  if (!config?.enabled) return { skip: "compétition non autorisée dans le plan d'import" };
  const existing = rawPlan.seasons.find((season) => season?.label === label);
  if (existing && existing.enabled === false) return { skip: `saison ${label} désactivée dans le plan (choix de l'administrateur)` };
  const seasons = existing ? rawPlan.seasons : [...rawPlan.seasons, { label, role: "added", order: 100 + Number(label.slice(0, 4)), enabled: true }];
  const target = config.seasons?.[label] || {};
  const nextTarget = {
    ...target,
    enabled: true,
    scope: target.enabled === true && target.scope ? target.scope : rolloverScope(config),
    expected_clubs: target.expected_clubs ?? config.expected_clubs ?? 0,
    expected_matches: target.expected_matches ?? config.expected_matches ?? 0,
  };
  const changed = !existing || target.enabled !== true;
  return {
    changed,
    plan: { ...rawPlan, seasons, competitions: { ...rawPlan.competitions, [competitionId]: { ...config, seasons: { ...(config.seasons || {}), [label]: nextTarget } } } },
  };
}

// Compétition dont la dernière vérification date de plus de `intervalHours`
// (WAITING_RETRY_HOURS si le calendrier de la campagne était attendu).
export function rolloverDue(state = {}, now = Date.now(), intervalHours = 24) {
  const last = Date.parse(state?.checkedAt || "") || 0;
  const hours = state?.status === "waiting" ? WAITING_RETRY_HOURS : intervalHours;
  return now - last >= hours * 3600000;
}

// Compétitions surveillées ET autorisées dans le plan (identifiants).
export function watchedCompetitionIds(rawPlan) {
  return Object.entries(rawPlan?.competitions || {}).filter(([, config]) => config?.watch === true && config?.enabled).map(([id]) => id);
}

// Entraîneurs : revérifiés chaque semaine par la tâche planifiée (avant le
// 27/10/2026, seulement par un job manuel : « N. Hayen » restait l'entraîneur
// de Club Brugge). Une compétition par passage : d'abord celle dont la
// vérification est en cours (lot suivant), sinon la plus ancienne échue.
export const COACH_REFRESH_DAYS = 7;
export const COACH_RETRY_HOURS = 24;
export function coachRefreshCandidate(competitionIds = [], state = {}, now = Date.now(), intervalDays = COACH_REFRESH_DAYS) {
  // Les anciennes erreurs utilisaient checkedAt comme date d'échec.
  const eligible = competitionIds.filter((id) => {
    const item = state[id] || {};
    if (!item.error) return true;
    const failedAt = Date.parse(item.failedAt || item.checkedAt || "") || 0;
    return now - failedAt >= COACH_RETRY_HOURS * 3600000;
  });
  const resuming = eligible.find((id) => Number(state[id]?.clubIndex) > 0);
  if (resuming) return resuming;
  const last = (id) => Date.parse(state[id]?.checkedAt || "") || 0;
  return eligible.filter((id) => state[id]?.error || now - last(id) >= intervalDays * 86400000).sort((a, b) => last(a) - last(b))[0] || null;
}

// La vérification d’une nouvelle campagne ne dépend pas du rafraîchissement
// autorisé ou non pour la saison publique actuelle.
export function rolloverEligibleCompetitions(competitions = [], plan = {}) {
  return competitions.filter((competition) => !rolloverEligibility(competition, plan));
}

export function rolloverCandidate(competitions = [], plan = {}, state = {}, now = Date.now()) {
  const unique = [...new Map(rolloverEligibleCompetitions(competitions, plan).map((competition) => [competition.id, competition])).values()];
  return unique.filter((competition) => rolloverDue(state[competition.id], now))
    .sort((a, b) => (Date.parse(state[a.id]?.checkedAt || "") || 0) - (Date.parse(state[b.id]?.checkedAt || "") || 0))[0] || null;
}
