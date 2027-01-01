import { getProvider } from "./providers";
import { upsertExternal, ensureCompetitions, ensureExternalReferences, CompetitionCollisionError } from "./sync";
import { squadRoleForClub, upsertPlayerMembership } from "./playerMemberships";
import { isNationalSelectionClub } from "@/lib/nationalities";
import { isNationName } from "@/lib/frenchNations";
import { classifyNationalTeams } from "./nationalClassification";
import { isLeaseLost } from "@/lib/runLease";
import { loadDivisionCareerPlayers, pendingDivisionCareerPlayers } from "./divisionCareerPlayers";
import { clubSeasonKey, hasBorrowedFigures, isTrustedStat, isWeakStat, preferredStat, wrongClubSeasons } from "./careerTrust";
import { claimHistoryWork, finishHistoryWork, patchHistoryMetadata, HistoryBusyError } from "./playerHistoryWork";

// Sélection : indicateur de l'API, ou nom exact d'un pays (« Japan », « Brazil
// U17 ») — l'historique de carrière ne fournit pas toujours l'indicateur, et
// 55 sélections avaient été créées comme clubs (constat du 27/10/2026).
const AGE = /\bU\s?(\d{2})\b/i;
const isNationalReference = (team) => team?.national === true || isNationName(team?.name);
const nationalCategory = (team) => {
  if (!isNationalReference(team)) return null;
  const age = AGE.exec(team.name || "")?.[1];
  return age ? `u${age}` : "senior";
};

function inferredTeamType(name, national = false) {
  if (national || isNationName(name)) return "national";
  const value = String(name || "").toLowerCase();
  if (/\b(u23|jong|futures|nxt|reserve|réserve)\b/.test(value)) return "u23";
  if (/\b(u\d{2}|youth|academy|jeunes?)\b/.test(value)) return "youth";
  if (/\b(women|féminin|feminin|dames)\b/.test(value)) return "women";
  return "first_team";
}

