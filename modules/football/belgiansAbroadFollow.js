// Suivi match par match des Belges à l'étranger, y compris dans les
// championnats que Belfoot n'importe pas (niveau 2, demandé le 28/10/2026).
//
// Un passage (job football.abroad-follow, lancé par la tâche planifiée) :
//   1. programme d'UN championnat suivi dû (une fois par jour et par
//      championnat) : un appel donne les 2 derniers jours et les 7 prochains ;
//      seuls les matchs des clubs où jouent des Belges sont enregistrés, dans
//      une compétition masquée ;
//   2. feuilles des matchs terminés de ces clubs (compositions, statistiques
//      joueurs et collectives, faits), 2 matchs au plus ;
//   3. balayage continu des championnats pour trouver de nouveaux Belges :
//      un cycle complet par semaine pendant le mercato, toutes les deux
//      semaines sinon (modules/football/scanBelgians.js).
// État : site_settings.football_abroad_follow_state.
import { getProvider } from "./providers";
import { ensureCompetitions, ensureExternalReferences, idMapByExternalIds, loadByExternalIds, upsertExternal } from "./sync";
import { ensureSeason, seasonLabel } from "./season";
import { resolveMatches } from "./syncCompetition";
import { syncLineups } from "./syncLineups";
import { syncEvents } from "./syncEvents";
import { rereadIncompleteSheet } from "./rereadSheets";
import { VERIFY_PER_RUN, verifyPlayerClubs } from "./verifyPlayerClubs";
import { fillClubCountry, transferPeriod, watchTransfers } from "./transferWatch";
import { SCAN_LEAGUES, scanBelgians, scanSeason } from "./scanBelgians";
import { syncPlayerCareers } from "./syncPlayerCareers";
import { readUnscannedSeason } from "./unscannedSeasons";
import { syncBelgianSeasonStats } from "./belgianSeasonStats";
import { VERIFIED_RESERVES, VERIFIED_BACKFILL_PER_CALENDAR, verifiedHistoricalFixtures } from "./abroadCalendarAudit";
import { readAll } from "@/lib/readAll";
import { updateSiteSettings } from "@/lib/siteSettings";
import { readSettingsKeys } from "@/lib/settingsKeys";
import { nextCopiedSeason, recalcLeagueSeason } from "./recalcCopiedSeasons";
import { isLeaseLost } from "@/lib/runLease";

export const FIXTURES_EVERY_HOURS = 20;
// Programme en échec (API indisponible, abonnement coupé le 28/10/2026) : retenté après 2 h.
export const FIXTURES_RETRY_HOURS = 2;
// Deux feuilles d'ordinaire (dont les nouveaux essais), quatre tant que des matchs
// jamais demandés attendent : au 22/12/2026, 16 patientaient deux jours après le week-end.
export const DETAIL_MATCHES_PER_RUN = 2;
export const DETAIL_BACKLOG_PER_RUN = 4;
const DETAIL_BACKLOG_MARGIN_MS = 12000;
const DETAIL_GRACE_MS = 6000;
// Recalcul d'une saison copiée : 17 appels par quatre, puis une centaine d'écritures.
const RECALC_CALLS = 20;
const RECALC_MARGIN_MS = 28000;
// Budget des passages ordinaires : les historiques ne profitent pas du surplus
// accordé aux feuilles en attente.
const HISTORY_CALLS_CEILING = 12;
// Fin de match présumée ; relecture anticipée au plus toutes les 3 h par championnat.
const MATCH_ENDED_MS = 135 * 60000;
const ENDED_REREAD_MS = 3 * 3600000;
const OVERDUE_MS = 48 * 3600000;
export const DETAIL_LOOKBACK_DAYS = 21;
const RECOVERY_ATTEMPT_CAP = 6;

// Un flux absent pendant plusieurs jours ne doit pas monopoliser la file.
export function detailRetryHours(count, kickoff, now, eventsReady) {
  const age = now - Date.parse(kickoff);
  if (count === 1 && age >= 0 && age < 3 * 3600000) return 1;
  if (count >= RECOVERY_ATTEMPT_CAP && eventsReady) return 7 * 24;
  return Math.min(24, 2 ** count);
}
export const SCAN_PAGES_PER_FOLLOW = 3;
const DAY = 86400000;

