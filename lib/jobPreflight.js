import { JOB_CATALOG, JOB_PIPELINES } from "@/lib/jobCatalog";
import { assertImportTargetAllowed, normalizeImportPlan, resolveCompetitionSeasonEstimate } from "@/lib/importPlan";
import { seasonLabel, seasonYear } from "@/modules/football/season";
import { getCompetitionType } from "@/lib/competitionType";
import { loadCompetitionSeasonClubIds } from "@/modules/football/seasonClubs";
import { resolveJobScope } from "@/lib/jobScope";
import { SCAN_TARGETS, SCAN_PAGES_PER_RUN } from "@/modules/football/scanBelgians";
import { PAST_SEASONS, pastSeasons, hasMissingPastSeasons } from "@/modules/football/belgianSeasonStats";
import { readAll } from "@/lib/readAll";
import { readImportPlan, readSettingsKeys } from "@/lib/settingsKeys";
import { loadDivisionCareerPlayers, pendingDivisionCareerPlayers } from "@/modules/football/divisionCareerPlayers";
import { divisionHistoryTarget } from "@/lib/divisionHistoryTargets";
import { matchDetailRequests } from "@/modules/football/matchDetailRequests";

export function requiredMigrationsForJob(key, season) {
  return [
    { module: "core", version: "0004_job_execution_guardrails" },
    ...(JOB_CATALOG[key]?.requiresMigrations || []),
    ...(Number(seasonYear(season)) >= 2026 ? [{ module: "football", version: "0032_season_rollout" }] : []),
  ];
}

async function migrationState(db, requirements) {
  const unique = [...new Map(requirements.map((item) => [`${item.module}/${item.version}`, item])).values()];
  if (!unique.length) return { required: [], missing: [] };
  const { data, error } = await db.from("schema_migrations").select("module,version");
  if (error) throw error;
  const applied = new Set((data || []).map((item) => `${item.module}/${item.version}`));
  return { required: unique, missing: unique.filter((item) => !applied.has(`${item.module}/${item.version}`)) };
}

async function competitionContext(db, ctx, needsRosterState) {
  if (!ctx.competitionId) return { competition: null, matches: [], clubIds: [] };
  const { data: competition, error: competitionError } = await db.from("competitions").select("id,name,provider,external_id,competition_type,ext,live_enabled").eq("id", ctx.competitionId).maybeSingle();
  if (competitionError) throw competitionError;
  if (!competition) return { competition: null, matches: [], clubIds: [] };
  const { data: season } = await db.from("seasons").select("id,label").eq("competition_id", competition.id).eq("label", seasonLabel(ctx.season)).maybeSingle();
  let query = db.from("matches").select("id,status,kickoff,home_club_id,away_club_id,external_id,provider_status:ext->>status_short,events_synced_at,lineups_synced_at,player_stats_synced_at,player_stats_retry_at,team_stats_synced_at").eq("competition_id", competition.id);
  if (season?.id) query = query.eq("season_id", season.id);
  const { data: matches, error: matchesError } = await query.order("kickoff", { ascending: false }).limit(500);
  if (matchesError) throw matchesError;
  const matchClubIds = [...new Set((matches || []).flatMap((match) => [match.home_club_id, match.away_club_id]).filter(Boolean))];
  const clubIds = await loadCompetitionSeasonClubIds(db, competition, ctx.season, matchClubIds);
  // Seul le contrôle des historiques de D1 a besoin de l'état des effectifs.
  const [storedPlan, settingsData] = await Promise.all([
    readImportPlan(db).catch(() => undefined),
    needsRosterState ? readSettingsKeys(db, ["football_jpl_roster_state"]).catch(() => ({})) : {},
  ]);
  const plan = normalizeImportPlan(storedPlan);
  const estimate = resolveCompetitionSeasonEstimate(competition, plan.competitions?.[competition.id], seasonLabel(ctx.season), plan.version);
  const { data: participantRows, error: participantsError } = clubIds.length
    ? await db.from("clubs").select("id,name,external_id").in("id", clubIds).order("name")
    : { data: [], error: null };
  if (participantsError) throw participantsError;
  return { competition, matches: matches || [], clubIds, participantRows: participantRows || [], expectedClubs: estimate.expected_clubs, settingsData };
}

