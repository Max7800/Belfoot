import { getProvider } from "./providers";
import { seasonLabel } from "./season";
import { idMapByExternalIds, selectAllPages } from "./sync";
import { clubSeasonKey, wrongClubSeasons } from "./careerTrust";
import { isLeaseLost } from "@/lib/runLease";
import { isEuropeanQualifyingPhase, needsEuropeanMatchDetails } from "./europeDetailScope";
import { auditProLeagueMatchIdentity } from "./proLeagueIdentity";
import { fillMissingPlayerIds } from "./missingPlayerIds";
import { completeMatchLineups, completePlayerStats, delayedPlayerStats, matchDetailRequests, playerStatsRetryAt } from "./matchDetailRequests";

function coverageFlags(competition) {
  const fixtures = competition.ext?.coverage?.fixtures || {};
  return {
    lineups: fixtures.lineups !== false,
    playerStats: fixtures.statistics_players !== false,
    teamStats: fixtures.statistics_fixtures !== false,
  };
}

// Limiter l'URL de chaque lecture : plusieurs centaines de matchs et de
// sélections dans deux filtres « in » pouvaient provoquer HTTP 400. La jointure
// filtre les sélections côté base ; les matchs restent bornés à cette saison.
async function unresolvedNationalRows(db, competition, candidates, nationalTeamIds) {
  if (!nationalTeamIds.size) return [];
  const rows = [];
  // Les convocations concernent les équipes participant au match. Éviter de
  // parcourir les statistiques des clubs quand aucune sélection ne joue ; si
  // une équipe manque, conserver le match pour ne pas masquer une réparation.
  const matchIds = candidates.filter((match) => !match.home_club_id || !match.away_club_id
    || nationalTeamIds.has(match.home_club_id) || nationalTeamIds.has(match.away_club_id)).map((match) => match.id);
  // Trois requêtes au plus simultanément évitent d'allonger excessivement un
  // passage Vercel, sans envoyer une rafale illimitée vers la base.
  const batchSize = 80;
  for (let index = 0; index < matchIds.length && rows.length < 20; index += batchSize * 3) {
    const groups = Array.from({ length: 3 }, (_, offset) => matchIds.slice(index + offset * batchSize, index + (offset + 1) * batchSize)).filter((group) => group.length);
    const results = await Promise.all(groups.map((group) => db.from("match_player_stats")
      .select("id,match_id,club_id,player_external_id,player_name,number,position,starter,minutes,ext,locked,club:clubs!inner(team_type,source)")
      .eq("competition_id", competition.id)
      .in("match_id", group)
      .eq("club.team_type", "national").eq("club.source", competition.provider)
      .eq("locked", false).is("player_id", null).not("player_external_id", "is", null)
      .order("id").limit(20)));
    for (const { data, error } of results) {
      if (error) throw error;
      rows.push(...(data || []));
    }
  }
  return rows.slice(0, 20);
}

