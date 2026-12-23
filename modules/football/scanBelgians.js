// Balayage des championnats étrangers pour trouver TOUS les Belges (audit du
// 27/10/2026 : 37 Belges suivis à l'étranger seulement, la découverte ne
// parcourant que les compétitions importées et la nationalité principale).
//
// Une page de /players?league&season = 20 joueurs avec nationalité, lieu de
// naissance et statistiques dans ce championnat. On garde les joueurs de
// nationalité belge OU nés en Belgique ; chacun est suivi avec son club, son
// championnat (instantané) et ses chiffres de saison (players.ext.league_stats).
// Lots de pages bornés par exécution, reprise par checkpoint (pipeline global).
import { getProvider } from "./providers";
import { ensureExternalReferences, loadByExternalIds, upsertExternal } from "./sync";
import { birthExtPatch, hasBelgianNationality, providerIdentityPatch } from "@/lib/playerIdentity";
import { playerSnapshotPatch } from "@/lib/playerSnapshot";

// Championnats prioritaires (identifiants API-Football). `calendar` : saison
// calée sur l'année civile (Scandinavie, MLS, Japon).
export const SCAN_LEAGUES = [
  { id: "39", name: "Premier League", country: "England" }, { id: "40", name: "Championship", country: "England" }, { id: "41", name: "League One", country: "England" },
  { id: "61", name: "Ligue 1", country: "France" }, { id: "62", name: "Ligue 2", country: "France" }, { id: "63", name: "National", country: "France" },
  { id: "78", name: "Bundesliga", country: "Germany" }, { id: "79", name: "2. Bundesliga", country: "Germany" }, { id: "80", name: "3. Liga", country: "Germany" },
  { id: "135", name: "Serie A", country: "Italy" }, { id: "136", name: "Serie B", country: "Italy" },
  { id: "140", name: "La Liga", country: "Spain" }, { id: "141", name: "Segunda División", country: "Spain" },
  { id: "88", name: "Eredivisie", country: "Netherlands" }, { id: "89", name: "Eerste Divisie", country: "Netherlands" },
  { id: "94", name: "Primeira Liga", country: "Portugal" }, { id: "95", name: "Liga Portugal 2", country: "Portugal" },
  { id: "203", name: "Süper Lig", country: "Turkey" }, { id: "204", name: "1. Lig", country: "Turkey" },
  { id: "197", name: "Super League 1", country: "Greece" },
  { id: "179", name: "Premiership", country: "Scotland" }, { id: "180", name: "Championship", country: "Scotland" },
  { id: "207", name: "Super League", country: "Switzerland" }, { id: "208", name: "Challenge League", country: "Switzerland" },
  { id: "218", name: "Bundesliga", country: "Austria" },
  { id: "119", name: "Superliga", country: "Denmark" },
  { id: "103", name: "Eliteserien", country: "Norway", calendar: true },
  { id: "113", name: "Allsvenskan", country: "Sweden", calendar: true },
  { id: "106", name: "Ekstraklasa", country: "Poland" },
  { id: "318", name: "1. Division", country: "Cyprus" },
  { id: "210", name: "HNL", country: "Croatia" },
  { id: "345", name: "Czech Liga", country: "Czech-Republic" },
  { id: "283", name: "Liga I", country: "Romania" },
  { id: "271", name: "NB I", country: "Hungary" },
  { id: "172", name: "First League", country: "Bulgaria" },
  { id: "286", name: "Super Liga", country: "Serbia" },
  { id: "383", name: "Ligat Ha'al", country: "Israel" },
  { id: "261", name: "National Division", country: "Luxembourg" },
  { id: "307", name: "Pro League", country: "Saudi-Arabia" },
  { id: "305", name: "Stars League", country: "Qatar" },
  { id: "301", name: "Pro League", country: "United-Arab-Emirates" },
  { id: "253", name: "MLS", country: "USA", calendar: true },
  { id: "98", name: "J1 League", country: "Japan", calendar: true },
  // Ajoutés le 23/12/2026 : des Belges de la base y ont joué, mais personne ne les relisait.
  // Un identifiant qui ne correspond pas à son pays est écarté dès la première page.
  { id: "332", name: "Super Liga", country: "Slovakia" }, { id: "373", name: "1. SNL", country: "Slovenia" },
  { id: "310", name: "Superliga", country: "Albania" }, { id: "107", name: "I Liga", country: "Poland" },
  { id: "219", name: "2. Liga", country: "Austria" }, { id: "42", name: "League Two", country: "England" },
  { id: "865", name: "Liga 3", country: "Portugal" }, { id: "494", name: "Super League 2", country: "Greece" },
  { id: "173", name: "Second League", country: "Bulgaria" }, { id: "235", name: "Premier League", country: "Russia" },
  { id: "188", name: "A-League", country: "Australia" }, { id: "274", name: "Liga 1", country: "Indonesia" },
  { id: "244", name: "Veikkausliiga", country: "Finland", calendar: true }, { id: "71", name: "Serie A", country: "Brazil", calendar: true },
  { id: "255", name: "USL Championship", country: "USA", calendar: true },
];
export const SCAN_PAGES_PER_RUN = 8;

