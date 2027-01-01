import { isWeakSeasonRow, sameMinutes } from "@/lib/playerSeasons";

// Protection des carrières contre les lignes dégradées du fournisseur (relevé du 01/01/2027,
// voir lib/playerSeasons.js). Deux questions différentes :
//  - les CHIFFRES sont-ils empruntés à un autre club ? Décidable seul : une ligne dégradée qui
//    reprend les minutes d'une ligne fiable d'un autre club, même championnat, même saison ;
//  - le CLUB est-il faux ? Indécidable seul : un joueur parti en janvier dans le même
//    championnat produit la même signature (T. Verlinden, Beerschot puis OHL, 2024-2025 :
//    1 755 minutes des deux côtés, alors qu'il a bien rejoint Louvain). Il faut une date
//    d'arrivée contrôlée, enregistrée par le marqueur `ext.wrong_club`.
const year = (value) => (String(value ?? "").match(/\d{4}/) || [""])[0];
const weakExt = (ext) => isWeakSeasonRow({ bench: ext?.substitutes?.bench, entered: ext?.substitutes?.in });
const BORROWED_SHARE = 0.9;

// Faux club confirmé à la main : ligne verrouillée portant `ext.wrong_club`. Le club ne
// revient plus dans le parcours de cette saison, quel que soit l'import.
const isWrongClub = (row) => row.locked === true && row.ext?.wrong_club === true;
export const clubSeasonKey = (clubId, season) => `${clubId}:${year(season)}`;
export const wrongClubSeasons = (rows = []) => new Set(rows.filter(isWrongClub).map((row) => clubSeasonKey(row.club_id, row.season)));

export const isWeakStat = (row) => !row.locked && weakExt(row.ext);
// Seule une ligne contrôlée à la main ou complète peut servir de preuve.
export const isTrustedStat = (row) => !isWrongClub(row) && (row.locked === true || (Boolean(row.ext?.substitutes) && !weakExt(row.ext))) && Number(row.minutes) > 0;

export const hasBorrowedFigures = (row, rows = []) => isWeakStat(row) && Number(row.minutes) > 0
  && rows.some((other) => isTrustedStat(other) && other.club_id !== row.club_id && other.competition_id === row.competition_id
    && year(other.season) === year(row.season) && sameMinutes(row, other, BORROWED_SHARE));

// Une même clé club + compétition peut revenir plusieurs fois : la ligne complète d'abord,
// puis la plus fournie, sans jamais additionner.
export function preferredStat(previous, row) {
  if (!previous) return row;
  if (weakExt(previous.ext) !== weakExt(row.ext)) return weakExt(previous.ext) ? row : previous;
  const rank = (item) => Number(item?.stats?.minutes || 0) * 1000 + Number(item?.stats?.appearances || 0);
  return rank(row) > rank(previous) ? row : previous;
}