async function estimateJob(db, key, ctx, context) {
  const cap = Math.max(1, Math.min(Number(ctx.matchCap) || 3, 40));
  const drainSeason = ctx.pipelineKey === "complete-season";
  const clubs = context.clubIds.length;
  const plannedClubs = Math.max(clubs, Number(context.expectedClubs) || 0);
  const resumedClubIndex = Math.max(0, Number(ctx.resumeState?.clubIndex) || 0);
  const remainingClubs = Math.max(0, plannedClubs - resumedClubIndex);
  // Lot borné (passage « statistiques » du cron : clubBatchSize clubs par
  // passage) : seul le lot est payé, pas l'effectif complet restant. Sans cela,
  // le préflight refusait chaque lot (ex. 18 clubs × 4 = 72 > budget 12).
  const batchSize = Math.floor(Number(ctx.clubBatchSize));
  const batchClubs = batchSize > 0 ? Math.min(remainingClubs, batchSize) : remainingClubs;
  const batchBasis = batchClubs < remainingClubs ? ` · lot de ${batchClubs} club(s) par passage` : "";
  if (key === "football.sync") return { min: 1, max: 4, basis: "matchs, clubs, informations de ligue et classements" };
  if (key === "football.squads") {
    const now = new Date();
    const currentSeasonStart = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    const includesCurrentRoster = Number(seasonYear(ctx.season)) === currentSeasonStart;
    return {
      min: batchClubs * (includesCurrentRoster ? 2 : 1),
      max: batchClubs * (includesCurrentRoster ? 4 : 3),
      basis: (resumedClubIndex
        ? `${remainingClubs} club(s) restant(s) sur ${plannedClubs} après reprise`
        : clubs < plannedClubs
          ? `${clubs} club(s) détecté(s) actuellement · ${plannedClubs} prévu(s) après synchronisation`
          : `${clubs} club(s) détecté(s) dans la saison`) + batchBasis,
    };
  }
  // Balayage : un lot de pages par exécution ; le total (~30 pages × championnat)
  // n'est qu'indicatif, le pipeline s'arrête proprement à la limite du budget.
  // Suivi des Belges : programme (1) + 2 feuilles de match (2 × 4) + 3 pages de balayage.
  if (key === "football.abroad-follow") return { min: 0, max: 20, basis: "programme d'un championnat, 2 à 4 feuilles de match, 3 pages de balayage au plus" };
  if (key === "football.division-history") {
    if (!divisionHistoryTarget(context.competition)) return { min: 0, max: 0, basis: "réservé aux compétitions configurées pour les historiques" };
    const limit = Math.max(1, Math.min(Number(ctx.requestLimit) || 10, 5000));
    return { min: 0, max: limit, basis: "un appel par parcours ou saison, dans l'enveloppe choisie" };
  }
  if (key === "football.belgian-season-stats") {
    // Un appel par saison passée de chaque joueur du lot (5 au plus).
    const batchSize = Math.max(1, Math.min(Number(ctx.batchSize) || 5, 10));
    const { data, error } = await readAll(() => db.from("players").select("id,ext").eq("tracked", true).eq("active", true).eq("source", "apifootball").not("external_id", "is", null).not("ext->league_stats", "is", null));
    if (error) throw error;
    const count = (data || []).filter((player) => hasMissingPastSeasons(player, pastSeasons(ctx.now || new Date()))).length;
    const limit = Math.max(1, Math.min(Number(ctx.requestLimit) || 10, 5000));
    return { min: 0, max: Math.min(limit, Math.min(batchSize, count) * PAST_SEASONS), basis: `${count} Belge(s) à compléter, lot de ${batchSize} joueur(s) × ${PAST_SEASONS} saisons au plus` };
  }
  if (key === "football.scan-belgians") return { min: 1, max: SCAN_PAGES_PER_RUN, basis: `${SCAN_TARGETS.length} championnats, ${SCAN_PAGES_PER_RUN} pages au plus par lot (~30 pages par championnat)` };
  if (key === "football.discover-belgians") return { min: clubs ? clubs : 0, max: clubs * 3, basis: `${clubs} club(s) détecté(s) dans la saison` };
  if (key === "football.coaches") return {
    min: 0,
    max: batchClubs,
    basis: (resumedClubIndex
      ? `${remainingClubs} club(s) restant(s) sur ${plannedClubs}, les entraîneurs verrouillés seront ignorés`
      : clubs < plannedClubs
        ? `${clubs} club(s) détecté(s) actuellement · ${plannedClubs} prévu(s) après synchronisation`
        : `${clubs} club(s), les entraîneurs verrouillés seront ignorés`) + batchBasis,
  };
  if (key === "football.transfers") return {
    min: remainingClubs,
    max: remainingClubs,
    basis: resumedClubIndex
      ? `${remainingClubs} club(s) restant(s) sur ${plannedClubs} après reprise`
      : `${clubs} club(s) détecté(s), un appel par club`,
  };
  if (key === "football.events") {
    const eligible = context.matches.filter((match) => match.status === "finished" && match.external_id && !match.events_synced_at).length;
    const selected = drainSeason ? eligible : Math.min(cap, eligible);
    return { min: 0, max: selected, basis: drainSeason ? `${eligible} match(s) terminé(s) encore incomplet(s)` : `${eligible} match(s) terminé(s), plafond ${cap}` };
  }
  if (key === "football.lineups") {
    const fixtures = context.competition?.ext?.coverage?.fixtures || {};
    const coverage = { lineups: fixtures.lineups !== false, playerStats: fixtures.statistics_players !== false, teamStats: fixtures.statistics_fixtures !== false };
    const now = Date.now();
    const eligible = context.matches.filter((match) => match.external_id && (!ctx.onlyMatchId || match.id === ctx.onlyMatchId)
      && (match.status === "finished" || (!drainSeason && !ctx.drain && match.status === "live")))
      .map((match) => Object.values(matchDetailRequests(match, coverage, now, { forcePlayerStats: !!ctx.onlyMatchId })).filter(Boolean).length)
      .filter(Boolean);
    const selected = eligible.slice(0, drainSeason ? eligible.length : Math.min(cap, 20));
    const requests = selected.reduce((sum, count) => sum + count, 0);
    return { min: 0, max: requests, basis: `${selected.length} match(s), ${requests} endpoint(s) encore nécessaire(s)${drainSeason ? " au total" : ""}` };
  }
  if (key === "football.team-test") return { min: 4, max: 4, basis: "ligue, club, matchs et effectif du club test" };
  if (key === "football.track-belgians") {
    if (!context.competition) return { min: 0, max: 0, basis: "compétition introuvable" };
    let playerQuery = db.from("players").select("id", { count: "exact", head: true }).eq("tracked", true).eq("active", true).eq("source", context.competition.provider);
    if (context.clubIds.length) playerQuery = playerQuery.in("club_id", context.clubIds);
    const { count, error } = await playerQuery;
    if (error) throw error;
    return { min: 0, max: count || 0, basis: `${count || 0} joueur(s) suivi(s) dans les clubs de la compétition` };
  }
  if (key === "football.player-careers") {
    if (ctx.globalScope === true) {
      // Parcours des Belges à l’étranger : un appel par joueur du lot.
      const batchSize = Math.max(1, Math.min(Number(ctx.batchSize) || 5, 25));
      let query = db.from("players").select("id", { count: "exact", head: true }).eq("tracked", true).eq("active", true).not("ext->league_stats", "is", null);
      if (ctx.resumeState?.refreshBefore) query = query.or(`career_synced_at.is.null,career_synced_at.lt.${ctx.resumeState.refreshBefore}`);
      const { count, error } = await query;
      if (error) throw error;
      return { min: 0, max: Math.min(batchSize, count || 0), basis: `${count || 0} Belge(s) à l’étranger, lot plafonné à ${batchSize}` };
    }
    if (ctx.playerId) {
      const { data: player, error } = await db.from("players").select("id,name,external_id,source").eq("id", ctx.playerId).maybeSingle();
      if (error) throw error;
      const eligible = player?.external_id && player.source === context.competition?.provider;
      const calls = ctx.includeCareerStats ? 2 : 1;
      return { min: eligible ? calls : 0, max: eligible ? calls : 0, basis: eligible ? `carrière ciblée de ${player.name}${ctx.includeCareerStats ? " + statistiques toutes compétitions de la saison" : ""}` : "joueur introuvable ou sans identifiant compatible" };
    }
    if (!context.competition || !context.clubIds.length) return { min: 0, max: 0, basis: "aucun club dans la compétition" };
    const batchSize = Math.max(1, Math.min(Number(ctx.batchSize) || 5, 25));
    const division = await loadDivisionCareerPlayers(db, context.competition, ctx.season);
    const pending = ctx.resumeState?.refreshBefore ? pendingDivisionCareerPlayers(division.players, ctx.resumeState.refreshBefore) : division.players;
    const count = pending.length;
    return { min: 0, max: Math.min(batchSize, count) * 2, basis: `${count} joueur(s) éligible(s), lot plafonné à ${batchSize} (parcours et statistiques de saison)` };
  }
  if (key === "football.find-national-teams") return { min: 1, max: 1, basis: "une recherche d’équipes" };
  if (key === "football.club-sync") return { min: 1, max: 9, basis: "matchs de la compétition, effectif et entraîneur du club pour la saison choisie" };
  if (key === "football.campaign-rollover") return { min: 1, max: 5, basis: "saisons de la ligue ; import « Archive résultats » seulement si une nouvelle campagne est détectée" };
  if (key === "football.league-check") return { min: 1, max: 2, basis: "saisons de la ligue, puis classement de la saison choisie ; aucune écriture sportive" };
  if (key === "football.fixture-check") return { min: 0, max: 1, basis: "matchs d'une compétition et saison ; comparaison sans écriture sportive" };
  if (key === "football.national-team") return { min: 4, max: 4, basis: "fiche, matchs (saison courante + précédente) et effectif de la sélection" };
  if (key === "football.resolve-national-clubs") {
    const { data: team } = await db.from("clubs").select("id").eq("source", "apifootball").eq("external_id", ctx.teamExternalId).eq("team_type", "national").maybeSingle();
    if (!team) return { min: 0, max: 0, basis: "sélection pas encore synchronisée" };
    const { data: callups } = await db.from("national_team_callups").select("player_id").eq("national_team_id", team.id).eq("season", seasonLabel(ctx.season)).eq("active", true);
    const playerIds = [...new Set((callups || []).map((item) => item.player_id).filter(Boolean))];
    if (!playerIds.length) return { min: 0, max: 0, basis: "aucun appelé actif à compléter" };
    const { data: players } = await db.from("players").select("id,club_id").in("id", playerIds);
    const unresolved = (players || []).filter((player) => !player.club_id).length;
    return { min: 0, max: Math.min(cap, unresolved), basis: `${unresolved} joueur(s) sans club, plafond ${cap}` };
  }
  if (key === "football.live-sync") {
    let competitionQuery = db.from("competitions").select("id").not("provider", "is", null);
    competitionQuery = ctx.competitionId ? competitionQuery.eq("id", ctx.competitionId) : competitionQuery.eq("live_enabled", true);
    const { data: competitions, error } = await competitionQuery;
    if (error) throw error;
    const competitionCount = (competitions || []).length;
    const lineupCount = ctx.competitionId && Array.isArray(ctx.lineupMatchIds) ? Math.min(2, new Set(ctx.lineupMatchIds).size) : 0;
    const lineupsOnlyTick = ctx.lineupsOnlyTick === true && !!ctx.competitionId;
    const scores = lineupsOnlyTick ? 0 : competitionCount;
    return {
      min: scores,
      max: competitionCount ? scores + (lineupsOnlyTick ? 0 : cap) + lineupCount : 0,
      basis: `${scores} compétition(s) avec scores + ${lineupsOnlyTick ? 0 : cap} événement(s) + ${lineupCount} composition(s) au plus`,
    };
  }
  return { min: 0, max: Number(ctx.requestLimit) || 10, basis: "coût variable, borné par le budget strict" };
}