// Championnats de jeunes et de réserves (23/12/2026 : K. Furo joue chez les U21 de Brentford,
// invisible chez nous). Leurs chiffres restent à part, dans players.ext.youth_stats : ils ne
// déplacent jamais un joueur et ne s'ajoutent jamais à sa saison en équipe première.
export const YOUTH_LEAGUES = [
  { id: "702", name: "Premier League 2", country: "England", youth: true }, { id: "703", name: "Professional Development League", country: "England", youth: true },
  { id: "705", name: "Primavera", country: "Italy", youth: true }, { id: "488", name: "Bundesliga U19", country: "Germany", youth: true },
  { id: "675", name: "Championnat U21", country: "Netherlands", youth: true }, { id: "1152", name: "Championnat U19", country: "Netherlands", youth: true },
  { id: "701", name: "Liga Revelação U23", country: "Portugal", youth: true }, { id: "14", name: "Youth League", country: "World", youth: true },
];
// Les jeunes d'abord : leurs chiffres n'existent nulle part ailleurs chez nous.
export const SCAN_TARGETS = [...YOUTH_LEAGUES, ...SCAN_LEAGUES];

const sameCountry = (a, b) => String(a || "").toLowerCase().replace(/[^a-z]/g, "") === String(b || "").toLowerCase().replace(/[^a-z]/g, "");

// Saison API d'un championnat : année de début (bascule au 1er juillet), ou
// année civile pour les championnats `calendar`.
export function scanSeason(league, now = new Date()) {
  const year = now.getUTCFullYear();
  return league.calendar ? year : (now.getUTCMonth() >= 6 ? year : year - 1);
}

// Lien belge : nationalité belge (même parmi d'autres) ou naissance en Belgique.
export const hasBelgianLink = (player) => hasBelgianNationality(player?.nationality) || /^(belgium|belgique)$/i.test(String(player?.birth_country || "").trim());

// D. Moreira (AC Milan, international belge) : « Portugal, né au Portugal » pour le
// fournisseur, « Portugal, Belgique » sur sa fiche. Écarté du relevé, il n'avait aucun
// chiffre de Serie A (22/12/2026). Une lecture par page, aucun appel API.
async function knownBelgianIds(db, providerKey, players) {
  const ids = players.filter((player) => !hasBelgianLink(player)).map((player) => player.external_id);
  if (!ids.length) return new Set();
  const { data, error } = await db.from("players").select("external_id,nationality").eq("source", providerKey).eq("tracked", true).in("external_id", ids);
  if (error) throw error;
  return new Set((data || []).filter((row) => hasBelgianNationality(row.nationality)).map((row) => row.external_id));
}