// Statistiques d'une saison (ctx.season) toutes compétitions d'un joueur : clubs,
// compétitions et saisons créés au besoin, affectations, lignes de stats (une
// ligne verrouillée n'est jamais modifiée). Renvoie le nombre de lignes écrites.
async function syncCareerSeasonStatsUnlocked(db, provider, competition, player, ctx = {}) {
  let statLines = 0;
  const fetchedStats = await provider.fetchPlayerCareerSeason(player, ctx);
  // Certaines réponses contiennent plusieurs lignes pour le même club et la
  // même compétition. Une seule ligne peut être stockée pour cette clé ; on
  // conserve la plus fiable sans additionner artificiellement les chiffres.
  const uniqueStats = new Map();
  for (const row of fetchedStats) {
    const key = `${row.team?.external_id}:${row.competition?.external_id}`;
    uniqueStats.set(key, preferredStat(uniqueStats.get(key), row));
  }
  const seasonStats = [...uniqueStats.values()];
  await ensureExternalReferences(db, "clubs", competition.provider, seasonStats.map((row) => ({
    external_id: row.team.external_id,
    name: row.team.name,
    logo_url: row.team.logo_url,
    team_type: inferredTeamType(row.team.name, row.team.national),
    national_category: nationalCategory(row.team),
    ext: { country: row.team.country, national: row.team.national, imported_for: "player-career" },
  })));
  await classifyNationalTeams(db, competition.provider, seasonStats.map((row) => row.team));
  const compMap = await ensureCompetitions(db, competition.provider, seasonStats.map((row) => ({
    external_id: row.competition.external_id,
    name: row.competition.name,
    logo_url: row.competition.logo_url,
    competition_type: row.competition.type,
    ext: { country: row.competition.country, country_flag: row.competition.flag_url, imported_for: "player-career" },
  })));

  const teamExternalIds = [...new Set(seasonStats.map((row) => row.team.external_id))];
  const { data: statClubs, error: statClubsError } = teamExternalIds.length
    ? await db.from("clubs").select("id,name,external_id,team_type,national_category,ext").eq("source", competition.provider).in("external_id", teamExternalIds)
    : { data: [] };
  if (statClubsError) throw statClubsError;
  const statClubMap = Object.fromEntries((statClubs || []).map((club) => [String(club.external_id), club]));
  const statCompetitions = [...compMap.values()];
  const statCompetitionMap = Object.fromEntries(statCompetitions.map((item) => [String(item.external_id), item]));
  const seasonYear = String(seasonStats[0]?.season || String(ctx.season || "").match(/\d{4}/)?.[0] || "");
  const seasonLabel = seasonYear ? `${seasonYear}-${Number(seasonYear) + 1}` : String(ctx.season || "");
  const statCompetitionIds = (statCompetitions || []).map((item) => item.id);
  const { data: existingSeasons, error: existingSeasonsError } = statCompetitionIds.length
    ? await db.from("seasons").select("id,competition_id").in("competition_id", statCompetitionIds).eq("label", seasonLabel)
    : { data: [], error: null };
  if (existingSeasonsError) throw existingSeasonsError;
  const competitionsWithSeason = new Set((existingSeasons || []).map((row) => row.competition_id));
  const seasonRows = (statCompetitions || []).filter((item) => !competitionsWithSeason.has(item.id)).map((item) => ({
    external_id: `${item.external_id}:${seasonYear}`,
    competition_id: item.id,
    label: seasonLabel,
  }));
  await upsertExternal(db, "seasons", competition.provider, seasonRows, ["competition_id", "label"]);
  const { data: storedSeasons, error: storedSeasonsError } = statCompetitionIds.length
    ? await db.from("seasons").select("id,competition_id").in("competition_id", statCompetitionIds).eq("label", seasonLabel)
    : { data: [], error: null };
  if (storedSeasonsError) throw storedSeasonsError;
  const storedSeasonMap = Object.fromEntries((storedSeasons || []).map((row) => [row.competition_id, row.id]));
  const { data: existingStats, error: existingStatsError } = await db.from("player_season_stats")
    .select("id,club_id,competition_id,season,minutes,locked,ext")
    .eq("player_id", player.id)
    .eq("season", seasonYear);
  if (existingStatsError) throw existingStatsError;
  const existingStatsMap = new Map((existingStats || []).map((row) => [`${row.club_id}:${row.competition_id}`, row]));
  const now = new Date().toISOString();
  const wrongClubs = wrongClubSeasons(existingStats || []);
  const comparable = (row) => ({ club_id: statClubMap[row.team.external_id]?.id, competition_id: statCompetitionMap[row.competition.external_id]?.id, season: row.season, minutes: row.stats.minutes, ext: row.ext });
  const knownLines = [...(existingStats || []), ...seasonStats.map(comparable).filter((row) => row.club_id && row.competition_id)];
  for (const row of seasonStats) {
    const club = statClubMap[row.team.external_id];
    const statCompetition = statCompetitionMap[row.competition.external_id];
    if (!club || !statCompetition || wrongClubs.has(clubSeasonKey(club.id, row.season))) continue;
    // Chiffres empruntés à un autre club : rien à enregistrer ; le club lui-même relève du parcours.
    if (hasBorrowedFigures(comparable(row), knownLines)) continue;
    if (!row.team.national && !isNationalSelectionClub(club, row.player.nationality || player.nationality)) {
      await upsertPlayerMembership(db, {
        playerId: player.id,
        club,
        season: seasonLabel,
        source: competition.provider,
        externalId: player.external_id,
        position: row.player.position,
        squadRole: squadRoleForClub(club),
        isPrimary: club.team_type === "first_team",
        active: false,
        preserveExisting: true,
        ext: { imported_for: "player-career-stats" },
      });
    }
    const existingStat = existingStatsMap.get(`${club.id}:${statCompetition.id}`);
    if (existingStat?.locked) continue;
    // Une ligne complète déjà enregistrée n'est pas remplacée par une ligne dégradée.
    if (existingStat && isTrustedStat(existingStat) && isWeakStat({ ext: row.ext })) continue;
    const statsPatch = {
      player_id: player.id,
      club_id: club.id,
      competition_id: statCompetition.id,
      season_id: storedSeasonMap[statCompetition.id] || null,
      season: row.season,
      ...row.stats,
      source: competition.provider,
      external_id: player.external_id,
      ext: row.ext || {},
      synced_at: now,
    };
    const { error: statsError } = existingStat
      ? await db.from("player_season_stats").update(statsPatch).eq("id", existingStat.id)
      : await db.from("player_season_stats").insert(statsPatch);
    if (statsError) throw new Error(`${player.name}: statistiques ${row.competition.name}: ${statsError.message}`);
    statLines++;
  }
  return statLines;
}