const DOMESTIC_CUPS = [
  { id: "90", name: "Coupe des Pays-Bas", country: "Netherlands", domesticLeagues: ["88", "89"] },
  { id: "66", name: "Coupe de France", country: "France", domesticLeagues: ["61", "62", "63"] },
  { id: "48", name: "Coupe de la Ligue (Angleterre)", country: "England", domesticLeagues: ["39", "40", "41", "42"] },
  { id: "143", name: "Coupe du Roi", country: "Spain", domesticLeagues: ["140", "141"] },
  { id: "45", name: "FA Cup", country: "England", domesticLeagues: ["39", "40", "41", "42"] },
];

// Mercato (juillet-août, janvier) : un cycle de balayage par semaine ; sinon deux semaines.
export const scanIntervalDays = (now = new Date()) => ([0, 6, 7].includes(now.getUTCMonth()) ? 7 : 14);


// Championnats et clubs à suivre, d'après les Belges trouvés par le balayage.
export function followTargets(players = [], clubs = {}, now = new Date()) {
  const leagues = new Map();
  for (const player of players) {
    const stats = player.ext?.league_stats;
    const club = clubs[player.club_id];
    if (!stats?.league_id || !club?.external_id || club.team_type === "national") continue;
    // Un instantané d'un ancien club ne doit pas inscrire le club actuel dans
    // son championnat ou sa coupe. Le championnat national connu du club actuel
    // peut prendre le relais ; sinon la cible reste à qualifier, sans deviner.
    const snapshotMatchesClub = !stats.club_id || String(stats.club_id) === String(player.club_id);
    const domestic = club.ext?.domestic_league;
    const knownDomestic = SCAN_LEAGUES.find((league) => league.id === String(domestic?.id));
    const candidate = snapshotMatchesClub
      ? { id: stats.league_id, name: stats.league, country: stats.country, logo: stats.league_logo }
      : knownDomestic ? domestic : null;
    if (!candidate) continue;
    const known = SCAN_LEAGUES.find((league) => league.id === String(candidate.id));
    const country = candidate.country || known?.country || null;
    const clubCountry = club.ext?.country;
    if (clubCountry && country && String(clubCountry).toLowerCase() !== String(country).toLowerCase()) continue;
    const entry = leagues.get(String(candidate.id)) || { id: String(candidate.id), name: candidate.name || known?.name || "Championnat", country, logo: candidate.logo || null, calendar: Boolean(known?.calendar), clubs: new Set() };
    entry.clubs.add(String(club.external_id));
    leagues.set(entry.id, entry);
  }
  const targets = [...leagues.values()];
  for (const { domesticLeagues, ...cup } of DOMESTIC_CUPS) {
    const clubIds = domesticLeagues.flatMap((id) => [...(leagues.get(id)?.clubs || [])]);
    if (clubIds.length) targets.push({ ...cup, type: "cup", clubs: new Set(clubIds) });
  }
  // Réserves vérifiées séparément : on garde l'équipe principale du joueur,
  // et on n'inscrit pas automatiquement les réserves dans les coupes.
  for (const reserve of VERIFIED_RESERVES) {
    const player = players.find((p) => p.id === reserve.playerId);
    if (!player || String(clubs[player.club_id]?.external_id) !== reserve.primaryClub) continue;
    const league = SCAN_LEAGUES.find((item) => item.id === reserve.league);
    if (!league || scanSeason(league, now) !== reserve.season) continue;
    let entry = leagues.get(league.id);
    if (!entry) {
      entry = { ...league, calendar: Boolean(league.calendar), clubs: new Set() };
      leagues.set(league.id, entry);
      targets.push(entry);
    }
    entry.clubs.add(reserve.club);
  }
  return targets;
}

// Championnat dont le programme est à relire. Un seul par passage, dans l'ordre :
// coupe jamais lue, championnat oublié depuis 48 h, match présumé fini depuis la
// dernière lecture (`ended` : heure de fin par championnat, la plus ancienne
// attente d'abord), puis lecture quotidienne (plus de 20 h).
export function dueLeague(targets, state = {}, now = Date.now(), ended = {}) {
  const last = (id) => Date.parse(state[id]?.fixturesAt || "") || 0;
  const wait = (id) => (state[id]?.error ? FIXTURES_RETRY_HOURS : FIXTURES_EVERY_HOURS) * 3600000;
  const due = targets.filter((target) => now - last(target.id) >= wait(target.id));
  const oldest = due.sort((a, b) => last(a.id) - last(b.id))[0] || null;
  const finished = targets.filter((target) => ended[target.id] && !state[target.id]?.error && now - last(target.id) >= ENDED_REREAD_MS)
    .sort((a, b) => ended[a.id] - ended[b.id])[0];
  return due.find((target) => target.type === "cup" && !last(target.id))
    || (oldest && last(oldest.id) && now - last(oldest.id) >= OVERDUE_MS ? oldest : null)
    || finished || oldest;
}

