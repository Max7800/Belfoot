import { registerProvider } from "./providers";
import { seasonYear } from "./season";
import { repairText } from "@/lib/mojibake";
import { pickCurrentCoach } from "@/lib/coachPick";

const BASE = "https://v3.football.api-sports.io";
function mapStatus(short) {
  // Terminés, y compris les résultats actés sans jeu (WO = forfait, AWD = tapis vert).
  if (["FT", "AET", "PEN", "WO", "AWD"].includes(short)) return "finished";
  if (["PST", "CANC", "ABD", "SUSP", "INT"].includes(short)) return "postponed";
  // « live » est désormais EXPLICITE : seuls les codes réellement en jeu. Tout code
  // inconnu retombe sur « scheduled » (défaut sûr) et non plus « live », pour ne jamais
  // afficher en direct un match non joué / au statut exotique.
  if (["1H", "HT", "2H", "ET", "BT", "P", "LIVE"].includes(short)) return "live";
  return "scheduled";
}
export function mapFixture(f) {
  return {
    external_id: String(f.fixture.id),
    home_ext: String(f.teams.home.id), away_ext: String(f.teams.away.id),
    home_name: f.teams.home.name, away_name: f.teams.away.name,
    home_logo: f.teams.home.logo || null, away_logo: f.teams.away.logo || null,
    home_score: f.goals.home, away_score: f.goals.away,
    // L'API distingue le score de jeu du résultat des tirs au but. Ne pas
    // déduire un vainqueur quand ces informations sont absentes.
    home_winner: f.teams.home.winner ?? null, away_winner: f.teams.away.winner ?? null,
    home_penalties: f.score?.penalty?.home ?? null, away_penalties: f.score?.penalty?.away ?? null,
    status: mapStatus(f.fixture.status?.short), minute: f.fixture.status?.elapsed ?? null,
    status_short: f.fixture.status?.short || null,
    status_long: f.fixture.status?.long || null,
    elapsed: f.fixture.status?.elapsed ?? null,
    extra: f.fixture.status?.extra ?? null,
    round: f.league?.round || null,
    kickoff: f.fixture.date || null,
    league_ext: f.league?.id ? String(f.league.id) : null,
    // Saison API brute (YYYY). Conservée telle quelle : sa validation se fait
    // à l'usage (voir nationalMatchSeasons.js), jamais par un repli silencieux.
    league_season: f.league?.season ?? null,
    league_name: f.league?.name || null,
    league_logo: f.league?.logo || null,
    league_country: f.league?.country || null,
    league_flag: f.league?.flag || null,
    venue_name: f.fixture?.venue?.name || null,
    venue_city: f.fixture?.venue?.city || null,
    referee: f.fixture?.referee || null,
  };
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function apiFull(path, ctx = {}) {
  const key = ctx.apifootballKey || process.env.APIFOOTBALL_KEY;
  if (!key) throw new Error("APIFOOTBALL_KEY manquante");
  const timeoutMs = Math.max(3000, Math.min(Number(ctx.providerTimeoutMs) || 12000, 30000));
  const maxAttempts = Math.max(1, Math.min(Number(ctx.providerAttempts) || 2, 2));
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await ctx.requestTracker?.beforeRequest?.(path);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${BASE}${path}`, {
        headers: { "x-apisports-key": key },
        signal: controller.signal,
        cache: "no-store",
      });
      await ctx.requestTracker?.afterResponse?.(response.headers);
      const text = await response.text();
      let json;
      // Noms « mojibake » renvoyés par l'API (« CvetkoviÄ ») réparés à la lecture :
      // tous les jobs écrivent ainsi le nom correct (lib/mojibake.js). Entités HTML
      // (« D. O&apos;Shea ») décodées de la même façon.
      try { json = text ? JSON.parse(text, (_key, value) => (typeof value === "string" ? repairText(value) : value)) : {}; }
      catch { throw new Error(`API-Football: réponse invalide (HTTP ${response.status})`); }

      const providerErrors = json.errors && (Array.isArray(json.errors) ? json.errors.length : Object.keys(json.errors).length);
      if (response.status === 429) throw new Error("API-Football: quota ou limite de fréquence atteint (HTTP 429)");
      if (!response.ok) {
        const error = new Error(`API-Football indisponible (HTTP ${response.status})`);
        error.retryable = response.status >= 500;
        throw error;
      }
      if (providerErrors) throw new Error("API-Football: " + JSON.stringify(json.errors));
      return json;
    } catch (error) {
      const timedOut = error?.name === "AbortError";
      // Connexion coupée avant toute réponse (« fetch failed », balayage arrêté le
      // 28/10/2026 à 21 h 23) : passagère, réessayée comme un délai dépassé.
      const network = error instanceof TypeError && /fetch failed/i.test(error.message || "");
      lastError = timedOut ? new Error(`API-Football: délai dépassé après ${timeoutMs / 1000}s`)
        : network ? new Error(`API-Football: connexion impossible (${error.cause?.code || error.message})`) : error;
      const retryable = timedOut || network || error?.retryable;
      if (!retryable || attempt >= maxAttempts) throw lastError;
      await wait(350 * attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("API-Football indisponible");
}
const api = async (path, ctx) => (await apiFull(path, ctx)).response || [];

// Feuille de match : une ligne par joueur, identique pour la lecture d'un match ou par lots.
function playerLines(teams) {
  const output = [];
  for (const team of teams) {
    const teamExt = team.team?.id ? String(team.team.id) : null;
    for (const row of team.players || []) {
      const stat = row.statistics?.[0] || {};
      output.push({
        team_ext: teamExt,
        player_ext: row.player?.id ? String(row.player.id) : null,
        player_name: row.player?.name || null,
        number: stat.games?.number ?? null,
        position: stat.games?.position || null,
        starter: stat.games?.substitute === false,
        substitute: stat.games?.substitute === true,
        captain: !!stat.games?.captain,
        minutes: stat.games?.minutes ?? null,
        rating: stat.games?.rating ? Number(stat.games.rating) : null,
        goals: stat.goals?.total || 0,
        assists: stat.goals?.assists || 0,
        saves: stat.goals?.saves || 0,
        goals_conceded: stat.goals?.conceded ?? null,
        yellow: stat.cards?.yellow || 0,
        red: stat.cards?.red || 0,
        ext: row,
      });
    }
  }
  return output;
}

// Une équipe sans feuille chiffrée (quelques matchs par saison) : ses lignes viennent de la
// composition et des événements officiels du match. Minutes = heures d'entrée et de sortie.
// Renvoie null dès qu'un joueur n'est pas identifié : on ne complète jamais au jugé.
function linesFromEvents(row, teamId) {
  const lineup = (row.lineups || []).find((item) => item.team?.id === teamId);
  const starters = (lineup?.startXI || []).map((entry) => entry.player?.id).filter(Boolean);
  if (starters.length !== 11) return null;
  const lines = new Map(starters.map((id) => [id, { starter: true, from: 0, to: null, goals: 0, assists: 0, yellow: 0, red: 0 }]));
  const events = (row.events || []).filter((event) => event.team?.id === teamId).sort((a, b) => (a.time?.elapsed || 0) - (b.time?.elapsed || 0));
  const onPitch = (id) => lines.has(id) && lines.get(id).to === null;
  for (const event of events.filter((item) => item.type === "subst")) {
    const pair = [event.player?.id, event.assist?.id], minute = Math.min(90, Number(event.time?.elapsed) || 0);
    const out = pair.find(onPitch), entered = pair.find((id) => id !== out);
    if (!out || !entered || !minute || lines.has(entered)) return null;
    lines.get(out).to = minute;
    lines.set(entered, { starter: false, from: Math.min(minute, 89), to: null, goals: 0, assists: 0, yellow: 0, red: 0 });
  }
  for (const event of events) {
    const line = lines.get(event.player?.id);
    if (event.type === "Goal" && ["Normal Goal", "Penalty"].includes(event.detail) && event.comments !== "Penalty Shootout") {
      if (!line) return null;
      line.goals++;
      if (lines.has(event.assist?.id)) lines.get(event.assist.id).assists++;
    }
    if (event.type === "Card" && line) {
      if (event.detail === "Yellow Card") line.yellow++;
      else { line.red++; if (line.to === null) line.to = Math.min(90, Math.max(line.from + 1, Number(event.time?.elapsed) || 90)); }
    }
  }
  return [...lines].map(([id, { from, to, ...line }]) => ({ team_ext: String(teamId), player_ext: String(id), ...line, minutes: Math.max(1, (to ?? 90) - from), rating: null }));
}

// Les deux équipes d'un match. `derived` : équipe reconstituée ; `null` : illisible.
function seasonSheet(row) {
  const entered = new Set((row.events || []).filter((event) => event.type === "subst").flatMap((event) => [event.player?.id, event.assist?.id]).filter(Boolean).map(String));
  const lines = playerLines(row.players || []).map(({ ext: _raw, ...line }) => ({ ...line, entered: Number(line.minutes) > 0 || (line.substitute && entered.has(line.player_ext)) }));
  const side = (team, goals) => {
    const id = String(team.id), given = lines.filter((line) => line.team_ext === id);
    const full = given.filter((line) => line.starter && Number(line.minutes) > 0).length === 11;
    const players = full ? given : linesFromEvents(row, team.id)?.map((line) => ({ ...line, entered: true })) || null;
    return { club: id, goals: Number(goals) || 0, derived: !full && Boolean(players), players };
  };
  return [side(row.teams.home, row.goals?.home), side(row.teams.away, row.goals?.away)];
}

const mapTransfers = (rows) => {
  return rows.flatMap((row) => (row.transfers || []).map((transfer) => ({
    player_external_id: String(row.player?.id || ""),
    player_name: row.player?.name || "Joueur inconnu",
    updated_at: row.update || null,
    transfer_date: transfer.date || null,
    transfer_type: transfer.type || null,
    from_club_external_id: transfer.teams?.out?.id ? String(transfer.teams.out.id) : null,
    from_club_name: transfer.teams?.out?.name || null,
    to_club_external_id: transfer.teams?.in?.id ? String(transfer.teams.in.id) : null,
    to_club_name: transfer.teams?.in?.name || null,
    ext: transfer,
  }))).filter((transfer) => transfer.player_external_id && transfer.transfer_date);
};

const provider = {
  key: "apifootball",
  async searchNationalTeams(search = "Belgium", ctx = {}) {
    const rows = await api(`/teams?search=${encodeURIComponent(search)}`, ctx);
    return rows.filter((row) => row.team?.national === true).map((row) => ({
      external_id: String(row.team.id),
      name: row.team.name,
      logo_url: row.team.logo || null,
      country: row.team.country || null,
    }));
  },
  // Infos ligue : nom réel (auto-vérification de l'id) + pays + coverage flags.
  async fetchLeagueInfo(competition, ctx = {}) {
    const y = seasonYear(ctx.season || competition.ext?.season);
    const rows = await api(`/leagues?id=${competition.external_id}&season=${y}`, ctx);
    const L = rows[0]; if (!L) return null;
    const seas = L.seasons?.find((s) => String(s.year) === String(y)) || L.seasons?.[0];
    return { name: L.league?.name, logo: L.league?.logo || null, type: L.league?.type || null, country: L.country?.name, flag: L.country?.flag || null, coverage: seas?.coverage || null };
  },
  // Toutes les saisons exposées pour la ligue (sans filtre de saison) : année,
  // dates, saison en cours et couverture. Un seul appel, aucune écriture.
  async fetchLeagueSeasons(competition, ctx = {}) {
    const rows = await api(`/leagues?id=${competition.external_id}`, ctx);
    const L = rows[0]; if (!L) return null;
    return {
      name: L.league?.name || null,
      type: L.league?.type || null,
      seasons: (L.seasons || []).map((season) => ({ year: season.year, start: season.start || null, end: season.end || null, current: season.current === true, coverage: season.coverage || null })),
    };
  },
  async fetchClubs(competition, ctx = {}) {
    const y = seasonYear(ctx.season || competition.ext?.season);
    const rows = await api(`/teams?league=${competition.external_id}&season=${y}`, ctx);
    return rows.map((x) => ({
      external_id: String(x.team.id), name: x.team.name, logo_url: x.team.logo || null, city: x.venue?.city || null,
      country: x.team.country || null,
      // Sélection nationale selon l'API (team.national) : seule source fiable pour
      // ne pas traiter une équipe nationale comme un club.
      national: x.team.national === true, country: x.team.country || null,
      founded_year: x.team.founded ?? null,
      stadium_name: x.venue?.name || null,
      stadium_capacity: x.venue?.capacity ?? null,
      stadium_address: [x.venue?.address, x.venue?.city].filter(Boolean).join(", ") || null,
      stadium_image_url: x.venue?.image || null,
    }));
  },
  async fetchClubById(teamExternalId, ctx = {}) {
    const rows = await api(`/teams?id=${teamExternalId}`, ctx);
    const x = rows[0];
    if (!x?.team?.id) return null;
    return {
      external_id: String(x.team.id), name: x.team.name, logo_url: x.team.logo || null, city: x.venue?.city || null,
      national: x.team.national === true, country: x.team.country || null,
      founded_year: x.team.founded ?? null,
      stadium_name: x.venue?.name || null,
      stadium_capacity: x.venue?.capacity ?? null,
      stadium_address: [x.venue?.address, x.venue?.city].filter(Boolean).join(", ") || null,
      stadium_image_url: x.venue?.image || null,
    };
  },
  async fetchMatches(competition, ctx = {}) {
    const y = seasonYear(ctx.season || competition.ext?.season);
    return (await api(`/fixtures?league=${competition.external_id}&season=${y}`, ctx)).map(mapFixture);
  },
  // Re-récupère l'état FINAL (statut + score) de fixtures précises, par leur id
  // provider. Sert à finaliser des matchs restés "live" après le coup de sifflet.
  async fetchMatchesByExternalIds(externalIds, ctx = {}) {
    const ids = [...new Set((externalIds || []).map(String).filter(Boolean))].slice(0, 20);
    if (!ids.length) return [];
    return (await api(`/fixtures?ids=${ids.join("-")}`, ctx)).map(mapFixture);
  },
  // Toutes les feuilles d'une saison terminée, 20 matchs par appel (une saison de Pro League :
  // 17 appels). Sert à recalculer un bilan que `/players?season=` donne faux ; rien n'est
  // stocké match par match. Un match joué absent des réponses garde deux équipes illisibles.
  async fetchSeasonSheets(leagueExternalId, season, ctx = {}) {
    const played = (await api(`/fixtures?league=${leagueExternalId}&season=${seasonYear(season)}`, ctx)).filter((row) => ["FT", "AET", "PEN"].includes(row.fixture?.status?.short));
    const lots = [];
    for (let index = 0; index < played.length; index += 20) lots.push(played.slice(index, index + 20).map((row) => row.fixture.id));
    const sheets = new Map();
    for (let index = 0; index < lots.length; index += 4) {
      const answers = await Promise.all(lots.slice(index, index + 4).map((ids) => api(`/fixtures?ids=${ids.join("-")}`, ctx)));
      for (const row of answers.flat()) sheets.set(row.fixture.id, seasonSheet(row));
    }
    return played.map((row) => ({ id: String(row.fixture.id), teams: sheets.get(row.fixture.id) || seasonSheet({ teams: row.teams, goals: row.goals }) }));
  },
  async fetchStandings(competition, ctx = {}) {
    const y = seasonYear(ctx.season || competition.ext?.season);
    const rows = await api(`/standings?league=${competition.external_id}&season=${y}`, ctx);
    return rows[0]?.league?.standings || [];
  },
  async fetchTeamMatches(competition, teamExternalId, ctx = {}) {
    const y = seasonYear(ctx.season || competition.ext?.season);
    const rows = await api(`/fixtures?team=${teamExternalId}&season=${y}`, ctx);
    return rows.filter((fixture) => String(fixture.league?.id) === String(competition.external_id)).map(mapFixture);
  },
  // Toutes les compétitions disputées par une sélection pendant une saison.
  // Contrairement à fetchTeamMatches, aucune ligue n'est filtrée : cela permet
  // de réunir qualifications, tournoi final, Nations League et amicaux.
  async fetchNationalTeamMatches(teamExternalId, ctx = {}) {
    // On NE DEVINE PAS la saison : les campagnes de sélection (qualifs Euro/CdM, Nations
    // League) sont rangées de façon imprévisible côté API (année de début, de finale…).
    // On demande directement les derniers matchs JOUÉS et les prochains À VENIR de l'équipe,
    // toutes compétitions confondues → résultats récents + calendrier fiables quelle que
    // soit la saison de la campagne.
    const count = 40;
    const [lastRows, nextRows] = await Promise.all([
      api(`/fixtures?team=${teamExternalId}&last=${count}`, ctx),
      api(`/fixtures?team=${teamExternalId}&next=${count}`, ctx),
    ]);
    const seen = new Set();
    const all = [];
    for (const fixture of [...lastRows, ...nextRows].map(mapFixture)) {
      if (fixture.external_id == null || seen.has(fixture.external_id)) continue;
      seen.add(fixture.external_id);
      all.push(fixture);
    }
    return all;
  },
  async fetchLiveMatches(competition, ctx = {}) {
    const y = seasonYear(ctx.season || competition.ext?.season);
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const value = (type) => parts.find((part) => part.type === type)?.value;
    const date = `${value("year")}-${value("month")}-${value("day")}`;
    // La journée complète conserve aussi le passage LIVE -> FIN, qu'un endpoint
    // limité aux seuls matchs en cours ne renverrait plus après le coup de sifflet.
    return (await api(`/fixtures?league=${competition.external_id}&season=${y}&date=${date}&timezone=Europe%2FBrussels`, ctx)).map(mapFixture);
  },
  // DISCOVERY : effectif d'un club (avec nationalité) — paginé, plafonné.
  async fetchSquadPlayers(club, ctx = {}) {
    const y = seasonYear(ctx.season);
    const pageCap = Math.max(1, Math.min(Number(ctx.playerPageCap) || 3, 3));
    const out = []; let page = 1, pages = 1;
    do {
      const j = await apiFull(`/players?team=${club.external_id}&season=${y}&page=${page}`, ctx);
      pages = j.paging?.total || 1;
      for (const x of j.response || []) {
        const arr = x.statistics || [];
        const st = ctx.leagueId
          ? arr.find((z) => String(z.league?.id) === String(ctx.leagueId) && (!z.team?.id || String(z.team.id) === String(club.external_id)))
          : arr.find((z) => !z.team?.id || String(z.team.id) === String(club.external_id)) || arr[0] || null;
        // `/players?team=` peut remonter les statistiques d'autres équipes du
        // même joueur. Sans ligne correspondant à CE club et CE championnat,
        // il ne fait pas partie de l'effectif de compétition demandé.
        if (ctx.leagueId && !st) continue;
        out.push({
          external_id: String(x.player.id), name: x.player.name, first_names: x.player.firstname || null, nationality: x.player.nationality,
          position: st?.games?.position || null, photo_url: x.player.photo || null,
          age: x.player.age ?? null, birth_date: x.player.birth?.date || null,
          birth_country: x.player.birth?.country || null, birth_place: x.player.birth?.place || null,
          seasonStatsSnapshot: st || null,
          stats: st ? {
            appearances: st.games?.appearences || 0, lineups: st.games?.lineups || 0, minutes: st.games?.minutes || 0,
            goals: st.goals?.total || 0, assists: st.goals?.assists || 0,
            yellow: st.cards?.yellow || 0, red: st.cards?.red || 0,
            rating: st.games?.rating ? Number(st.games.rating) : null,
          } : null,
        });
      }
      page++;
    } while (page <= pages && page <= pageCap);   // plan gratuit API-Football : page <= 3
    return out;
  },
  // Effectif actuel brut du club. Cette route est volontairement séparée des
  // statistiques de compétition : elle servira au futur import payant sans
  // mélanger automatiquement une équipe première avec son U23.
  async fetchCurrentSquad(club, ctx = {}) {
    const rows = await api(`/players/squads?team=${club.external_id}`, ctx);
    const squad = rows.find((row) => String(row.team?.id) === String(club.external_id)) || rows[0];
    return (squad?.players || []).map((player) => ({
      external_id: String(player.id),
      name: player.name,
      age: player.age ?? null,
      number: player.number ?? null,
      position: player.position || null,
      photo_url: player.photo || null,
      ext: player,
    }));
  },
  // Équipes où un joueur est inscrit aujourd'hui, même sans avoir joué.
  async fetchPlayerTeams(player, ctx = {}) {
    if (!player?.external_id) return [];
    const rows = await api(`/players/squads?player=${player.external_id}`, ctx);
    return rows.filter((row) => row.team?.id && row.team?.name).map((row) => ({ external_id: String(row.team.id), name: row.team.name, logo_url: row.team.logo || null }));
  },
  async fetchTeamTransfers(club, ctx = {}) {
    return mapTransfers(await api(`/transfers?team=${club.external_id}`, ctx));
  },
  async fetchPlayerTransfers(player, ctx = {}) {
    return mapTransfers(await api(`/transfers?player=${player.external_id}`, ctx));
  },
  // Club principal d'un international pour une saison. L'appel est séparé de
  // la synchronisation de sélection car il coûte une requête par joueur.
  async fetchPlayerClubSeason(player, ctx = {}) {
    const y = seasonYear(ctx.season);
    const row = (await api(`/players?id=${player.external_id}&season=${y}`, ctx))[0];
    if (!row) return null;
    const grouped = new Map();
    for (const stat of row.statistics || []) {
      const teamId = stat.team?.id ? String(stat.team.id) : null;
      const teamName = String(stat.team?.name || "");
      if (!teamId || teamId === String(ctx.nationalTeamExternalId || "") || /^Belgium(?:\s|$)/i.test(teamName)) continue;
      const current = grouped.get(teamId) || { appearances: 0, competitions: [] };
      current.appearances += Number(stat.games?.appearences) || 0;
      current.competitions.push(stat);
      grouped.set(teamId, current);
    }
    const best = [...grouped.entries()].sort((a, b) => b[1].appearances - a[1].appearances)[0];
    if (!best) return null;
    const [teamId, aggregate] = best;
    // Le championnat national du club prime sur une coupe ou une compétition
    // internationale (pays « World »), même si le joueur y compte plus de matchs.
    const nationalLeague = (entry) => String(entry.league?.type || "").toLowerCase() === "league" && entry.league?.country && !/^world$/i.test(entry.league.country);
    const stat = aggregate.competitions.sort((a, b) => Number(nationalLeague(b)) - Number(nationalLeague(a)) || (Number(b.games?.appearences) || 0) - (Number(a.games?.appearences) || 0))[0];
    return {
      club: { external_id: teamId, name: stat.team?.name || `Club ${teamId}`, logo_url: stat.team?.logo || null },
      country: stat.league?.country || null,
      competition: stat.league?.name || null,
      nationalLeague: Boolean(nationalLeague(stat)),
      position: stat.games?.position || null,
    };
  },
  // Historique d'appartenance : une requête par joueur, exécutée uniquement
  // par lots explicitement plafonnés depuis l'administration.
  async fetchPlayerCareer(player, ctx = {}) {
    if (!player?.external_id) return [];
    const rows = await api(`/players/teams?player=${player.external_id}`, ctx);
    return rows.flatMap((row) => (row.seasons || []).map((year) => ({
      team: {
        external_id: row.team?.id ? String(row.team.id) : null,
        name: row.team?.name || null,
        logo_url: row.team?.logo || null,
        national: row.team?.national === true,
      },
      season: `${year}-${Number(year) + 1}`,
      ext: row,
    }))).filter((row) => row.team.external_id && row.team.name);
  },
  // Statistiques d'une saison sans filtre de championnat. La fiche du joueur
  // peut ainsi montrer ses coupes et ligues sans importer leur calendrier.
  async fetchPlayerCareerSeason(player, ctx = {}) {
    if (!player?.external_id) return [];
    const y = seasonYear(ctx.season);
    const row = (await api(`/players?id=${player.external_id}&season=${y}`, ctx))[0];
    if (!row) return [];
    return (row.statistics || []).map((stat) => ({
      season: String(y),
      player: {
        nationality: row.player?.nationality || null,
        position: stat.games?.position || null,
        photo_url: row.player?.photo || null,
        age: row.player?.age ?? null,
        birth_date: row.player?.birth?.date || null,
        birth_country: row.player?.birth?.country || null,
        birth_place: row.player?.birth?.place || null,
      },
      team: {
        external_id: stat.team?.id ? String(stat.team.id) : null,
        name: stat.team?.name || null,
        logo_url: stat.team?.logo || null,
        country: stat.league?.country || null,
        national: stat.team?.national === true,
      },
      competition: {
        external_id: stat.league?.id ? String(stat.league.id) : null,
        name: stat.league?.name || null,
        logo_url: stat.league?.logo || null,
        country: stat.league?.country || null,
        flag_url: stat.league?.flag || null,
        type: String(stat.league?.type || "League").toLowerCase() === "cup" ? "cup" : "league",
      },
      stats: {
        appearances: stat.games?.appearences || 0,
        lineups: stat.games?.lineups || 0,
        minutes: stat.games?.minutes || 0,
        goals: stat.goals?.total || 0,
        assists: stat.goals?.assists || 0,
        yellow: stat.cards?.yellow || 0,
        red: stat.cards?.red || 0,
        rating: stat.games?.rating ? Number(stat.games.rating) : null,
      },
      ext: stat,
    })).filter((stat) => stat.team.external_id && stat.team.name && stat.competition.external_id && stat.competition.name);
  },
  // TRACKING : stats agrégées de saison d'un joueur (1 requête).
  async fetchPlayerSeason(player, ctx = {}) {
    const y = seasonYear(ctx.season);
    const row = (await api(`/players?id=${player.external_id}&season=${y}`, ctx))[0];
    if (!row) return null;
    const stats = (row.statistics || []).filter((st) => !ctx.leagueId || String(st.league?.id) === String(ctx.leagueId));
    if (!stats.length) return null;
    const a = { appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, rating: null };
    for (const st of stats) {
      a.appearances += st.games?.appearences || 0; a.lineups += st.games?.lineups || 0; a.minutes += st.games?.minutes || 0;
      a.goals += st.goals?.total || 0; a.assists += st.goals?.assists || 0;
      a.yellow += st.cards?.yellow || 0; a.red += st.cards?.red || 0;
      if (st.games?.rating) a.rating = Number(st.games.rating);
    }
    return { season: y, ...a };
  },
  // API-Football utilise historiquement la route `/coachs`. Entraîneur actuel :
  // mandat ouvert dans ce club, le plus récent (lib/coachPick.js) ; { vacant }
  // si l'API ne connaît plus aucun mandat ouvert ; null si elle ne sait rien.
  async fetchCurrentCoach(club, ctx = {}) {
    if (!club?.external_id) return null;
    const rows = await api(`/coachs?team=${club.external_id}`, ctx);
    const pick = pickCurrentCoach(rows, club.external_id);
    if (pick.status === "vacant") return { vacant: true };
    if (pick.status !== "current") return null;
    const current = pick.coach;
    return {
      external_id: String(current.id),
      name: current.name || [current.firstname, current.lastname].filter(Boolean).join(" ") || "Entraîneur",
      photo_url: current.photo || null,
      ext: current,
    };
  },
  // Une requête par match : formation et ordre officiel des titulaires/remplaçants.
  async fetchMatchLineups(match, ctx = {}) {
    if (!match?.external_id) return [];
    const rows = await api(`/fixtures/lineups?fixture=${match.external_id}`, ctx);
    return rows.map((row) => {
      const teamExt = row.team?.id ? String(row.team.id) : null;
      const mapPlayer = (entry, starter) => ({
        team_ext: teamExt,
        player_ext: entry.player?.id ? String(entry.player.id) : null,
        player_name: entry.player?.name || null,
        number: entry.player?.number ?? null,
        position: entry.player?.pos || null,
        grid: entry.player?.grid || null,
        starter,
        substitute: !starter,
        ext: entry,
      });
      return {
        team_ext: teamExt,
        formation: row.formation || null,
        players: [
          ...(row.startXI || []).map((entry) => mapPlayer(entry, true)),
          ...(row.substitutes || []).map((entry) => mapPlayer(entry, false)),
        ],
        ext: row,
      };
    });
  },
  // Une seconde requête, uniquement via le job plafonné : minutes, note et actions du joueur.
  async fetchMatchPlayerStats(match, ctx = {}) {
    if (!match?.external_id) return [];
    return playerLines(await api(`/fixtures/players?fixture=${match.external_id}`, ctx));
  },
  // Une troisième requête, indépendante et reprenable : comparaison collective des équipes.
  async fetchMatchTeamStats(match, ctx = {}) {
    if (!match?.external_id) return [];
    const teams = await api(`/fixtures/statistics?fixture=${match.external_id}`, ctx);
    const number = (value) => {
      if (value == null || value === "") return null;
      const parsed = Number(String(value).replace("%", "").replace(",", "."));
      return Number.isFinite(parsed) ? parsed : null;
    };
    return teams.map((team) => {
      const values = Object.fromEntries((team.statistics || []).map((item) => [item.type, item.value]));
      return {
        team_ext: team.team?.id ? String(team.team.id) : null,
        possession: number(values["Ball Possession"]),
        shots_total: number(values["Total Shots"]),
        shots_on_goal: number(values["Shots on Goal"]),
        shots_off_goal: number(values["Shots off Goal"]),
        shots_blocked: number(values["Blocked Shots"]),
        shots_inside_box: number(values["Shots insidebox"]),
        shots_outside_box: number(values["Shots outsidebox"]),
        fouls: number(values.Fouls),
        corners: number(values["Corner Kicks"]),
        offsides: number(values.Offsides),
        yellow: number(values["Yellow Cards"]),
        red: number(values["Red Cards"]),
        goalkeeper_saves: number(values["Goalkeeper Saves"]),
        passes_total: number(values["Total passes"]),
        passes_accurate: number(values["Passes accurate"]),
        pass_accuracy: number(values["Passes %"]),
        expected_goals: number(values.expected_goals),
        ext: team,
      };
    }).filter((row) => row.team_ext);
  },
};
provider.fetchEvents = async function (match, ctx = {}) {
  const raw = await api(`/fixtures/events?fixture=${match.external_id}`, ctx);
  const events = [];
  for (const e of raw) {
    const minute = e.time?.elapsed ?? null;
    const team_ext = e.team?.id ? String(e.team.id) : null;
    if (e.type === "Goal") {
      events.push({ minute, type: "goal", team_ext, detail: e.detail || null,
        player_ext: e.player?.id ? String(e.player.id) : null, player_name: e.player?.name || null,
        assist_ext: e.assist?.id ? String(e.assist.id) : null, assist_name: e.assist?.name || null });
    } else if (e.type === "Card") {
      events.push({ minute, type: /red/i.test(e.detail || "") ? "red" : "yellow", team_ext, detail: e.detail || null,
        player_ext: e.player?.id ? String(e.player.id) : null, player_name: e.player?.name || null });
    } else if (e.type === "subst") {
      events.push({ minute, type: "sub", team_ext, detail: null,
        player_ext: e.player?.id ? String(e.player.id) : null, player_name: e.player?.name || null,
        assist_ext: e.assist?.id ? String(e.assist.id) : null, assist_name: e.assist?.name || null });   // player = sortant, assist = entrant
    }
  }
  return events;
};
// Une page (20 joueurs) des joueurs d'un championnat pour une saison, avec
// nationalité, lieu de naissance et statistiques dans CE championnat
// (balayage des Belges, modules/football/scanBelgians.js).
// Bilan complet d'un joueur dans un championnat (deux clubs : tout est additionné). La
// précision des passes est un pourcentage dans ce flux, pas un nombre de passes réussies.
export function leagueTotals(entries) {
  const sum = (pick) => entries.reduce((total, entry) => total + (Number(pick(entry)) || 0), 0);
  const minutes = sum((entry) => entry.games?.minutes);
  const mean = (pick, weight) => {
    const known = entries.filter((entry) => Number(pick(entry)) > 0 && Number(weight(entry)) > 0);
    const total = known.reduce((all, entry) => all + Number(weight(entry)), 0);
    return total ? Math.round((known.reduce((all, entry) => all + Number(pick(entry)) * Number(weight(entry)), 0) / total) * 100) / 100 : null;
  };
  return {
    appearances: sum((entry) => entry.games?.appearences), minutes, rating: mean((entry) => entry.games?.rating, (entry) => entry.games?.minutes),
    goals: sum((entry) => entry.goals?.total), assists: sum((entry) => entry.goals?.assists), shots: sum((entry) => entry.shots?.total),
    passes: sum((entry) => entry.passes?.total), pass_accuracy: mean((entry) => entry.passes?.accuracy, (entry) => entry.passes?.total), key_passes: sum((entry) => entry.passes?.key),
    dribbles: sum((entry) => entry.dribbles?.success), tackles: sum((entry) => entry.tackles?.total), interceptions: sum((entry) => entry.tackles?.interceptions),
    duels: sum((entry) => entry.duels?.total), duels_won: sum((entry) => entry.duels?.won), saves: sum((entry) => entry.goals?.saves), conceded: sum((entry) => entry.goals?.conceded),
  };
}

provider.fetchLeaguePlayersPage = async function (leagueId, season, page = 1, ctx = {}) {
  const json = await apiFull(`/players?league=${leagueId}&season=${season}&page=${page}`, ctx);
  const players = (json.response || []).map((row) => {
    const stat = (row.statistics || []).find((entry) => String(entry.league?.id) === String(leagueId)) || row.statistics?.[0] || {};
    return {
      external_id: row.player?.id ? String(row.player.id) : null,
      name: row.player?.name || null,
      first_names: row.player?.firstname || null,
      nationality: row.player?.nationality || null,
      photo_url: row.player?.photo || null,
      age: row.player?.age ?? null,
      birth_date: row.player?.birth?.date || null,
      birth_country: row.player?.birth?.country || null,
      birth_place: row.player?.birth?.place || null,
      position: stat.games?.position || null,
      team: stat.team?.id ? { external_id: String(stat.team.id), name: stat.team.name || null, logo_url: stat.team.logo || null } : null,
      league: { id: String(leagueId), name: stat.league?.name || null, country: stat.league?.country || null, logo: stat.league?.logo || null },
      stats: {
        appearances: stat.games?.appearences || 0, lineups: stat.games?.lineups || 0, minutes: stat.games?.minutes || 0,
        goals: stat.goals?.total || 0, assists: stat.goals?.assists || 0, yellow: stat.cards?.yellow || 0, red: stat.cards?.red || 0,
        rating: stat.games?.rating ? Number(stat.games.rating) : null,
      },
      totals: leagueTotals((row.statistics || []).filter((entry) => String(entry.league?.id) === String(leagueId))),
    };
  }).filter((player) => player.external_id);
  return { players, pages: Number(json.paging?.total) || 1 };
};
registerProvider(provider);
export default provider;