const youthTeam = (name) => /\b(u\d{2}|ii|b|jong|reserves?|youth|academy)\b/i.test(String(name || ""));

// Ce que le balayage d'un championnat peut écrire sur une fiche (28/10/2026 :
// M. Godts affiché à l'Ajax — 1 match d'Eredivisie avant son transfert — alors que
// son affectation active de la saison est le PSG).
//  - club : pas si une affectation active de la saison désigne un autre club ;
//  - chiffres de championnat : jamais ceux d'un autre club par-dessus ceux du club
//    actif ; sans club actif, même saison, on garde le championnat le plus joué.
// Sans club actif, le club suit les chiffres gardés (jamais un club et les chiffres d'un autre).
export function scanWrites({ current = null, clubId = null, stats = {}, seasonLabel, activeClubId = null }) {
  const previous = current?.ext?.league_stats;
  let updateStats = true;
  if (previous && previous.season === seasonLabel && previous.club_id !== clubId) {
    updateStats = activeClubId
      ? previous.club_id !== activeClubId || clubId === activeClubId
      : (Number(stats.appearances) || 0) >= (Number(previous.appearances) || 0);
  }
  const updateClub = activeClubId ? !clubId || activeClubId === clubId : updateStats;
  return { updateClub, updateStats };
}

async function savePlayers(db, providerKey, league, season, found, now) {
  if (!found.length) return { saved: 0, created: 0 };
  const teams = [...new Map(found.filter((player) => player.team).map((player) => [player.team.external_id, player.team])).values()];
  const domesticLeague = { id: league.id, name: league.name, country: league.country, logo: league.logo || null };
  // Clubs : créés s'ils manquent, pays et championnat national ajoutés à ext.
  await upsertExternal(db, "clubs", providerKey, teams.map((team) => ({ external_id: team.external_id, name: team.name, logo_url: team.logo_url, ext: { country: league.country, domestic_league: domesticLeague } })), ["name", "logo_url"], { extMode: "merge" });
  const clubs = await loadByExternalIds(db, "clubs", providerKey, teams.map((team) => team.external_id), "id,external_id,team_type,ext");
  const existing = await loadByExternalIds(db, "players", providerKey, found.map((player) => player.external_id), "id,external_id,locked,club_id,nationality,country,competition,first_name,ext");
  const competition = { name: league.name, competition_scope: "etranger", competition_type: "league", ext: { country: league.country, providerType: "League" } };
  const seasonLabel = `${season}-${season + 1}`;
  // Affectations actives de la saison (effectifs importés), sélections écartées.
  const playerIds = [...existing.values()].map((row) => row.id);
  const { data: activeRows, error: activeError } = playerIds.length
    ? await db.from("player_team_seasons").select("player_id,club_id").in("player_id", playerIds).eq("active", true).eq("season_start_year", season)
    : { data: [], error: null };
  if (activeError) throw activeError;
  const activeClubIds = [...new Set((activeRows || []).map((row) => row.club_id))];
  const { data: activeClubs, error: activeClubsError } = activeClubIds.length ? await db.from("clubs").select("id,team_type").in("id", activeClubIds) : { data: [], error: null };
  if (activeClubsError) throw activeClubsError;
  const nationalIds = new Set((activeClubs || []).filter((row) => row.team_type === "national").map((row) => row.id));
  const activeClubOf = new Map((activeRows || []).filter((row) => !nationalIds.has(row.club_id)).map((row) => [row.player_id, row.club_id]));
  let saved = 0; let created = 0;
  for (const player of found) {
    const current = existing.get(player.external_id) || null;
    if (current?.locked) continue;
    const club = player.team ? clubs.get(player.team.external_id) : null;
    const birth = birthExtPatch(current, player).ext?.birth || current?.ext?.birth;
    const writes = scanWrites({ current, clubId: club?.id || null, stats: player.stats, seasonLabel, activeClubId: current ? activeClubOf.get(current.id) || null : null });
    const leagueStats = { season: seasonLabel, league: league.name, league_id: league.id, league_logo: league.logo || null, country: league.country, club_id: club?.id || null, scanned_at: now.toISOString(), ...player.stats };
    const patch = {
      source: providerKey,
      external_id: player.external_id,
      ...providerIdentityPatch(current, { nationality: player.nationality, birth_date: player.birth_date, name: player.name, first_names: player.first_names, photo_url: player.photo_url }),
      ...(player.position ? { position: player.position } : {}),
      ...(player.age != null ? { age: player.age } : {}),
      ...(club && writes.updateClub ? playerSnapshotPatch({ existing: current, club, competition, season: seasonLabel, primaryClub: !youthTeam(player.team?.name) && club.team_type !== "national", now }) : {}),
      ext: { ...(current?.ext || {}), ...(birth ? { birth } : {}), ...(writes.updateStats ? { league_stats: leagueStats } : {}) },
      tracked: true,
      active: true,
      synced_at: now.toISOString(),
    };
    if (current) {
      const { error } = await db.from("players").update(patch).eq("id", current.id).eq("locked", false);
      if (error) throw error;
    } else {
      const { error } = await db.from("players").insert(patch);
      if (error) throw error;
      created++;
    }
    saved++;
  }
  return { saved, created };
}