// `options.globalScope` n'est fourni que par du code serveur (runJob, après
// validation du périmètre). `input` peut venir du client : son éventuel
// `globalScope` est IGNORÉ ; seul un pipeline déclaré global l'active.
export async function preflightJobs(db, input = {}, options = {}) {
  const pipeline = input.pipelineKey ? JOB_PIPELINES.find((item) => item.key === input.pipelineKey) : null;
  const globalScope = pipeline ? pipeline.globalScope === true : options.globalScope === true;
  const keys = pipeline?.jobs || (input.key ? [input.key] : []);
  if (!keys.length || keys.some((key) => !JOB_CATALOG[key])) throw new Error("Job ou pipeline inconnu");
  const context = await competitionContext(db, input, keys.includes("football.division-history"));
  const blockers = [];
  if (keys.includes("football.division-history") && context.competition && !divisionHistoryTarget(context.competition)) blockers.push("Ce traitement est réservé aux compétitions configurées pour les historiques.");
  for (const key of keys) {
    // Même contrat de périmètre que runJob : refus explicite dès le préflight.
    try { resolveJobScope(key, { ...input, globalScope }); }
    catch (error) { blockers.push(error.message || String(error)); continue; }
    try { await assertImportTargetAllowed(db, key, { ...input, globalScope }, JOB_CATALOG[key]); }
    catch (error) { blockers.push(error.message || String(error)); }
  }
  if (keys.some((key) => JOB_CATALOG[key]?.target === "competition") && !context.competition && !globalScope) blockers.push("La compétition ciblée est introuvable.");
  const migrations = await migrationState(db, keys.flatMap((key) => requiredMigrationsForJob(key, input.season)));
  blockers.push(...migrations.missing.map((item) => `Migration manquante : ${item.module}/${item.version}`));
  const steps = [];
  for (const key of keys) steps.push({ key, label: JOB_CATALOG[key].label, ...(await estimateJob(db, key, { ...input, globalScope }, context)) });
  const total = steps.reduce((sum, step) => sum + step.max, 0);
  // Job isolé et pipeline utilisent la même enveloppe explicite : aucun
  // replafonnement caché ne doit contredire la valeur confirmée dans l'admin.
  const budget = Math.max(1, Math.min(Number(input.requestLimit) || 10, 5000));
  const warnings = [];
  const rosterState = context.settingsData?.football_jpl_roster_state;
  if (keys.includes("football.division-history") && String(context.competition?.external_id) === "144" && (!rosterState?.completedAt || rosterState.season !== seasonLabel(input.season) || Number(rosterState.clubIndex) > 0)) warnings.push("La vérification des effectifs n'est pas terminée pour cette saison : la progression porte seulement sur les joueurs déjà connus.");
  // Une COUPE (Croky…) n'atteint jamais l'estimation complète de clubs (tours amateurs
  // non couverts par l'API) : on n'exige pas la liste complète, sinon blocage permanent.
  // Détection centrale (competition_type + provider + noms de tours).
  const isCup = getCompetitionType(context.competition, context.matches) === "cup";
  const requiresCompleteClubList = !isCup && keys.some((key) => ["football.squads", "football.coaches", "football.division-history"].includes(key));
  if (requiresCompleteClubList && context.expectedClubs && context.clubIds.length < context.expectedClubs) {
    const detected = context.participantRows?.length ? ` Détectés : ${context.participantRows.map((club) => club.name || `ID ${club.external_id}`).join(", ")}.` : "";
    const message = `${context.clubIds.length}/${context.expectedClubs} clubs sont actuellement reliés à ${seasonLabel(input.season)}.${detected}`;
    if (keys.includes("football.sync")) warnings.push(`${message} L'étape de synchronisation doit compléter la liste avant les effectifs.`);
    else blockers.push(`${message} Relance d'abord la synchronisation de base.`);
  }
  if (total > budget) {
    const message = `Le coût maximal estimé (${total}) dépasse le budget strict (${budget}).`;
    if (pipeline?.allowPartialBudget) warnings.push(`${message} Le pipeline s'arrêtera proprement à la limite et pourra être repris avec une nouvelle enveloppe.`);
    else blockers.push(message);
  }
  const { data: latest } = await db.from("job_runs").select("quota_remaining,finished_at").not("quota_remaining", "is", null).order("finished_at", { ascending: false }).limit(1).maybeSingle();
  if (latest?.quota_remaining != null && total > latest.quota_remaining) {
    const observationAge = Date.now() - new Date(latest.finished_at || 0).getTime();
    const message = `Le coût maximal estimé (${total}) dépasse le dernier quota connu (${latest.quota_remaining}).`;
    if (observationAge < 15 * 60 * 1000) blockers.push(message);
    else warnings.push(`${message} Cette mesure a plus de 15 minutes et doit être rafraîchie.`);
  }
  return {
    ok: blockers.length === 0,
    target: context.competition?.name || (input.teamExternalId ? `Équipe API ${input.teamExternalId}` : "Cibles direct activées"),
    season: input.season || null,
    steps,
    total: { min: steps.reduce((sum, step) => sum + step.min, 0), max: total },
    budget,
    quotaRemaining: latest?.quota_remaining ?? null,
    quotaObservedAt: latest?.finished_at || null,
    migrations,
    warnings,
    blockers: [...new Set(blockers)],
  };
}