export async function syncCareerSeasonStats(db, provider, competition, player, ctx = {}) {
  const season = Number(String(ctx.season || "").match(/\d{4}/)?.[0]);
  const ownsLease = ctx.historyLease?.playerId === player.id && ctx.historyLease?.season === season;
  if (!ctx.historyWork || ownsLease) return syncCareerSeasonStatsUnlocked(db, provider, competition, player, ctx);
  if (!season) throw new Error("Saison requise pour les statistiques de carrière");
  const claim = await claimHistoryWork(db, player.id, season, { force: ctx.historyForceSeason === true });
  if (claim.state === "done") return 0;
  if (claim.state === "busy" || claim.state === "error") throw new HistoryBusyError();
  try {
    const result = await syncCareerSeasonStatsUnlocked(db, provider, competition, player, ctx);
    await finishHistoryWork(db, player.id, season, claim.token);
    return result;
  } catch (error) {
    if (isLeaseLost(error)) throw error;
    await finishHistoryWork(db, player.id, season, claim.token, String(error?.message || error));
    throw error;
  }
}

export async function syncPlayerCareers(db, competition, ctx = {}) {
  const provider = getProvider(competition.provider);
  if (!provider?.fetchPlayerCareer) throw new Error(`${competition.name}: historiques de carrière non supportés`);
  const targeted = !!ctx.playerId;
  // Belges trouvés par le balayage des championnats (pipeline global) : la
  // plupart jouent dans des championnats que Belfoot n’importe pas.
  const abroad = !targeted && ctx.abroadBelgians === true;
  const batchSize = targeted ? 1 : Math.max(1, Math.min(Number(ctx.batchSize) || 5, 25));
  let playersQuery = db.from("players")
    .select("id,name,external_id,source,nationality,career_sync_status,career_synced_at,ext")
    .eq("source", competition.provider)
    .not("external_id", "is", null);
  let divisionPending = null;
  if (targeted) {
    playersQuery = playersQuery.eq("id", ctx.playerId);
  } else if (abroad) {
    playersQuery = playersQuery.eq("tracked", true).eq("active", true).not("ext->league_stats", "is", null);
    // Suivi automatique : seulement les Belges jamais traités (pas de rafraîchissement sans fin).
    if (ctx.onlyMissing) playersQuery = playersQuery.or("career_synced_at.is.null,career_sync_status.eq.error,career_sync_status.eq.running");
    if (ctx.refreshBefore) playersQuery = playersQuery.or(`career_synced_at.is.null,career_synced_at.lt.${ctx.refreshBefore}`);
  } else {
    const division = await loadDivisionCareerPlayers(db, competition, ctx.season);
    divisionPending = pendingDivisionCareerPlayers(division.players, ctx.refreshBefore);
  }
  const { data: players, error: playersError } = divisionPending
    ? { data: divisionPending.slice(0, batchSize), error: null }
    : await playersQuery.order("career_synced_at", { ascending: true, nullsFirst: true }).order("id", { ascending: true }).limit(batchSize);
  if (playersError) throw playersError;
  if (!players?.length) return targeted ? `${competition.name}: joueur introuvable ou sans identifiant provider` : `${competition.name}: aucun joueur suivi à traiter`;

  let memberships = 0;
  let statLines = 0;
  const errors = [];
  let collisions = 0;
  let waiting = 0;
  let retryAfter = null;
  let processed = 0;
  for (const player of players) {
    const ownsCareer = ctx.historyLease?.playerId === player.id && ctx.historyLease?.season === 0;
    const careerClaim = ctx.historyWork && !ownsCareer ? await claimHistoryWork(db, player.id, 0, { force: !ctx.onlyMissing }) : null;
    if (careerClaim?.state === "busy" || careerClaim?.state === "error") {
      if (targeted) throw new HistoryBusyError();
      waiting++;
      if (careerClaim.retryAfter && (!retryAfter || careerClaim.retryAfter < retryAfter)) retryAfter = careerClaim.retryAfter;
      continue;
    }
    if (careerClaim?.state === "done") {
      const repaired = await db.from("players").update({ career_sync_status: "ok", career_synced_at: new Date().toISOString() }).eq("id", player.id);
      if (repaired.error) throw repaired.error;
      processed++;
      continue;
    }
    try {
      const started = await db.from("players").update({ career_sync_status: "running" }).eq("id", player.id);
      if (started.error) throw started.error;
      const history = await provider.fetchPlayerCareer(player, ctx);
      await ensureExternalReferences(db, "clubs", competition.provider, history.map((row) => ({
        external_id: row.team.external_id,
        name: row.team.name,
        logo_url: row.team.logo_url,
        team_type: inferredTeamType(row.team.name, row.team.national),
        national_category: nationalCategory(row.team),
        ext: row.ext || {},
      })));
      // Une sélection déjà présente mais typée comme un club est reclassée.
      await classifyNationalTeams(db, competition.provider, history.map((row) => row.team));
      const externalIds = [...new Set(history.map((row) => row.team.external_id))];
      const { data: clubs, error: clubsError } = externalIds.length
        ? await db.from("clubs").select("id,name,external_id,team_type,national_category,ext").eq("source", competition.provider).in("external_id", externalIds)
        : { data: [], error: null };
      if (clubsError) throw clubsError;
      const clubMap = Object.fromEntries((clubs || []).map((club) => [club.external_id, club]));
      // Un club retiré après contrôle ne revient pas : le parcours du fournisseur reprend ses erreurs.
      const { data: checkedStats, error: checkedStatsError } = await db.from("player_season_stats")
        .select("club_id,season,locked,ext").eq("player_id", player.id).eq("locked", true);
      if (checkedStatsError) throw checkedStatsError;
      const wrongClubs = wrongClubSeasons(checkedStats || []);
      for (const row of history) {
        const club = clubMap[row.team.external_id];
        // Une sélection n'est jamais une affectation de club (convocations à part).
        if (!club || row.team.national || isNationalSelectionClub(club, player.nationality) || wrongClubs.has(clubSeasonKey(club.id, row.season))) continue;
        await upsertPlayerMembership(db, {
          playerId: player.id,
          club,
          season: row.season,
          source: competition.provider,
          externalId: player.external_id,
          squadRole: squadRoleForClub(club),
          isPrimary: club.team_type === "first_team",
          active: false,
          preserveExisting: true,
          ext: row.ext,
        });
        memberships++;
      }
      if (ctx.includeCareerStats && provider.fetchPlayerCareerSeason) statLines += await syncCareerSeasonStats(db, provider, competition, player, { ...ctx, historyForceSeason: true });
      const completedAt = new Date().toISOString();
      const seasonKey = String(ctx.season || "").match(/\d{4}/)?.[0];
      const completedExt = !ctx.historyWork && ctx.includeCareerStats && seasonKey
        ? { ...(player.ext || {}), career_stats_seasons: { ...(player.ext?.career_stats_seasons || {}), [seasonKey]: completedAt } }
        : null;
      const saved = await db.from("players").update({ career_sync_status: "ok", career_synced_at: completedAt, ...(completedExt ? { ext: completedExt } : {}) }).eq("id", player.id);
      if (saved.error) throw saved.error;
      if (ctx.historyWork && ctx.includeCareerStats && seasonKey) await patchHistoryMetadata(db, player.id, { career_stats_seasons: { [seasonKey]: completedAt } });
      if (careerClaim) await finishHistoryWork(db, player.id, 0, careerClaim.token);
      processed++;
    } catch (error) {
      // Perte de bail : arrêt immédiat du lot, sans marquer ce joueur ni les suivants.
      if (isLeaseLost(error)) throw error;
      if (error instanceof HistoryBusyError) {
        // Le parcours vient de réussir ; seule la saison est déjà occupée.
        const saved = await db.from("players").update({ career_sync_status: "ok", career_synced_at: new Date().toISOString() }).eq("id", player.id);
        if (saved.error) throw saved.error;
        if (careerClaim) await finishHistoryWork(db, player.id, 0, careerClaim.token);
        throw error;
      }
      if (careerClaim) await finishHistoryWork(db, player.id, 0, careerClaim.token, String(error?.message || error));
      // Une tentative échouée ne doit pas ressembler à une mise à jour réussie.
      const failed = await db.from("players").update({ career_sync_status: "error" }).eq("id", player.id);
      if (failed.error) throw failed.error;
      // Collision : l'historique de carrière et les références de clubs de ce
      // joueur sont déjà écrits (indépendants de la compétition) ; seules ses
      // statistiques de saison sont écartées. Le message le dit explicitement.
      if (error instanceof CompetitionCollisionError) {
        collisions++;
        errors.push(`${player.name}: statistiques de saison non enregistrées (historique de carrière et clubs déjà mis à jour) — ${error.message}`);
      } else {
        errors.push(`${player.name}: ${error.message || String(error)}`);
      }
    }
  }
  if (targeted && errors.length) throw new Error(errors.join("; "));
  const detail = `${competition.name}: ${processed} carrière(s), ${memberships} affectation(s) historiques${ctx.includeCareerStats ? ` · ${statLines} ligne(s) statistique(s) toutes compétitions` : ""}${waiting ? ` · ${waiting} joueur(s) en attente de reprise` : ""}${errors.length ? ` · ${errors.length} erreur(s)${collisions ? ` dont ${collisions} collision(s) de compétitions` : ""}: ${errors.join("; ")}` : ""}`;
  if (ctx.historyWork && errors.length) throw new Error(detail);
  if (targeted) return detail;
  // Lot : on signale l'avancement pour qu'un pipeline draine tous les joueurs de la
  // division (terminé quand plus aucun joueur n'a d'historique manquant).
  let remaining = divisionPending ? Math.max(0, divisionPending.length - processed) : 0;
  if (abroad) {
    let remainingQuery = db.from("players").select("id", { count: "exact", head: true })
      .eq("tracked", true).eq("active", true).eq("source", competition.provider).not("external_id", "is", null).not("ext->league_stats", "is", null);
    remainingQuery = ctx.onlyMissing
      ? remainingQuery.or("career_synced_at.is.null,career_sync_status.eq.error,career_sync_status.eq.running")
      : ctx.refreshBefore
      ? remainingQuery.or(`career_synced_at.is.null,career_synced_at.lt.${ctx.refreshBefore}`)
      : remainingQuery.is("career_synced_at", null);
    const result = await remainingQuery;
    if (result.error) throw result.error;
    remaining = result.count;
  }
  const left = remaining || 0;
  return {
    detail: `${detail}${left ? ` · ${left} joueur(s) restant(s)` : abroad ? " · parcours à jour" : " · division à jour"}`,
    complete: left === 0 && waiting === 0,
    progress: { current: processed, total: left + processed, unit: "joueurs" },
    meta: { waitForLease: waiting > 0 && processed === 0, retryAfter },
  };
}