// Matchs commencés depuis 2 h 15 et toujours pas terminés chez nous, si le
// programme n'a pas été relu depuis. Après lecture, un report ne revient pas.
export function endedSinceRead(matches = [], leagues = {}, now = Date.now()) {
  const byCompetition = new Map(Object.entries(leagues).filter(([, entry]) => entry?.competitionId).map(([id, entry]) => [entry.competitionId, { id, readAt: Date.parse(entry.fixturesAt || "") || 0 }]));
  const ended = {};
  for (const match of matches) {
    const league = byCompetition.get(match.competition_id);
    const endedAt = Date.parse(match.kickoff) + MATCH_ENDED_MS;
    if (!league || !(endedAt <= now) || endedAt <= league.readAt) continue;
    ended[league.id] = Math.min(ended[league.id] ?? Infinity, endedAt);
  }
  return ended;
}

// Balayage continu : premier passage = le pipeline manuel vient de tourner ;
// cycle en cours = on avance ; cycle fini = on attend l'intervalle.
export function scanStep(scan = null, now = new Date()) {
  if (!scan) return { run: false, next: { leagueIndex: 0, page: 1, cycleStartedAt: now.toISOString(), cycleCompletedAt: now.toISOString() } };
  if (!scan.cycleCompletedAt || Date.parse(scan.cycleCompletedAt) < Date.parse(scan.cycleStartedAt || 0)) return { run: true, next: scan };
  if (now.getTime() - (Date.parse(scan.cycleStartedAt || "") || 0) >= scanIntervalDays(now) * DAY) {
    return { run: true, next: { leagueIndex: 0, page: 1, cycleStartedAt: now.toISOString(), cycleCompletedAt: null } };
  }
  return { run: false, next: scan };
}

