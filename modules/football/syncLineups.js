import { getProvider } from "./providers";
import { seasonLabel } from "./season";
import { idMapByExternalIds, selectAllPages } from "./sync";
import { isLeaseLost } from "@/lib/runLease";
import { loadPendingDetails } from "./detailQueue";

function coverageFlags(competition) {
  const fixtures = competition.ext?.coverage?.fixtures || {};
  return {
    lineups: fixtures.lineups !== false,
    playerStats: fixtures.statistics_players !== false,
    teamStats: fixtures.statistics_fixtures !== false,
  };
}

export async function syncLineups(db, competition, ctx = {}) {
  const provider = getProvider(competition.provider);
  if (!provider?.fetchMatchLineups && !provider?.fetchMatchPlayerStats && !provider?.fetchMatchTeamStats) return `${competition.name}: données de match non supportées`;

  const coverage = coverageFlags(competition);
  const canLineups = coverage.lineups && !!provider.fetchMatchLineups;
  const canStats = coverage.playerStats && !!provider.fetchMatchPlayerStats;
  const canTeamStats = coverage.teamStats && !!provider.fetchMatchTeamStats;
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
  const { data: candidates, error: matchesError } = await db.from("matches")
    .select("id,external_id,competition_id,status,kickoff,home_club_id,away_club_id,lineups_synced_at,player_stats_synced_at,team_stats_synced_at")
    .eq("competition_id", competition.id)
    .eq("season_id", season.id)
    .in("status", ctx.drain ? ["finished"] : ["finished", "live"])
    .not("external_id", "is", null)
    .order("kickoff", { ascending: false })
    .limit(500);
  if (matchesError) throw matchesError;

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
  const { data: unresolvedRows, error: unresolvedError } = nationalTeamIds.size
    ? await db.from("match_player_stats")
      .select("id,match_id,club_id,player_external_id,player_name,number,position,starter,minutes,ext,locked")
      .eq("competition_id", competition.id)
      .in("match_id", candidates.map((match) => match.id))
      .in("club_id", [...nationalTeamIds])
      .eq("locked", false)
      .is("player_id", null)
      .not("player_external_id", "is", null)
      .limit(20)
    : { data: [], error: null };
  if (unresolvedError) throw unresolvedError;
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
  const pending = await loadPendingDetails(db, { competitionId: competition.id, seasonId: season.id, kind: "lineups", includeLive: !ctx.drain, coverage: { lineups: canLineups, playerStats: canStats, teamStats: canTeamStats }, limit: cap });
  const todo = pending.rows;
  if (!todo.length) {
    const detail = `${competition.name}: compositions déjà à jour${relinked ? `, ${relinked} joueurs reliés` : ""}${materialized ? `, ${materialized} fiches historiques créées` : ""}`;
    return ctx.drain ? { detail, complete: !moreRelinks, progress: { current: 0, total: 0, unit: "matchs détaillés" } } : detail;
  }

  let teams = 0;
  let players = 0;
  let collectiveStats = 0;
  for (const match of todo) {
    const fetchLineups = canLineups && (match.status === "live" || !match.lineups_synced_at);
    const fetchStats = canStats && (match.status === "live" || !match.player_stats_synced_at);
    const fetchTeamStats = canTeamStats && (match.status === "live" || !match.team_stats_synced_at);
    const results = await Promise.allSettled([
      fetchLineups ? provider.fetchMatchLineups({ external_id: match.external_id }, providerCtx) : Promise.resolve([]),
      fetchStats ? provider.fetchMatchPlayerStats({ external_id: match.external_id }, providerCtx) : Promise.resolve([]),
      fetchTeamStats ? provider.fetchMatchTeamStats({ external_id: match.external_id }, providerCtx) : Promise.resolve([]),
    ]);
    // Perte de bail sur l'un des trois appels : arrêt AVANT toute écriture de ce match.
    const leaseLost = results.find((result) => result.status === "rejected" && isLeaseLost(result.reason));
    if (leaseLost) throw leaseLost.reason;
    const [lineupResult, playerResult, teamResult] = results;
    const lineups = lineupResult.status === "fulfilled" ? lineupResult.value : [];
    const stats = playerResult.status === "fulfilled" ? playerResult.value : [];
    const teamStats = teamResult.status === "fulfilled" ? teamResult.value : [];
    const now = new Date().toISOString();
    // Correspondances limitées aux équipes et joueurs de CE match.
    const matchPlayerExternalIds = [...lineups.flatMap((team) => (team.players || []).map((row) => row.player_ext)), ...stats.map((row) => row.player_ext)];
    const [clubMap, matchPlayerMap] = await Promise.all([
      idMapByExternalIds(db, "clubs", competition.provider, [...lineups, ...stats, ...teamStats].map((row) => row.team_ext)),
      idMapByExternalIds(db, "players", competition.provider, matchPlayerExternalIds),
    ]);
    const { data: lockedLineups, error: lockedLineupsError } = await db.from("match_lineups").select("club_id").eq("match_id", match.id).eq("locked", true);
    if (lockedLineupsError) throw lockedLineupsError;
    const lockedClubIds = new Set((lockedLineups || []).map((row) => row.club_id));
    const { data: lockedPlayers, error: lockedPlayersError } = await db.from("match_player_stats").select("player_external_id").eq("match_id", match.id).eq("locked", true);
    if (lockedPlayersError) throw lockedPlayersError;
    const lockedPlayerIds = new Set((lockedPlayers || []).map((row) => row.player_external_id));
    const { data: lockedCallups, error: lockedCallupsError } = await db.from("national_match_callups").select("player_id").eq("match_id", match.id).eq("locked", true);
    if (lockedCallupsError) throw lockedCallupsError;
    const lockedCallupPlayerIds = new Set((lockedCallups || []).map((row) => row.player_id));
    const existingRows = await selectAllPages(() => db.from("match_player_stats").select("id,player_external_id,number,position,grid,starter,substitute,captain,minutes,rating,goals,assists,saves,goals_conceded,yellow,red").eq("match_id", match.id).eq("source", competition.provider).order("id"));
    const existingByPlayer = new Map(existingRows.map((row) => [String(row.player_external_id), row]));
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
    const lineupPlayerKeys = new Set(lineups.flatMap((team) => (team.players || []).map((row) => `${row.team_ext}:${row.player_ext}`)));
    const statPlayerKeys = new Set(stats.map((row) => `${row.team_ext}:${row.player_ext}`));
    for (const row of lineups.flatMap((team) => team.players || [])) merged.set(`${row.team_ext}:${row.player_ext}`, row);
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
      const clubId = clubMap[row.team_ext] || null;
      const playerId = matchPlayerMap[row.player_ext] || playerMap[row.player_ext] || null;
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
        grid: row.grid || null,
        starter: !!row.starter,
        substitute: row.substitute ?? !row.starter,
        captain: !!row.captain,
        minutes: row.minutes ?? null,
        rating: row.rating ?? null,
        goals: row.goals || 0,
        assists: row.assists || 0,
        saves: row.saves || 0,
        goals_conceded: row.goals_conceded ?? null,
        yellow: row.yellow || 0,
        red: row.red || 0,
        source: competition.provider,
        synced_at: now,
        ext: row.ext || {},
      };
      const existing = existingByPlayer.get(String(row.player_ext));
      const rowKey = `${row.team_ext}:${row.player_ext}`;
      // Une réponse partielle ne doit pas effacer une composition ou des
      // statistiques déjà enregistrées par l'autre endpoint.
      if (existing && !lineupPlayerKeys.has(rowKey)) {
        for (const key of ["number", "position", "grid", "starter", "substitute", "captain"]) payload[key] = existing[key];
      }
      if (existing && !statPlayerKeys.has(rowKey)) {
        for (const key of ["minutes", "rating", "goals", "assists", "saves", "goals_conceded", "yellow", "red"]) payload[key] = existing[key];
      }
      playerRows.set(row.player_ext, payload);
      if (clubId && playerId && nationalTeamIds.has(clubId) && !lockedCallupPlayerIds.has(playerId)) {
        const callupStatus = payload.starter ? "started" : (Number(payload.minutes) > 0 ? "played" : "bench");
        callupRows.set(playerId, {
          match_id: match.id,
          national_team_id: clubId,
          player_id: playerId,
          status: callupStatus,
          shirt_number: payload.number,
          position: payload.position,
          source: competition.provider,
          external_id: payload.player_external_id,
          ext: payload.ext,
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
      const shape = `${"club_id" in payload}:${"player_id" in payload}`;
      if (!shapes.has(shape)) shapes.set(shape, []);
      shapes.get(shape).push(payload);
    }
    for (const rows of shapes.values()) {
      const { error } = await db.from("match_player_stats").upsert(rows, { onConflict: "match_id,source,player_external_id" });
      if (error) throw error;
    }
    if (callupRows.size) {
      const { error: callupError } = await db.from("national_match_callups").upsert([...callupRows.values()], { onConflict: "match_id,player_id" });
      if (callupError) throw callupError;
    }
    if (fetchTeamStats && teamResult.status === "fulfilled" && teamStats.length) {
      const rows = teamStats.map((row) => ({
        ...row,
        club_id: clubMap[row.team_ext] || null,
        team_ext: undefined,
      })).filter((row) => row.club_id);
      if (rows.length !== teamStats.length) throw new Error("Statistiques collectives : équipe non reconnue, données conservées");
      // Une réponse ne contenant qu'une équipe n'autorise pas à supprimer les
      // lignes de l'autre. Le RPC est un remplacement complet pour cette source :
      // lui transmettre également les lignes existantes des équipes absentes.
      if (rows.length === 1) {
        const saved = await selectAllPages(() => db.from("match_team_stats")
          .select("id,club_id,possession,shots_total,shots_on_goal,shots_off_goal,shots_blocked,shots_inside_box,shots_outside_box,fouls,corners,offsides,yellow,red,goalkeeper_saves,passes_total,passes_accurate,pass_accuracy,expected_goals,ext")
          .eq("match_id", match.id).eq("source", competition.provider).order("id"));
        const received = new Set(rows.map((row) => row.club_id));
        for (const previous of saved) {
          if (received.has(previous.club_id)) continue;
          rows.push(previous);
        }
      }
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
    if (match.status === "finished") {
      const syncState = {};
      if (fetchLineups && lineupResult.status === "fulfilled") syncState.lineups_synced_at = now;
      if (fetchStats && playerResult.status === "fulfilled") syncState.player_stats_synced_at = now;
      if (fetchTeamStats && teamResult.status === "fulfilled") syncState.team_stats_synced_at = now;
      const { error: syncStateError } = await db.from("matches").update(syncState).eq("id", match.id);
      if (syncStateError) throw syncStateError;
    }
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  }
  const detail = `${competition.name}: ${todo.length} matchs, ${teams} formations, ${players} joueurs, ${collectiveStats} lignes collectives${relinked ? `, ${relinked} reliés` : ""}${materialized ? `, ${materialized} fiches historiques créées` : ""}`;
  if (!ctx.drain) return detail;
  const total = Number(ctx.resumeState?.total) || pending.count;
  const remaining = Math.max(0, pending.count - todo.length);
  await ctx.saveCheckpoint?.({ total });
  return {
    detail: `${detail} · ${remaining} match(s) restant(s)`,
    complete: remaining === 0 && !moreRelinks,
    progress: { current: Math.max(0, total - remaining), total, unit: "matchs détaillés" },
  };
}