// Chiffres d'un championnat de jeunes : une entrée par championnat, saison en cours seulement.
export function youthStatsPatch(ext, league, seasonLabel, player, now) {
  const previous = ext?.youth_stats?.season === seasonLabel ? ext.youth_stats.leagues : {};
  return { ...(ext || {}), youth_stats: { season: seasonLabel, leagues: { ...previous, [league.id]: { league: league.name, team: player.team?.name || null, scanned_at: now.toISOString(), ...player.stats } } } };
}

async function saveYouthPlayers(db, providerKey, league, season, found, now) {
  const played = found.filter((player) => player.team && Number(player.stats?.appearances) > 0);
  if (!played.length) return { saved: 0, created: 0 };
  const existing = await loadByExternalIds(db, "players", providerKey, played.map((player) => player.external_id), "id,external_id,locked,club_id,nationality,first_name,ext");
  // Un club de jeunes n'est créé que pour un joueur sans aucun club chez nous. La Youth
  // League ne donne pas le pays : personne n'y est créé, seuls les joueurs connus sont complétés.
  const homeless = league.country === "World" ? [] : played.filter((player) => !existing.get(player.external_id)?.club_id && !existing.get(player.external_id)?.locked);
  await ensureExternalReferences(db, "clubs", providerKey, homeless.map(({ team }) => ({ external_id: team.external_id, name: team.name, logo_url: team.logo_url, team_type: "youth", ext: { country: league.country } })));
  const clubs = await loadByExternalIds(db, "clubs", providerKey, homeless.map(({ team }) => team.external_id), "id,external_id");
  const seasonLabel = `${season}-${season + 1}`;
  let saved = 0; let created = 0;
  for (const player of played) {
    const current = existing.get(player.external_id) || null;
    if (current?.locked) continue;
    const clubId = current?.club_id || clubs.get(player.team.external_id)?.id || null;
    if (!clubId && !current) continue;
    const birth = birthExtPatch(current, player).ext?.birth || current?.ext?.birth;
    const patch = {
      ...providerIdentityPatch(current, { nationality: player.nationality, birth_date: player.birth_date, name: player.name, first_names: player.first_names, photo_url: player.photo_url }),
      ...(current?.club_id || !clubId ? {} : { club_id: clubId }),
      ext: youthStatsPatch({ ...(current?.ext || {}), ...(birth ? { birth } : {}) }, league, seasonLabel, player, now),
    };
    const { error } = current
      ? await db.from("players").update(patch).eq("id", current.id).eq("locked", false)
      : await db.from("players").insert({ source: providerKey, external_id: player.external_id, ...(player.position ? { position: player.position } : {}), ...(player.age != null ? { age: player.age } : {}), ...patch, tracked: false, active: true, synced_at: now.toISOString() });
    if (error) throw error;
    if (!current) created++;
    saved++;
  }
  return { saved, created };
}