async function importFixtures(db, provider, target, now, ctx, previous = {}) {
  const initial = previous.matches == null;
  const season = scanSeason(target, now);
  // Saison complète du championnat (même appel que la synchro des résultats) puis
  // fenêtre filtrée ici : l'appel par dates (from/to) est refusé par l'API avec
  // l'abonnement actuel (« Free plans do not have access to this season », 28/10/2026).
  const fixtures = await provider.fetchMatches({ external_id: target.id, ext: { season: String(season) } }, { ...ctx, season: String(season) });
  // Premier passage réussi d'une coupe nouvellement suivie : rattraper la
  // fenêtre de feuilles existante, sans appel fournisseur supplémentaire.
  const from = now.getTime() - (target.type === "cup" ? (initial ? DETAIL_LOOKBACK_DAYS : 7) : 2) * DAY;
  const to = now.getTime() + 7 * DAY;
  // Le fournisseur renvoie déjà la saison entière : réconcilier aussi les
  // anciens matchs en base dont le statut est resté bloqué après une fenêtre
  // manquée. Ne pas importer pour autant l'intégralité des anciens calendriers.
  const competitionId = previous.competitionId;
  const seasonStart = `${season}-${target.calendar ? "01" : "07"}-01T00:00:00.000Z`;
  const { data: stale, error: staleError } = competitionId
    ? await db.from("matches").select("id,external_id,kickoff").eq("competition_id", competitionId)
      .eq("source", "apifootball").eq("locked", false).in("status", ["scheduled", "live", "postponed"])
      .not("external_id", "is", null).gte("kickoff", seasonStart).lt("kickoff", new Date(from).toISOString())
      .order("kickoff", { ascending: false }).limit(100)
    : { data: [], error: null };
  if (staleError) throw staleError;
  const staleIds = new Map((stale || []).map((match) => [String(match.external_id), match.id]));
  // Seules des rencontres absentes et confirmées par un calendrier officiel
  // peuvent dépasser l'ancienne fenêtre. Pas de nouvel appel fournisseur.
  const audit = verifiedHistoricalFixtures(target, season, fixtures, from);
  const knownAudit = await loadByExternalIds(db, "matches", "apifootball", audit.fixtures.map((match) => match.external_id),
    "id,external_id,locked,competition_id,kickoff,status,player_stats_synced_at,events_synced_at");
  // À la reprise après interruption, une rencontre ajoutée mais pas encore
  // enregistrée dans la file peut être reprise aussi, une seule fois.
  const processed = new Set(previous.verifiedBackfillIds || []);
  const selectedAudit = audit.fixtures.filter((match) => {
    const id = String(match.external_id);
    const existing = knownAudit.get(id);
    return !processed.has(id) && (!existing || (!existing.locked && existing.competition_id === competitionId
      && existing.status === "finished" && (!existing.player_stats_synced_at || !existing.events_synced_at)));
  }).slice(0, VERIFIED_BACKFILL_PER_CALENDAR);
  const newAuditIds = new Set(selectedAudit.filter((match) => !knownAudit.has(String(match.external_id))).map((match) => String(match.external_id)));
  const relevant = fixtures.filter((match) => {
    if (!target.clubs.has(String(match.home_ext)) && !target.clubs.has(String(match.away_ext))) return false;
    const kickoff = Date.parse(match.kickoff || "");
    return (kickoff >= from && kickoff <= to) || newAuditIds.has(String(match.external_id))
      || (staleIds.has(String(match.external_id)) && match.status === "finished" && Number.isFinite(kickoff) && kickoff <= now.getTime());
  });
  if (!relevant.length && !selectedAudit.length) return { season, imported: 0, competitionId: null, verifiedBackfillIds: [...processed], auditUnmatched: audit.unmatched };
  const competitions = await ensureCompetitions(db, "apifootball", [{ external_id: target.id, name: target.name, logo_url: target.logo, competition_type: target.type || "league", competition_scope: "etranger", ext: { country: target.country, season: String(season), imported_for: "belgians-abroad" } }]);
  const competition = competitions.get(target.id);
  if (target.type === "cup" && (competition.competition_type !== "cup" || competition.competition_scope !== "etranger")) {
    const { error } = await db.from("competitions").update({ competition_type: "cup", competition_scope: "etranger" })
      .eq("id", competition.id).eq("provider", "apifootball").eq("public_visible", false);
    if (error) throw error;
  }
  const seasonRow = await ensureSeason(db, competition.id, String(season));
  const missing = relevant.flatMap((match) => [{ external_id: match.home_ext, name: match.home_name, logo_url: match.home_logo }, { external_id: match.away_ext, name: match.away_name, logo_url: match.away_logo }]);
  // Clubs absents insérés avec nom et logo : sans nom, la base refusait l'insertion
  // (Eerste Divisie, 28/10/2026). Un club existant garde son nom français.
  await ensureExternalReferences(db, "clubs", "apifootball", missing);
  const clubMap = await idMapByExternalIds(db, "clubs", "apifootball", missing.map((club) => club.external_id));
  const rows = resolveMatches(relevant, competition.id, seasonRow.id, clubMap);
  await upsertExternal(db, "matches", "apifootball", rows, ["competition_id", "season_id", "home_club_id", "away_club_id", "home_score", "away_score", "status", "minute", "kickoff", "matchday", "round_raw", "phase", "round_number"]);
  const historical = await loadByExternalIds(db, "matches", "apifootball", selectedAudit.map((match) => match.external_id),
    "id,external_id,locked,competition_id,kickoff,status");
  const backfilled = [];
  for (const [externalId, match] of historical) {
    if (match.locked || match.competition_id !== competition.id || match.status !== "finished") continue;
    processed.add(externalId);
    backfilled.push({ id: match.id, kickoff: match.kickoff });
  }
  const recovered = rows.filter((match) => match.status === "finished" && staleIds.has(String(match.external_id)));
  return { season, imported: rows.length, competitionId: competition.id, backfilled, verifiedBackfillIds: [...processed], auditUnmatched: audit.unmatched, recovered: recovered.map((match) => ({
    id: staleIds.get(String(match.external_id)), kickoff: match.kickoff,
  })) };
}

