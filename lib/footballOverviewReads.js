import { PUBLIC_PLAYER_FIELDS } from "./publicFootballData";
import { readAll } from "./readAll";

// Fusionne les lectures simultanées, sans mettre les résultats durablement en
// cache : une nouvelle navigation peut retrouver les dernières données.
const inFlight = new WeakMap();
function share(db, key, build) {
  let pending = inFlight.get(db);
  if (!pending) { pending = new Map(); inFlight.set(db, pending); }
  if (pending.has(key)) return pending.get(key);
  const promise = Promise.resolve(build()).finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}

export function readFollowedPlayers(db) {
  return share(db, "players", () => db.from("players").select(`${PUBLIC_PLAYER_FIELDS},birth_date,binational_watch:ext->binational_watch,birth:ext->birth,league_stats:ext->league_stats`).eq("tracked", true).eq("active", true).is("duplicate_of", null));
}

export function readOverviewCompetitions(db) {
  return share(db, "competitions", () => db.from("competitions").select("*"));
}

// Accueil : seulement les compétitions qu'il peut afficher. Avant le 22/12/2026, il
// téléchargeait les 472 compétitions et les 1 935 saisons de la base, soit 1,3 Mo.
const UUID = /^[0-9a-f-]{36}$/i;
export function readHomeCompetitions(db, requestedIds = []) {
  const ids = [...new Set(requestedIds)].filter((id) => UUID.test(id)).sort();
  const visible = "public_visible.is.null,public_visible.eq.true";
  // Une vraie promesse : une requête Supabase repart à chaque « then ».
  return Promise.resolve(db.from("competitions").select("*").or(ids.length ? `${visible},id.in.(${ids.join(",")})` : visible));
}

export function readCompetitionSeasons(db, competitionIds = []) {
  if (!competitionIds.length) return Promise.resolve({ data: [], error: null });
  return readAll(() => db.from("seasons").select("id,competition_id,label,import_status,public_active").in("competition_id", competitionIds));
}