// Trois matchs pleins : assez pour garder un joueur, le classement en demande davantage.
const TOTALS_MIN_MINUTES = 270;

// Bilans de tous les joueurs de la page, déjà reçus : ils servent à classer les Belges de ce
// championnat (fiche joueur). Une écriture en échec ne bloque jamais la recherche des Belges.
async function saveLeagueTotals(db, league, season, players, now) {
  const rows = [...new Map(players.filter((player) => player.name && (player.totals?.minutes || 0) >= TOTALS_MIN_MINUTES).map((player) => [player.external_id, {
    league_id: String(league.id), season, player_external_id: player.external_id, name: player.name, photo_url: player.photo_url || null, position: player.position || null,
    team_external_id: player.team?.external_id || null, team_name: player.team?.name || null, team_logo: player.team?.logo_url || null, ...player.totals, scanned_at: now.toISOString(),
  }])).values()];
  if (!rows.length) return true;
  const { error } = await db.from("league_player_totals").upsert(rows, { onConflict: "league_id,season,player_external_id" });
  return !error;
}

export async function scanBelgians(db, ctx = {}) {
  const provider = getProvider("apifootball");
  if (!provider?.fetchLeaguePlayersPage) return { detail: "Balayage non supporté par le fournisseur.", complete: true };
  const leagues = ctx.leagues || SCAN_TARGETS;
  const now = ctx.now || new Date();
  let leagueIndex = Math.max(0, Number(ctx.resumeState?.leagueIndex) || 0);
  let page = Math.max(1, Number(ctx.resumeState?.page) || 1);
  const pageBudget = Math.max(1, Math.min(SCAN_PAGES_PER_RUN, Math.floor(Number(ctx.requestLimit) || SCAN_PAGES_PER_RUN)));
  const notes = [];
  let pagesDone = 0; let found = 0; let created = 0;
  while (pagesDone < pageBudget && leagueIndex < leagues.length) {
    const target = leagues[leagueIndex];
    const season = scanSeason(target, now);
    const { players, pages } = await provider.fetchLeaguePlayersPage(target.id, season, page, ctx);
    pagesDone++;
    const apiCountry = players.find((player) => player.league?.country)?.league.country;
    // Identifiant de la liste incorrect : championnat écarté dès la 1re page.
    if (page === 1 && apiCountry && !sameCountry(apiCountry, target.country)) {
      notes.push(`${target.name} (${target.id}) écarté : pays API « ${apiCountry} »`);
      leagueIndex++; page = 1;
    } else {
      const known = await knownBelgianIds(db, "apifootball", players);
      const belgians = players.filter((player) => hasBelgianLink(player) || known.has(player.external_id));
      const league = target.youth ? target : { ...target, name: players.find((player) => player.league?.name)?.league.name || target.name, logo: players.find((player) => player.league?.logo)?.league.logo || null };
      const result = await (target.youth ? saveYouthPlayers : savePlayers)(db, "apifootball", league, season, belgians, now);
      found += result.saved; created += result.created;
      if (!target.youth && !await saveLeagueTotals(db, target, season, players, now)) notes.push(`bilans de ${target.name} non gardés (page ${page})`);
      if (page >= pages || !players.length) { leagueIndex++; page = 1; } else page++;
    }
    await ctx.saveCheckpoint?.({ leagueIndex, page });
  }
  const complete = leagueIndex >= leagues.length;
  return {
    detail: `${pagesDone} page(s) · ${found} Belge(s) mis à jour dont ${created} nouveau(x) · championnat ${Math.min(leagueIndex + 1, leagues.length)}/${leagues.length}${notes.length ? ` · ${notes.join(" ; ")}` : ""}`,
    complete,
    progress: { current: leagueIndex, total: leagues.length, unit: "championnats" },
  };
}
