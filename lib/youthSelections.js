import { clubFamilyName, sameClubFamily } from "./clubFamily";
import { compatiblePersonNames, normalizePersonName } from "./officialNames";
import { hasBelgianNationality } from "./playerIdentity";

// Listes officielles (RBFA, FIFA) reliées aux fiches joueurs de la page Espoirs.
// Les fiches U16 à U19 n'ont souvent ni date de naissance ni nationalité : le nom seul
// ne suffit donc jamais. Il faut en plus le même club, ou une présence dans la
// sélection belge de jeunes du fournisseur, et une seule fiche possible.
export const SELECTION_LEVELS = ["senior", "u21", "u19", "u18", "u17"];
const rank = (level) => { const index = SELECTION_LEVELS.indexOf(level); return index < 0 ? 99 : index; };

// Année de naissance minimale : 2008 pour les U19 de 2026-2027. Les U21 jouent une
// campagne de deux ans (nés à partir de 2004 pour l'Euro 2027).
export function oldestBirthYear(level, now = new Date()) {
  const season = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  if (level === "u21") return (season % 2 ? season + 2 : season + 1) - 23;
  return /^u\d\d$/.test(level) ? season + 1 - Number(level.slice(1)) : 0;
}

export function officialYouthRosters(settings = {}) {
  const monitor = settings.football_rbfa_monitor || {};
  const rows = SELECTION_LEVELS.flatMap((level) => (monitor[level]?.players || []).map((person) => ({ ...person, level, birthDate: null })));
  const worldCup = (settings.football_fifa_u17_2026_belgium?.players || []).map((person) => ({ ...person, level: null, worldCup: true }));
  return [...rows, ...worldCup].filter((person) => person?.name);
}

// Rapprochements { person, id } : une seule fiche possible par personne.
function rosterLinks({ rosters, players, called, clubs, now }) {
  const known = new Map(players.map((player) => [player.id, player]));
  const links = [];
  for (const person of rosters) {
    const birthYear = person.level ? oldestBirthYear(person.level, now) : 0;
    let matches = person.playerId ? [known.get(person.playerId)].filter(Boolean) : players.filter((player) => {
      const birth = String(player.birth_date || "").slice(0, 10);
      if (birth && (person.birthDate ? birth !== person.birthDate : Number(birth.slice(0, 4)) < birthYear)) return false;
      if (player.nationality && !hasBelgianNationality(player.nationality) && !called.has(player.id)) return false;
      if (!called.has(player.id) && !sameClubFamily({ name: person.club }, clubs[player.club_id])) return false;
      return compatiblePersonNames(person.name, player.name) || sameWords(person.name, player.name);
    });
    // Fiche en double (M. Seghers) : celle de la sélection du fournisseur.
    if (matches.length > 1) matches = matches.filter((player) => called.has(player.id));
    if (matches.length === 1) links.push({ person, id: matches[0].id });
  }
  return links;
}

// Joueurs d'une liste officielle sans fiche sûre chez nous : nom, club et sélection
// la plus élevée, rien d'autre.
export function unlinkedYouth({ rosters = [], players = [], callups = [], clubs = {}, now = new Date() }) {
  const called = new Set(callups.map((row) => row.player_id));
  const linked = new Set(rosterLinks({ rosters, players, called, clubs, now }).map(({ person }) => normalizePersonName(person.name)));
  const people = new Map();
  for (const person of rosters) {
    const name = normalizePersonName(person.name);
    if (!["u21", "u19", "u18", "u17"].includes(person.level) || linked.has(name)) continue;
    const previous = people.get(name);
    if (!previous || rank(person.level) < rank(previous.level)) people.set(name, { name: person.name, club: officialClub(person.club, clubs)?.name || null, level: person.level });
  }
  return [...people.values()].sort((x, y) => rank(x.level) - rank(y.level) || x.name.localeCompare(y.name, "fr"));
}

// Renvoie Map(id → { level, current, worldCup, birthDate, clubName, maxAge }).
// callups : { player_id, source, level } actives des sélections belges de jeunes.
export function linkYouthSelections({ rosters = [], players = [], callups = [], clubs = {}, now = new Date() }) {
  const called = new Set(callups.map((row) => row.player_id));
  const found = new Map();
  const add = (id, patch) => {
    const previous = found.get(id) || { level: null, current: false, worldCup: false, birthDate: null, clubName: null };
    const better = patch.level && (!previous.level || (patch.current && !previous.current) || (patch.current === previous.current && rank(patch.level) < rank(previous.level)));
    found.set(id, {
      level: better ? patch.level : previous.level,
      current: better ? patch.current : previous.current,
      worldCup: previous.worldCup || Boolean(patch.worldCup),
      birthDate: previous.birthDate || patch.birthDate || null,
      clubName: previous.clubName || patch.clubName || null,
    });
  };
  const links = rosterLinks({ rosters, players, called, clubs, now });
  for (const { person, id } of links) {
    // Deux joueurs d'une même liste sur une seule fiche : on ne tranche pas.
    if (links.some((other) => other.id === id && other.person !== person && other.person.level === person.level)) continue;
    add(id, { level: person.level, current: Boolean(person.level), worldCup: person.worldCup, birthDate: person.birthDate, clubName: person.club });
  }
  for (const row of callups) add(row.player_id, { level: row.level, current: ["rbfa", "fifa"].includes(row.source) });
  // Sans date de naissance, la catégorie donne au moins un âge maximum : U17 à U19
  // de la saison, ou effectif U17 du fournisseur (génération précédente au plus).
  for (const entry of found.values()) {
    const known = entry.level && entry.level !== "u21" && (entry.current || entry.level === "u17") ? oldestBirthYear(entry.level, now) : 0;
    entry.maxAge = known ? now.getUTCFullYear() - known + (entry.current ? 0 : 1) : null;
  }
  return found;
}

// Noms de famille composés donnés dans un autre ordre.
function sameWords(a, b) {
  const words = (value) => normalizePersonName(value).split(" ").sort().join(" ");
  return normalizePersonName(b).split(" ").every((part) => part.length > 1) && words(a) === words(b);
}

// Club annoncé par la fédération, pour une fiche sans club : le nôtre s'il est connu.
export function officialClub(name, clubs = {}) {
  if (!name) return null;
  const label = String(name).replace(/\s*\([A-Z]{3}\)\s*$/, "");
  const family = clubFamilyName(label);
  const same = Object.values(clubs).filter((club) => club.team_type !== "national" && !club.parent_club_id && clubFamilyName(club.name) === family);
  const first = same.filter((club) => !/\b(jong|ii|iii|b|u\s?\d{2}|futures|nxt|sl16)\b/i.test(club.name));
  return first.length === 1 ? first[0] : { id: null, name: label };
}
