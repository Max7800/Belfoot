import { getProvider } from "./providers";
import { clearUnassignedPlayerStats, upsertPlayerMembership } from "./playerMemberships";
import { loadCompetitionSeasonClubIds } from "./seasonClubs";
import { birthExtPatch, providerIdentityPatch } from "@/lib/playerIdentity";
import { playerSnapshotPatch } from "@/lib/playerSnapshot";
import { isNationalTeam } from "./nationalClassification";
import { JPL_HISTORY_TARGET } from "@/lib/divisionHistoryTargets";
import { europeanSquadCoverageSince } from "./europeDetailScope";

async function mapWithConcurrency(items, limit, worker) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      await worker(item);
    }
  });
  await Promise.all(workers);
}

export async function syncSquads(db, competition, ctx = {}) {
  const provider = getProvider(competition.provider);
  if (!provider?.fetchSquadPlayers) return `${competition.name}: squad non supporté`;
  if (competition.ext?.coverage && competition.ext.coverage.players === false) return `${competition.name}: joueurs non couverts`;

  const season = (String(ctx.season ?? competition.ext?.season ?? "").match(/\d{4}/) || [])[0] || String(new Date().getFullYear());
  const { data: seasonRows, error: seasonsError } = await db.from("seasons").select("id,label").eq("competition_id", competition.id);
  if (seasonsError) throw seasonsError;
  const seasonRow = (seasonRows || []).find((row) => String(row.label || "").includes(season));
  let matchesQuery = db.from("matches").select("home_club_id,away_club_id,phase,status,kickoff").eq("competition_id", competition.id);
  if (seasonRow?.id) matchesQuery = matchesQuery.eq("season_id", seasonRow.id);
  const { data: ms, error: matchesError } = await matchesQuery;
  if (matchesError) throw matchesError;
  const matchClubIds = [...new Set((ms || []).flatMap((m) => [m.home_club_id, m.away_club_id]).filter(Boolean))];
  const clubIds = await loadCompetitionSeasonClubIds(db, competition, ctx.season, matchClubIds);
  if (!clubIds.length) return `${competition.name}: aucun club (fais d'abord l'import)`;
  const { data: clubs, error: clubsError } = await db.from("clubs").select("id,name,external_id,team_type,parent_club_id,national_category,ext").in("id", clubIds).order("id");
  if (clubsError) throw clubsError;

  const nowDate = new Date();
  const now = nowDate.toISOString();
  const currentSeasonStart = nowDate.getUTCMonth() >= 6 ? nowDate.getUTCFullYear() : nowDate.getUTCFullYear() - 1;
  const currentSeason = Number(season) === currentSeasonStart;
  const verifyLeague = currentSeason && seasonRow && competition.provider === "apifootball"
    && String(competition.external_id) === JPL_HISTORY_TARGET.externalId;
  let n = 0;
  let nationalTeamsSkipped = 0;
  // « Synchroniser ce club » : un seul club de la compétition (football.club-sync).
  const orderedClubs = ctx.onlyClubId ? (clubs || []).filter((club) => club.id === ctx.onlyClubId) : (clubs || []);
  if (ctx.onlyClubId && !orderedClubs.length) return `${competition.name}: ce club ne joue pas cette saison dans la compétition`;
  const startClubIndex = Math.max(0, Number(ctx.startClubIndex) || 0);
  const defaultBatchSize = ctx.pipelineRunId ? 1 : Math.max(1, orderedClubs.length);
  const maxBatchSize = ctx.pipelineRunId ? 5 : Math.max(1, orderedClubs.length);
  const clubBatchSize = Math.max(1, Math.min(Number(ctx.clubBatchSize) || defaultBatchSize, maxBatchSize));
  const changedClubs = new Set(ctx.europeChangedClubIds || []);
  let endClubIndex = startClubIndex;
  let processedClubs = 0;
  // Borner aussi les contrôles de clubs écartés : jamais un long balayage
  // sans limite dans une fonction en production.
  const scanLimit = ctx.optimizeEuropeanSquads ? Math.max(9, clubBatchSize * 3) : orderedClubs.length;
  const coveredClubs = new Set();
  if (ctx.optimizeEuropeanSquads && seasonRow?.id && (ms || []).length < 1000) {
    const thresholds = new Map();
    for (const club of orderedClubs.slice(startClubIndex, startClubIndex + scanLimit)) {
      const since = europeanSquadCoverageSince(club, ms || [], changedClubs, ctx.europeBaselineAt, ctx.incrementalEuropeanMain);
      if (since !== null) thresholds.set(club.id, since);
    }
    if (thresholds.size) {
      // Une seule lecture pour le lot. Une ligne absente laisse le club éligible.
      const { data: savedStats, error } = await db.from("player_season_stats").select("club_id,synced_at")
        .eq("competition_id", competition.id).eq("season_id", seasonRow.id)
        .in("club_id", [...thresholds.keys()]).gte("synced_at", ctx.europeBaselineAt);
      if (error) throw error;
      for (const row of savedStats || []) {
        if (Date.parse(row.synced_at) >= thresholds.get(row.club_id)) coveredClubs.add(row.club_id);
      }
    }
  }
  for (let clubIndex = startClubIndex; clubIndex < orderedClubs.length && processedClubs < clubBatchSize && clubIndex - startClubIndex < scanLimit; clubIndex++) {
    const club = orderedClubs[clubIndex];
    endClubIndex = clubIndex + 1;
    if (coveredClubs.has(club.id)) continue;
    const [seasonPlayers, currentPlayers] = await Promise.all([
      provider.fetchSquadPlayers({ external_id: club.external_id }, { ...ctx, season, leagueId: competition.external_id }),
      currentSeason && provider.fetchCurrentSquad
        ? provider.fetchCurrentSquad({ external_id: club.external_id }, { ...ctx, season })
        : Promise.resolve([]),
    ]);
    const seasonByExternalId = new Map((seasonPlayers || []).filter((player) => player.external_id).map((player) => [String(player.external_id), player]));
    const authoritativeCurrentSquad = currentSeason && (currentPlayers || []).length > 0;
    // Sélection nationale : identité et statistiques (parcours international) sont
    // mises à jour, mais jamais d'affectation de CLUB, de désactivation ni de
    // « club actuel ». Les convocations vivent dans national_team_callups. La
    // convocation du moment ne remplace donc pas la liste de la saison : les deux
    // sont réunies, pour garder les statistiques des joueurs non rappelés.
    const nationalTeam = isNationalTeam(club, competition);
    if (nationalTeam) nationalTeamsSkipped++;
    // Garder aussi les joueurs ayant quitté le club pendant la saison : ils
    // doivent figurer dans son historique, sans devenir membres actuels.
    const currentExternalIds = new Set((currentPlayers || []).filter((player) => player.external_id).map((player) => String(player.external_id)));
    const rosterSource = nationalTeam || authoritativeCurrentSquad
      ? [...(seasonPlayers || []), ...(currentPlayers || [])]
      : seasonPlayers;
    const players = [...new Map((rosterSource || []).filter((player) => player.external_id).map((player) => {
      const seasonPlayer = seasonByExternalId.get(String(player.external_id));
      return [String(player.external_id), {
        ...(seasonPlayer || {}),
        ...player,
        stats: seasonPlayer?.stats || null,
        seasonStatsSnapshot: seasonPlayer?.seasonStatsSnapshot || null,
        nationality: seasonPlayer?.nationality || player.nationality || null,
        birth_date: seasonPlayer?.birth_date || player.birth_date || null,
        birth_country: seasonPlayer?.birth_country || player.birth_country || null,
        birth_place: seasonPlayer?.birth_place || player.birth_place || null,
      }];
    })).values()];
    const externalIds = players.map((player) => player.external_id);
    const { data: existingRows, error: existingRowsError } = externalIds.length
      ? await db.from("players").select("id,locked,club_id,external_id,nationality,country,competition,first_name,ext").eq("source", competition.provider).in("external_id", externalIds)
      : { data: [], error: null };
    if (existingRowsError) throw existingRowsError;
    const { data: existingSeasonStats, error: existingSeasonStatsError } = verifyLeague
      ? await db.from("player_season_stats").select("player_id,ext,locked").eq("club_id", club.id)
        .eq("competition_id", competition.id).eq("season", season)
      : { data: [] };
    if (existingSeasonStatsError) throw existingSeasonStatsError;
    const seasonRowByPlayer = new Map((existingSeasonStats || []).map((row) => [row.player_id, row]));
    const existingByExternalId = new Map((existingRows || []).map((player) => [String(player.external_id), player]));

    if (authoritativeCurrentSquad && !nationalTeam) {
      const { data: currentMemberships, error: membershipsError } = await db.from("player_team_seasons")
        .select("id,external_id,locked")
        .eq("club_id", club.id)
        .eq("season_start_year", Number(season))
        .eq("source", competition.provider)
        .eq("active", true);
      if (membershipsError) throw membershipsError;
      const staleMembershipIds = (currentMemberships || [])
        .filter((membership) => !membership.locked && membership.external_id && !currentExternalIds.has(String(membership.external_id)))
        .map((membership) => membership.id);
      if (staleMembershipIds.length) {
        const { error } = await db.from("player_team_seasons").update({ active: false, synced_at: now, updated_at: now }).in("id", staleMembershipIds);
        if (error) throw error;
      }
    }

    await mapWithConcurrency(players, 8, async (p) => {
      const existing = existingByExternalId.get(String(p.external_id));
      const primaryClub = !["reserve", "u23", "youth", "women"].includes(club.team_type);
      const currentMember = nationalTeam || !authoritativeCurrentSquad || currentExternalIds.has(String(p.external_id));
      // Nationalité et date de naissance : jamais effacées par une valeur absente de
      // l'API (l'effectif actuel /players/squads n'en fournit pas), jamais remplacées
      // si elles ont été fixées dans l'administration.
      const identity = providerIdentityPatch(existing, { nationality: p.nationality, birth_date: p.birth_date, name: p.name, first_names: p.first_names, photo_url: p.photo_url });
      const patch = { source: competition.provider, external_id: p.external_id, ...identity, ...birthExtPatch(existing, p), ...(currentMember ? { position: p.position, age: p.age } : {}), ...(nationalTeam || !currentMember ? {} : playerSnapshotPatch({ existing, club, competition, season, primaryClub })), synced_at: now };
      let pid = existing?.id;
      if (existing && !existing.locked) {
        const { error } = await db.from("players").update(patch).eq("id", existing.id);
        if (error) throw error;
      } else if (!existing) {
        const { data: ins, error } = await db.from("players").insert({ ...patch, active: currentMember, tracked: false }).select("id").single();
        if (error) throw error;
        pid = ins?.id;
      }
      if (pid) await Promise.all([
        p.stats && !seasonRowByPlayer.get(pid)?.locked ? (async () => {
          await clearUnassignedPlayerStats(db, { playerId: pid, competitionId: competition.id, season });
          const snapshot = verifyLeague && p.seasonStatsSnapshot ? {
            ext: { ...(seasonRowByPlayer.get(pid)?.ext || {}), provider_season_snapshot: {
              endpoint: "/players", synced_at: now, statistics: p.seasonStatsSnapshot,
            } },
          } : {};
          const { error } = await db.from("player_season_stats").upsert({ player_id: pid, club_id: club.id, season_id: seasonRow?.id || null, competition_id: competition.id, season, ...p.stats, ...snapshot, source: competition.provider, external_id: p.external_id, synced_at: now }, { onConflict: "player_id,club_id,competition_id,season" });
          if (error) throw new Error(`${competition.name}: stats ${p.name}: ${error.message}`);
        })() : Promise.resolve(),
        nationalTeam ? Promise.resolve() : upsertPlayerMembership(db, {
          playerId: pid,
          club,
          season,
          source: competition.provider,
          externalId: p.external_id,
          position: p.position,
          shirtNumber: p.number ?? null,
          isPrimary: primaryClub,
          active: currentMember,
          ext: p.ext || {},
          syncedAt: now,
        }),
      ]);
      n++;
    });
    await ctx.saveClubCheckpoint?.(clubIndex + 1);
    processedClubs++;
  }
  const complete = endClubIndex >= orderedClubs.length;
  if (complete && verifyLeague) {
    const { error } = await db.rpc("reconcile_pro_league_season_stats", { target_season_id: seasonRow.id });
    if (error) throw new Error(`${competition.name}: réconciliation des statistiques : ${error.message}`);
  }
  return {
    detail: `${competition.name}: ${n} joueurs (+ stats saison) · clubs ${endClubIndex}/${orderedClubs.length}${nationalTeamsSkipped ? ` · ${nationalTeamsSkipped} sélection(s) : aucune affectation de club` : ""}`,
    complete,
    progress: { current: endClubIndex, total: orderedClubs.length, unit: "clubs" },
  };
}