export async function syncLineups(db, competition, ctx = {}) {
  const provider = getProvider(competition.provider);
  if (!provider?.fetchMatchLineups && !provider?.fetchMatchPlayerStats && !provider?.fetchMatchTeamStats) return `${competition.name}: données de match non supportées`;

  const lineupsOnly = ctx.lineupsOnly === true;
  if (lineupsOnly && !ctx.onlyMatchId) throw new Error("Composition anticipée : match ciblé requis.");
  const coverage = coverageFlags(competition);
  const canLineups = coverage.lineups && !!provider.fetchMatchLineups;
  const canStats = !lineupsOnly && coverage.playerStats && !!provider.fetchMatchPlayerStats;
  const canTeamStats = !lineupsOnly && coverage.teamStats && !!provider.fetchMatchTeamStats;
  if (!canLineups && !canStats && !canTeamStats) return `${competition.name}: compositions/statistiques non couvertes`;
  const selectedSeason = seasonLabel(ctx.season);
  const { data: season, error: seasonError } = await db.from("seasons").select("id").eq("competition_id", competition.id).eq("label", selectedSeason).maybeSingle();
  if (seasonError) throw seasonError;
  if (!season) return `${competition.name}: saison ${selectedSeason} introuvable`;

  // Les trois endpoints de détail partent en parallèle. Un seul match par
  // fonction laisse une marge réelle sous les 60 s de Vercel Hobby, y compris
  // pour les compétitions internationales plus lentes. Le pipeline enchaîne
  // ensuite automatiquement le lot suivant sans retraiter les marqueurs acquis.
  const cap = 1;
  const providerCtx = {
    ...ctx,
    providerTimeoutMs: Number(ctx.providerTimeoutMs) || 20000,
    providerAttempts: Number(ctx.providerAttempts) || 1,
  };
  let candidateQuery = db.from("matches")
    .select("id,external_id,competition_id,status,kickoff,phase,home_club_id,away_club_id,provider_status:ext->>status_short,lineups_synced_at,player_stats_synced_at,player_stats_retry_at,team_stats_synced_at")
    .eq("competition_id", competition.id)
    .eq("season_id", season.id)
    .in("status", lineupsOnly ? ["scheduled", "live", "finished"] : ctx.drain ? ["finished"] : ["finished", "live"])
    .not("external_id", "is", null)
    .order("kickoff", { ascending: false });
  if (ctx.onlyMatchId) candidateQuery = candidateQuery.eq("id", ctx.onlyMatchId);
  const { data: candidateRows, error: matchesError } = await candidateQuery.limit(ctx.onlyMatchId ? 1 : 500);
  if (matchesError) throw matchesError;

  let candidates = candidateRows || [];
  if (ctx.limitEuropeanQualifyingDetails && candidates.length) {
    const clubIds = [...new Set(candidates.filter((match) => isEuropeanQualifyingPhase(match.phase)).flatMap((match) => [match.home_club_id, match.away_club_id]).filter(Boolean))];
    const clubsById = {};
    for (let i = 0; i < clubIds.length; i += 80) {
      const { data: clubs, error } = await db.from("clubs").select("id,ext").in("id", clubIds.slice(i, i + 80));
      if (error) throw error;
      for (const club of clubs || []) clubsById[club.id] = club;
    }
    candidates = candidates.filter((match) => needsEuropeanMatchDetails(match, clubsById));
  }

  if (!candidates?.length) return ctx.drain
    ? { detail: `${competition.name}: aucun match éligible`, complete: true, progress: { current: 0, total: 0, unit: "matchs détaillés" } }
    : `${competition.name}: aucun match éligible`;
  // Toutes les sélections nationales du provider, lues page par page : une lecture
  // unique serait tronquée au-delà du plafond Supabase. Les clubs et joueurs, eux,
  // sont résolus plus bas uniquement pour les identifiants réellement rencontrés.
  const nationalRows = await selectAllPages(() => db.from("clubs").select("id").eq("source", competition.provider).eq("team_type", "national").order("id"));
  const nationalTeamIds = new Set(nationalRows.map((club) => club.id));
  // La réparation des convocations ne doit jamais rescanner toute l'histoire
  // avant chaque appel provider. Un petit lot borné suffit : les exécutions
  // suivantes reprennent les lignes restantes et restent compatibles Hobby.
  const unresolvedRows = lineupsOnly ? [] : await unresolvedNationalRows(db, competition, candidates, nationalTeamIds);
  const playerMap = await idMapByExternalIds(db, "players", competition.provider, (unresolvedRows || []).map((row) => row.player_external_id));
  let relinked = 0;
  let materialized = 0;
  for (const row of unresolvedRows || []) {
    if (row.locked) continue;
    let playerId = playerMap[row.player_external_id];
    // Les endpoints de composition connaissent parfois un international avant
    // qu'il n'existe dans `players`. On crée alors une fiche minimale à partir
    // du payload déjà stocké : aucun appel provider supplémentaire et aucune
    // sélection actuelle copiée sur un ancien match.
    if (!playerId && row.player_external_id && row.club_id && nationalTeamIds.has(row.club_id)) {
      const photoUrl = row.ext?.player?.photo || row.ext?.photo || null;
      const insertPayload = {
        source: competition.provider,
        external_id: row.player_external_id,
        name: row.player_name || `Joueur ${row.player_external_id}`,
        position: row.position || null,
        photo_url: photoUrl,
        active: true,
        tracked: false,
        synced_at: new Date().toISOString(),
        ext: { created_from: "national_match_callup", match_id: row.match_id },
      };
      const { data: inserted, error: insertError } = await db.from("players").insert(insertPayload).select("id").single();
      if (insertError?.code === "23505") {
        const { data: existing, error: existingError } = await db.from("players").select("id").eq("source", competition.provider).eq("external_id", row.player_external_id).maybeSingle();
        if (existingError) throw existingError;
        playerId = existing?.id || null;
      } else if (insertError) throw insertError;
      else {
        playerId = inserted?.id || null;
        materialized++;
      }
      if (playerId) playerMap[row.player_external_id] = playerId;
    }
    if (!playerId) continue;
    const { error } = await db.from("match_player_stats").update({ player_id: playerId }).eq("id", row.id).eq("locked", false);
    if (error) throw error;
    if (row.club_id && nationalTeamIds.has(row.club_id)) {
      const callupStatus = row.starter ? "started" : (Number(row.minutes) > 0 ? "played" : "bench");
      const { error: callupError } = await db.from("national_match_callups").upsert({
        match_id: row.match_id,
        national_team_id: row.club_id,
        player_id: playerId,
        status: callupStatus,
        shirt_number: row.number,
        position: row.position,
        source: competition.provider,
        external_id: row.player_external_id,
        ext: row.ext || {},
        synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: "match_id,player_id", ignoreDuplicates: true });
      if (callupError) throw callupError;
    }
    relinked++;
  }
  // Un lot plein ayant fait des progrès peut cacher d'autres liens à réparer.
  // Reprendre sans appel fournisseur, jusqu'à épuisement ; si rien n'a pu être
  // relié, arrêter pour éviter une boucle infinie sur des données invalides.
  const moreRelinks = (unresolvedRows || []).length === 20 && relinked > 0;
  const nowMs = Date.now();
  const covered = { lineups: canLineups, playerStats: canStats, teamStats: canTeamStats };
  const requestPlan = (match) => lineupsOnly
    ? { lineups: canLineups && !match.lineups_synced_at, playerStats: false, teamStats: false }
    // Relecture d'un match déjà importé (rereadSheets.js) : ses marqueurs restent en place,
    // une réponse vide ou incomplète ne retire donc rien.
    : ctx.reread && ctx.onlyMatchId && match.status === "finished" ? { lineups: canLineups, playerStats: canStats, teamStats: false }
    : matchDetailRequests(match, covered, nowMs, { forcePlayerStats: !!ctx.onlyMatchId });
  const eligible = candidates.filter((match) => Object.values(requestPlan(match)).some(Boolean));
  const deferred = new Map(candidates.flatMap((match) => {
    const retryAt = delayedPlayerStats(match, covered, nowMs);
    return retryAt && !ctx.onlyMatchId ? [[match.id, retryAt]] : [];
  }));
  const todo = eligible.slice(0, cap);
  if (!todo.length && !deferred.size) {
    const detail = `${competition.name}: compositions déjà à jour${relinked ? `, ${relinked} joueurs reliés` : ""}${materialized ? `, ${materialized} fiches historiques créées` : ""}`;
    return ctx.drain ? { detail, complete: !moreRelinks, progress: { current: 0, total: 0, unit: "matchs détaillés" } } : detail;
  }

  let teams = 0;
  let players = 0;
  let collectiveStats = 0;
  let identityConflicts = 0;
  for (const match of todo) {
    const { lineups: fetchLineups, playerStats: fetchStats, teamStats: fetchTeamStats } = requestPlan(match);
    const results = await Promise.allSettled([
      fetchLineups ? provider.fetchMatchLineups({ external_id: match.external_id }, providerCtx) : Promise.resolve([]),
      fetchStats ? provider.fetchMatchPlayerStats({ external_id: match.external_id }, providerCtx) : Promise.resolve([]),
      fetchTeamStats ? provider.fetchMatchTeamStats({ external_id: match.external_id }, providerCtx) : Promise.resolve([]),
    ]);
    // Perte de bail sur l'un des trois appels : arrêt AVANT toute écriture de ce match.
    const leaseLost = results.find((result) => result.status === "rejected" && isLeaseLost(result.reason));
    if (leaseLost) throw leaseLost.reason;
    const [lineupResult, playerResult, teamResult] = results;
    let lineups = lineupResult.status === "fulfilled" ? lineupResult.value : [];
    const reportedStats = playerResult.status === "fulfilled" ? playerResult.value : [];
    const teamStats = teamResult.status === "fulfilled" ? teamResult.value : [];
    const now = new Date().toISOString();
    // Correspondances limitées aux équipes et joueurs de CE match.
    const clubMap = await idMapByExternalIds(db, "clubs", competition.provider, [...lineups, ...reportedStats, ...teamStats].map((row) => row.team_ext));
    const reportedRows = [...lineups.flatMap((team) => team.players || []), ...reportedStats];
    await fillMissingPlayerIds(db, { rows: reportedRows, clubMap, seasonId: season.id });
    const matchPlayerMap = await idMapByExternalIds(db, "players", competition.provider, reportedRows.map((row) => row.player_ext));
    if (lineupsOnly) {
      if (lineupResult.status === "rejected") throw lineupResult.reason;
      if (!completeMatchLineups(lineups, clubMap, match)) {
        return `${competition.name}: composition pas encore complète, nouvelle tentative temporisée`;
      }
      lineups = lineups.filter((row) => [match.home_club_id, match.away_club_id].includes(clubMap[row.team_ext]));
    }
    const verifyStats = match.status === "finished" && competition.provider === "apifootball";
    const statsAvailable = verifyStats || ctx.onlyMatchId
      ? completePlayerStats(reportedStats, clubMap, match, verifyStats ? 11 : 1)
      : true;
    // Une réponse individuelle incomplète peut contenir des zéros provisoires.
    // Les compositions et statistiques collectives restent importables séparément.
    const stats = verifyStats ? (statsAvailable ? reportedStats.filter((row) => (
      [match.home_club_id, match.away_club_id].includes(clubMap[row.team_ext])
    )) : []) : reportedStats;
    const { data: lockedLineups, error: lockedLineupsError } = await db.from("match_lineups").select("club_id").eq("match_id", match.id).eq("locked", true);
    if (lockedLineupsError) throw lockedLineupsError;
    const lockedClubIds = new Set((lockedLineups || []).map((row) => row.club_id));
    const { data: lockedPlayers, error: lockedPlayersError } = await db.from("match_player_stats").select("player_external_id").eq("match_id", match.id).eq("locked", true);
    if (lockedPlayersError) throw lockedPlayersError;
    const lockedPlayerIds = new Set((lockedPlayers || []).map((row) => row.player_external_id));
    // Club corrigé à la main pour cette saison : le fournisseur y inscrit parfois un autre
    // joueur (jumeaux Audoor, 01/01/2027 : Lynnt sur cinq feuilles de Sem). Ligne ignorée.
    const { data: wrongRows, error: wrongRowsError } = await db.from("player_season_stats").select("player_id,club_id,season,locked,ext")
      .eq("locked", true).eq("ext->>wrong_club", "true").in("player_id", [...new Set(Object.values(matchPlayerMap))]);
    if (wrongRowsError) throw wrongRowsError;
    const wrongClubs = new Map();
    for (const row of wrongRows || []) wrongClubs.set(row.player_id, [...(wrongClubs.get(row.player_id) || []), row]);
    const isWrongClubRow = (playerId, clubId) => wrongClubSeasons(wrongClubs.get(playerId)).has(clubSeasonKey(clubId, selectedSeason));
    const { data: lockedCallups, error: lockedCallupsError } = await db.from("national_match_callups").select("player_id").eq("match_id", match.id).eq("locked", true);
    if (lockedCallupsError) throw lockedCallupsError;
    const lockedCallupPlayerIds = new Set((lockedCallups || []).map((row) => row.player_id));
    for (const row of lineups) {
      const clubId = clubMap[row.team_ext] || null;
      if (!clubId || lockedClubIds.has(clubId)) continue;
      const { error } = await db.from("match_lineups").upsert({
        match_id: match.id,
        competition_id: competition.id,
        club_id: clubId,
        formation: row.formation || null,
        source: competition.provider,
        synced_at: now,
        ext: row.ext || {},
      }, { onConflict: "match_id,club_id" });
      if (error) throw error;
      teams++;
    }

    const merged = new Map();
    const statKeys = new Set(stats.map((row) => `${row.team_ext}:${row.player_ext}`));
    const lineupKeys = new Set();
    for (const row of lineups.flatMap((team) => team.players || [])) {
      const key = `${row.team_ext}:${row.player_ext}`;
      lineupKeys.add(key);
      merged.set(key, row);
    }
    for (const row of stats) {
      const key = `${row.team_ext}:${row.player_ext}`;
      const lineup = merged.get(key);
      // La composition officielle fait foi pour titulaire / remplaçant et la
      // place sur le terrain : les statistiques joueurs marquent parfois tout
      // l’effectif « non remplaçant » (constat du 27/10/2026).
      merged.set(key, lineup ? { ...lineup, ...row, starter: lineup.starter, substitute: lineup.substitute, grid: lineup.grid ?? row.grid } : row);
    }
    // Écritures groupées en fin de match (une par joueur coûtait 11 à 23 s par
    // match, 28/10/2026) : une clé par joueur, la dernière ligne l'emporte.
    const playerRows = new Map();
    const callupRows = new Map();
    for (const row of merged.values()) {
      if (!row.player_ext || lockedPlayerIds.has(row.player_ext)) continue;
      const key = `${row.team_ext}:${row.player_ext}`;
      const hasStats = statKeys.has(key);
      const hasLineup = lineupKeys.has(key);
      const clubId = clubMap[row.team_ext] || null;
      const playerId = matchPlayerMap[row.player_ext] || playerMap[row.player_ext] || null;
      if (playerId && clubId && isWrongClubRow(playerId, clubId)) continue;
      const payload = {
        match_id: match.id,
        competition_id: competition.id,
        // Liens « collants » : inclus seulement s'ils sont résolus, pour qu'une
        // correspondance manquée n'efface jamais un club ou un joueur déjà relié.
        ...(clubId ? { club_id: clubId } : {}),
        ...(playerId ? { player_id: playerId } : {}),
        player_external_id: row.player_ext,
        player_name: row.player_name || null,
        number: row.number ?? null,
        position: row.position || null,
        ...(hasLineup || !match.lineups_synced_at ? {
          grid: row.grid || null,
          starter: !!row.starter,
          substitute: row.substitute ?? !row.starter,
        } : {}),
        ...(hasStats ? {
          captain: !!row.captain,
          minutes: row.minutes ?? null,
          rating: row.rating ?? null,
          goals: row.goals || 0,
          assists: row.assists || 0,
          saves: row.saves || 0,
          goals_conceded: row.goals_conceded ?? null,
          yellow: row.yellow || 0,
          red: row.red || 0,
          ext: row.ext || {},
        } : {}),
        source: competition.provider,
        synced_at: now,
      };
      playerRows.set(row.player_ext, payload);
      if (!lineupsOnly && clubId && playerId && nationalTeamIds.has(clubId) && !lockedCallupPlayerIds.has(playerId)
        && ((hasLineup && (!match.player_stats_synced_at || hasStats)) || !match.lineups_synced_at)) {
        const callupStatus = row.starter ? "started" : (Number(row.minutes) > 0 ? "played" : "bench");
        callupRows.set(playerId, {
          match_id: match.id,
          national_team_id: clubId,
          player_id: playerId,
          status: callupStatus,
          shirt_number: payload.number,
          position: payload.position,
          source: competition.provider,
          external_id: payload.player_external_id,
          ext: row.ext || {},
          synced_at: now,
          updated_at: now,
        });
      }
      players++;
    }
    // Un lot par forme de ligne : dans un upsert groupé, une colonne absente d'une
    // ligne y serait écrite à null et effacerait un lien club/joueur déjà résolu.
    const shapes = new Map();
    for (const payload of playerRows.values()) {
      const shape = Object.keys(payload).join(",");
      if (!shapes.has(shape)) shapes.set(shape, []);
      shapes.get(shape).push(payload);
    }
    for (const rows of shapes.values()) {
      const { error } = await db.from("match_player_stats").upsert(rows, { onConflict: "match_id,source,player_external_id" });
      if (error) throw error;
    }
    if (!lineupsOnly && playerRows.size) identityConflicts += await auditProLeagueMatchIdentity(db, competition, match.id);
    if (callupRows.size) {
      const { error: callupError } = await db.from("national_match_callups").upsert([...callupRows.values()], { onConflict: "match_id,player_id" });
      if (callupError) throw callupError;
    }
    if (fetchTeamStats && teamResult.status === "fulfilled") {
      const rows = teamStats.map((row) => ({
        ...row,
        club_id: clubMap[row.team_ext] || null,
        team_ext: undefined,
      })).filter((row) => row.club_id);
      const { data: replaced, error: teamStatsError } = await db.rpc("replace_provider_match_team_stats", {
        target_match_id: match.id,
        target_competition_id: competition.id,
        target_source: competition.provider,
        stat_rows: rows,
        target_synced_at: now,
        mark_complete: match.status === "finished",
      });
      if (teamStatsError) throw teamStatsError;
      collectiveStats += Number(replaced) || 0;
    }
    if (lineupsOnly) {
      const { error: syncStateError } = await db.from("matches").update({ lineups_synced_at: now }).eq("id", match.id);
      if (syncStateError) throw syncStateError;
    } else if (match.status === "finished") {
      const syncState = {};
      if (fetchLineups && lineupResult.status === "fulfilled" && (!ctx.onlyMatchId || lineups.length > 0)) syncState.lineups_synced_at = now;
      if (fetchStats && playerResult.status === "fulfilled") {
        if (statsAvailable) {
          syncState.player_stats_synced_at = now;
          if (match.player_stats_retry_at) syncState.player_stats_retry_at = null;
          deferred.delete(match.id);
        } else if (verifyStats && !ctx.onlyMatchId) {
          const retryAt = playerStatsRetryAt(match, Date.parse(now));
          syncState.player_stats_retry_at = retryAt;
          deferred.set(match.id, retryAt);
        }
      }
      if (fetchTeamStats && teamResult.status === "fulfilled") syncState.team_stats_synced_at = now;
      if (Object.keys(syncState).length) {
        const { error: syncStateError } = await db.from("matches").update(syncState).eq("id", match.id);
        if (syncStateError) throw syncStateError;
      }
      if (ctx.onlyMatchId && fetchStats && playerResult.status === "fulfilled" && !syncState.player_stats_synced_at) {
        throw new Error("Performances joueurs incomplètes pour les deux équipes.");
      }
    }
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  }
  const detail = `${competition.name}: ${todo.length} matchs, ${teams} formations, ${players} joueurs, ${collectiveStats} lignes collectives${relinked ? `, ${relinked} reliés` : ""}${materialized ? `, ${materialized} fiches historiques créées` : ""}${identityConflicts ? ` · ${identityConflicts} identité(s) à vérifier` : ""}${deferred.size ? ` · ${deferred.size} feuille(s) individuelle(s) en attente du fournisseur` : ""}`;
  if (!ctx.drain) return detail;
  const remaining = Math.max(0, eligible.length - todo.length);
  const pending = new Set([...eligible.slice(todo.length).map((match) => match.id), ...deferred.keys()]).size;
  const total = Math.max(Number(ctx.resumeState?.total) || 0, pending, eligible.length);
  const retryAfter = !remaining && !moreRelinks && deferred.size
    ? new Date(Math.min(...Array.from(deferred.values(), (value) => Date.parse(value)))).toISOString()
    : null;
  await ctx.saveCheckpoint?.({ total });
  return {
    detail: `${detail} · ${pending} match(s) restant(s)`,
    complete: pending === 0 && !moreRelinks,
    progress: { current: total - pending, total, unit: "matchs détaillés" },
    ...(retryAfter ? { meta: { retryAfter } } : {}),
  };
}