export async function followBelgiansAbroad(db, ctx = {}) {
  const provider = getProvider("apifootball");
  const now = ctx.now || new Date();
  const deadline = Number(ctx.deadline) || Infinity;
  const settings = await readSettingsKeys(db, ["football_abroad_follow_state", "football_history_pause_until", "football_jpl_history_enabled"]);
  const state = { leagues: {}, ...(settings.football_abroad_follow_state || {}) };
  const notes = [];
  const recoveries = { ...(state.recoveries || {}) };

  // Saisons passées envoyées deux fois par le fournisseur : une saison de championnat
  // recalculée depuis ses feuilles occupe tout le passage (17 appels) ; le suivi reprend au
  // suivant. Trois saisons au total, puis une vérification par jour sans appel.
  if (provider?.fetchSeasonSheets && (Number(ctx.requestLimit) || 0) >= RECALC_CALLS && Date.now() < deadline - RECALC_MARGIN_MS
    && now.getTime() - (Date.parse(state.copiedSeasonsAt || "") || 0) >= DAY) {
    let next = null;
    try { next = await nextCopiedSeason(db, state.copiedSeasons); }
    catch (error) { if (isLeaseLost(error)) throw error; notes.push(`saisons copiées non lues (${String(error?.message || error).slice(0, 80)})`); }
    if (next) {
      const label = `${next.competition.name} ${next.season}-${Number(next.season) + 1}`;
      const tries = (Number(state.copiedSeasons?.[next.key]?.tries) || 0) + 1;
      let entry, note;
      try {
        const result = await recalcLeagueSeason(db, provider, next, { ...ctx, providerTimeoutMs: 20000, providerAttempts: 1 }, now);
        entry = { ...result, finished: true };
        note = result.refused ? `${label} : non recalculée, contrôle ${result.control}` : `${label} : ${result.corrected} bilan(s) recalculé(s), ${result.kept} à vérifier, contrôle ${result.control}`;
      } catch (error) {
        if (isLeaseLost(error)) throw error;
        entry = { error: String(error?.message || error).slice(0, 160) };
        note = `${label} : recalcul en échec (${entry.error})`;
      }
      state.copiedSeasons = { ...(state.copiedSeasons || {}), [next.key]: { at: now.toISOString(), label, tries, ...entry } };
      await updateSiteSettings(db, { football_abroad_follow_state: state });
      return { detail: note, complete: true, meta: { recalculated: next.key } };
    }
    if (!notes.length) state.copiedSeasonsAt = now.toISOString();
  }

  // Belges trouvés par le balayage et leurs clubs.
  const { data: players, error: playersError } = await readAll(() => db.from("players").select("id,club_id,ext").eq("tracked", true).eq("active", true).not("ext->league_stats", "is", null));
  if (playersError) throw playersError;
  const clubIds = [...new Set((players || []).map((player) => player.club_id).filter(Boolean))];
  const { data: clubRows, error: clubsError } = clubIds.length ? await readAll(() => db.from("clubs").select("id,external_id,team_type,ext").in("id", clubIds)) : { data: [] };
  if (clubsError) throw clubsError;
  const targets = followTargets(players || [], Object.fromEntries((clubRows || []).map((club) => [club.id, club])), now);

  // 1. Programme d'un championnat.
  const knownCompetitions = targets.map((item) => state.leagues[item.id]?.competitionId).filter(Boolean);
  const { data: started, error: startedError } = knownCompetitions.length && Date.now() < deadline
    ? await db.from("matches").select("competition_id,kickoff").in("competition_id", knownCompetitions).in("status", ["scheduled", "live"])
      .gte("kickoff", new Date(now.getTime() - 3 * DAY).toISOString()).lte("kickoff", new Date(now.getTime() - MATCH_ENDED_MS).toISOString())
    : { data: [], error: null };
  if (startedError) throw startedError;
  const target = dueLeague(targets, state.leagues, now.getTime(), endedSinceRead(started || [], state.leagues, now.getTime()));
  if (target && Date.now() < deadline) {
    try {
      const result = await importFixtures(db, provider, target, now, ctx, state.leagues[target.id]);
      for (const match of [...(result.recovered || []), ...(result.backfilled || [])]) {
        // Les dates encore dans la fenêtre normale passent par la file existante.
        if (Date.parse(match.kickoff) < now.getTime() - DETAIL_LOOKBACK_DAYS * DAY) recoveries[match.id] = match.kickoff;
      }
      if (result.recovered?.length) notes.push(`${result.recovered.length} ancien(s) statut(s) réconcilié(s)`);
      if (result.backfilled?.length) notes.push(`${result.backfilled.length} ancienne(s) rencontre(s) vérifiée(s) à compléter`);
      if (result.auditUnmatched) notes.push(`${result.auditUnmatched} résultat(s) officiel(s) non concordant(s) avec le flux, à qualifier`);
      // Compétition mémorisée : elle peut exister avant le suivi (créée par les carrières).
      state.leagues = { ...state.leagues, [target.id]: { fixturesAt: now.toISOString(), matches: result.imported, competitionId: result.competitionId || state.leagues[target.id]?.competitionId || null,
        ...(result.verifiedBackfillIds?.length ? { verifiedBackfillIds: result.verifiedBackfillIds } : {}) } };
      notes.push(`${target.name} : ${result.imported} match(s) de Belges`);
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      // Programme refusé par l'API (constaté le 28/10/2026 : « Free plans do not
      // have access to this season ») : noté avec la requête, reporté au
      // lendemain, sans bloquer les feuilles de match ni le balayage.
      const message = `${target.name} (${target.id}, saison ${scanSeason(target, now)}) : ${String(error?.message || error).slice(0, 160)}`;
      state.leagues = { ...state.leagues, [target.id]: { ...(state.leagues[target.id] || {}), fixturesAt: now.toISOString(), error: message } };
      notes.push(`programme en échec — ${message}`);
    }
  }

  // 2. Feuilles des matchs terminés des Belges (compétitions masquées du suivi).
  const followedIds = [...new Set(Object.values(state.leagues).map((entry) => entry.competitionId).filter(Boolean))];
  const { data: abroadCompetitions, error: competitionsError } = followedIds.length ? await db.from("competitions").select("*").in("id", followedIds) : { data: [], error: null };
  if (competitionsError) throw competitionsError;
  const nowMs = now.getTime();
  const oldest = nowMs - DETAIL_LOOKBACK_DAYS * DAY;
  const failures = Object.fromEntries(Object.entries(state.failures || {})
    .filter(([id, failure]) => failure && typeof failure === "object" && (Date.parse(failure.kickoff) >= oldest || recoveries[id])));
  const delayed = Object.entries(failures).filter(([, failure]) => Date.parse(failure.retryAt) > nowMs).map(([id]) => id);
  const callsLeft = () => (Number(ctx.requestLimit) || 12) - (Number(ctx.requestTracker?.count) || 0);
  let detailed = 0;
  // Alterner les extrémités de la file normale, y compris si le budget ne
  // permet qu’une feuille : nouvelles rencontres et ancien retard progressent.
  let oldestNext = state.detailOldestNext === true;
  for (let step = 0; step < DETAIL_BACKLOG_PER_RUN && (abroadCompetitions || []).length && callsLeft() >= 4
    && Date.now() < deadline - (step >= DETAIL_MATCHES_PER_RUN ? DETAIL_BACKLOG_MARGIN_MS : 0); step++) {
    const basePending = (excluded = delayed) => db.from("matches")
      .select("id,competition_id,season_id,kickoff,player_stats_synced_at,events_synced_at")
      .in("competition_id", abroadCompetitions.map((competition) => competition.id)).eq("status", "finished")
      .or("player_stats_synced_at.is.null,events_synced_at.is.null")
      .not("id", "in", `(${["00000000-0000-0000-0000-000000000000", ...excluded].join(",")})`);
    // Un ancien match réconcilié conserve sa place dans une file spécifique.
    // Un seul sur les deux lots habituels : les matchs récents ne sont pas affamés.
    const queued = step === 0 ? Object.keys(recoveries).filter((id) => !delayed.includes(id)).slice(0, 100) : [];
    let recovery = null;
    if (queued.length) {
      const { data, error } = await basePending().in("id", queued).order("kickoff", { ascending: true }).limit(1);
      if (error) throw error;
      recovery = data?.[0] || null;
      if (!recovery) for (const id of queued) { delete recoveries[id]; delete failures[id]; }
    }
    const next = (excluded) => basePending(excluded).gte("kickoff", new Date(oldest).toISOString()).order("kickoff", { ascending: oldestNext }).order("id", { ascending: true }).limit(1);
    // Matchs jamais demandés d'abord ; un nouvel essai ne prend qu'une place ordinaire.
    let { data: pending, error: pendingError } = recovery
      ? { data: [recovery], error: null }
      : await next([...new Set([...delayed, ...Object.keys(failures)])]);
    if (!pendingError && !pending?.length && step < DETAIL_MATCHES_PER_RUN) ({ data: pending, error: pendingError } = await next());
    if (pendingError) throw pendingError;
    const match = pending?.[0];
    if (!match) break;
    if (!recovery) oldestNext = !oldestNext;
    const competition = abroadCompetitions.find((item) => item.id === match.competition_id);
    const { data: season, error: seasonError } = await db.from("seasons").select("label").eq("id", match.season_id).maybeSingle();
    if (seasonError) throw seasonError;
    const matchCtx = { ...ctx, season: seasonLabel(season?.label || competition.ext?.season), onlyMatchId: match.id, drain: true };
    const errors = [];
    for (const sync of [syncLineups, syncEvents]) {
      try {
        // Près de l'échéance, ne pas attendre le fournisseur 20 s : la fonction est
        // coupée 12 s après elle. La feuille sera reprise.
        const left = deadline === Infinity ? 20000 : Math.min(20000, deadline + DETAIL_GRACE_MS - Date.now());
        await sync(db, competition, { ...matchCtx, providerTimeoutMs: Math.max(3000, left), providerAttempts: 1 });
      } catch (error) {
        if (isLeaseLost(error)) throw error;
        errors.push(String(error?.message || error).slice(0, 130));
      }
    }
    const { data: updated, error: readError } = await db.from("matches")
      .select("player_stats_synced_at,events_synced_at").eq("id", match.id).maybeSingle();
    if (readError) throw readError;
    if (updated?.player_stats_synced_at && updated.events_synced_at) {
      delete failures[match.id];
      delete recoveries[match.id];
      detailed++;
    } else {
      const count = (failures[match.id]?.count || 0) + 1;
      const waitHours = detailRetryHours(count, match.kickoff, nowMs, Boolean(updated?.events_synced_at));
      failures[match.id] = { count, kickoff: match.kickoff, retryAt: new Date(nowMs + waitHours * 3600000).toISOString() };
      delayed.push(match.id);
      if (recoveries[match.id] && count >= RECOVERY_ATTEMPT_CAP) {
        delete recoveries[match.id];
        notes.push("ancienne feuille non fournie après six tentatives, à qualifier");
      }
      if (errors.length) notes.push(`feuille à reprendre (${errors[0]})`);
    }
  }
  if (detailed) notes.push(`${detailed} feuille(s) de match`);
  state.failures = failures;
  state.detailOldestNext = oldestNext;
  state.recoveries = recoveries;

  // Joueur aligné sans minute chez nous : le match est relu, en Belgique comme ailleurs.
  if (callsLeft() >= 5 && Date.now() < deadline - DETAIL_BACKLOG_MARGIN_MS) {
    try {
      const result = await rereadIncompleteSheet(db, state.rereads, { ...ctx, providerTimeoutMs: 10000 }, now);
      state.rereads = result.state;
      if (result.note) notes.push(result.note);
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push("feuilles incomplètes non vérifiées");
    }
  }

  // Mercato : avant le balayage, qui ne voit un joueur parti qu'à son premier match ailleurs.
  if (transferPeriod(now) && callsLeft() >= 2 && Date.now() < deadline - DETAIL_BACKLOG_MARGIN_MS) {
    const result = await watchTransfers(db, state.transfers, { ...ctx, providerTimeoutMs: 8000, providerAttempts: 1 }, { now, provider, callsLeft, timeLeft: () => Date.now() < deadline - DETAIL_BACKLOG_MARGIN_MS });
    state.transfers = result.state;
    if (result.note) notes.push(result.note);
  }

  // 3. Balayage continu.
  const scan = scanStep(state.scan, now);
  state.scan = scan.next;
  if (scan.run && Date.now() < deadline && callsLeft() > 0) {
    const result = await scanBelgians(db, { ...ctx, now, requestLimit: Math.min(SCAN_PAGES_PER_FOLLOW, callsLeft()), resumeState: state.scan, saveCheckpoint: async (checkpoint) => { state.scan = { ...state.scan, ...checkpoint }; } });
    if (result.complete) state.scan = { ...state.scan, leagueIndex: 0, page: 1, cycleCompletedAt: now.toISOString() };
    notes.push(`balayage : ${result.detail}`);
  }

  // Matchs joués depuis le dernier relevé de chaque joueur : un seul calcul SQL,
  // aucun appel API. Un échec n'annule jamais les imports du passage.
  if (Date.now() < deadline) {
    try {
      const { data, error } = await db.rpc("refresh_belgian_league_since_scan");
      if (error) throw error;
      if (data > 0) notes.push(`${data} bilan(s) complété(s) depuis le relevé`);
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push("bilans depuis le relevé non recalculés");
    }
  }

  // Belges identifiés par une feuille de match ou un effectif, mais absents du balayage
  // (aucune minute en championnat) : suivis comme les autres. Aucun appel API.
  if (Date.now() < deadline) {
    try {
      const { data, error } = await db.rpc("track_identified_belgians");
      if (error) throw error;
      if (data > 0) notes.push(`${data} Belge(s) identifié(s) désormais suivi(s)`);
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push("Belges identifiés non vérifiés");
    }
  }

  // Belges dont rien ne confirme plus le club : un ou deux appels par joueur.
  if (callsLeft() >= 2 && nowMs - (Date.parse(state.clubsVerifiedAt || "") || 0) >= DAY && Date.now() < deadline - DETAIL_BACKLOG_MARGIN_MS) {
    try {
      const note = await verifyPlayerClubs(db, provider, { ...ctx, providerTimeoutMs: 8000, providerAttempts: 1 }, { limit: Math.min(VERIFY_PER_RUN, Math.floor(callsLeft() / 2)), now });
      if (note) notes.push(note);
      // Plus personne à vérifier : prochaine recherche demain (1,5 s de base).
      else state.clubsVerifiedAt = now.toISOString();
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push("clubs non vérifiés");
    }
  }

  // Belge dans un championnat que le balayage ne lit pas : sa saison, un appel par joueur et par semaine.
  if (provider?.fetchPlayerCareerSeason && callsLeft() >= 1 && Date.now() < deadline - DETAIL_BACKLOG_MARGIN_MS) {
    try {
      const result = await readUnscannedSeason(db, provider, state.unscanned, { ...ctx, providerTimeoutMs: 8000, providerAttempts: 1 }, now);
      state.unscanned = result.state;
      if (result.note) notes.push(result.note);
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push("saisons hors balayage non lues");
    }
  }

  // Club d'un Belge sans pays : ni en Belgique ni à l'étranger, il n'apparaît nulle part.
  if (provider?.fetchClubById && callsLeft() >= 1 && nowMs - (Date.parse(state.clubCountriesAt || "") || 0) >= DAY && Date.now() < deadline - DETAIL_BACKLOG_MARGIN_MS) {
    try {
      const note = await fillClubCountry(db, provider, { ...ctx, providerTimeoutMs: 8000, providerAttempts: 1 }, now);
      if (note) notes.push(note);
      else state.clubCountriesAt = now.toISOString();
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push("pays des clubs non vérifiés");
    }
  }

  // Prénoms lus sur les feuilles de match arrivées depuis hier. Aucun appel API.
  if (nowMs - (Date.parse(state.firstNamesAt || "") || 0) >= DAY && Date.now() < deadline) {
    try {
      const { data, error } = await db.rpc("fill_player_first_names");
      if (error) throw error;
      state.firstNamesAt = now.toISOString();
      if (data > 0) notes.push(`${data} prénom(s) complété(s)`);
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push("prénoms non complétés");
    }
  }

  // Un joueur, deux fiches : reconnues par le maillot sur les matchs récents. Aucun appel API.
  if (nowMs - (Date.parse(state.duplicatesAt || "") || 0) >= DAY && Date.now() < deadline) {
    try {
      const { data, error } = await db.rpc("mark_duplicate_players", { p_days: 3 });
      if (error) throw error;
      state.duplicatesAt = now.toISOString();
      if (data > 0) notes.push(`${data} fiche(s) en double réunie(s)`);
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push("doublons non vérifiés");
    }
  }

  // 4. Nouveaux Belges du balayage complétés tout seuls (30/10/2026) : parcours en
  // club, puis saisons passées, un joueur par passage et seulement avec les appels
  // restants du passage (le programme et les feuilles de match passent d'abord).
  const historyPaused = Date.parse(settings.football_history_pause_until || "") > nowMs;
  const historyCalls = () => Math.min(callsLeft(), HISTORY_CALLS_CEILING - (Number(ctx.requestTracker?.count) || 0));
  if (!historyPaused && provider?.fetchPlayerCareer && historyCalls() >= 2 && Date.now() < deadline) {
    try {
      const career = await syncPlayerCareers(db, { provider: "apifootball", name: "Belges à l'étranger" }, { ...ctx, abroadBelgians: true, onlyMissing: true, batchSize: 1, includeCareerStats: false });
      if (typeof career === "object" && career.progress?.current > 0) notes.push("parcours d'un nouveau Belge");
      else if (historyCalls() >= 1 && Date.now() < deadline) {
        const seasons = await syncBelgianSeasonStats(db, { ...ctx, expandHistory: settings.football_jpl_history_enabled === true, now, batchSize: 1, requestLimit: historyCalls(), deadline });
        if (seasons.calls > 0) notes.push(`saisons passées : ${seasons.detail.split(" · ")[0]}`);
      }
    } catch (error) {
      if (isLeaseLost(error)) throw error;
      notes.push(`nouveaux Belges en échec (${String(error?.message || error).slice(0, 80)})`);
    }
  }

  await updateSiteSettings(db, { football_abroad_follow_state: state });
  return { detail: notes.length ? notes.join(" · ") : `${targets.length} compétition(s) suivie(s), rien à faire`, complete: true, meta: { leagues: targets.length } };
}
