// Composition d'une équipe pour la fiche match (terrain + listes).
//
// Titulaires : les joueurs placés sur le terrain par l'API (grid « ligne:colonne »)
// font foi. Le drapeau `starter` venait aussi des statistiques joueurs, où
// l'API marque parfois tout l'effectif « non remplaçant » (constat du
// 27/10/2026 : 23 « titulaires » par équipe) ; il ne sert qu'à défaut de grid.
import { repairMojibake } from "./mojibake";
import { foldText } from "./textMatch";

const parseGrid = (value) => {
  const match = /^(\d+):(\d+)$/.exec(String(value || "").trim());
  return match ? { line: Number(match[1]), column: Number(match[2]) } : null;
};

// Lettre de poste en français (API : G, D, M, F).
const POSITION_LETTERS = { G: "G", D: "D", M: "M", F: "A" };
export const positionLetter = (position) => POSITION_LETTERS[String(position || "").trim().toUpperCase()] || "";

const hex = (value) => {
  const color = String(value || "").trim().replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : null;
};

const TEAM_MARKERS = {
  home: { shirt: "#b91c3b", number: "#ffffff", border: "#fda4af" },
  away: { shirt: "#075985", number: "#ffffff", border: "#7dd3fc" },
};

function luminance(color) {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = parseInt(color.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function lineupKit(colors, side, clubColor = null) {
  const matchColor = hex(colors?.shirt);
  const shirt = matchColor || hex(clubColor);
  if (!shirt) return TEAM_MARKERS[side];
  const base = luminance(shirt);
  const number = matchColor ? hex(colors.number) : null;
  const foreground = number ? luminance(number) : base;
  const contrast = (Math.max(base, foreground) + 0.05) / (Math.min(base, foreground) + 0.05);
  return {
    shirt,
    number: contrast >= 4.5 ? number : base > 0.179 ? "#000000" : "#ffffff",
    border: (matchColor && hex(colors.border)) || "#e2e8f0",
    source: matchColor ? "match" : "club",
  };
}

export function lineupOutfieldKits(homeColors, awayColors, homeClubColor, awayClubColor) {
  const home = lineupKit(homeColors, "home", homeClubColor);
  const away = lineupKit(awayColors, "away", awayClubColor);
  const color = home.shirt.toLowerCase();
  if (color !== away.shirt.toLowerCase()) return { home, away };
  if (away.source !== "match") return { home, away: lineupKit(null, color === TEAM_MARKERS.away.shirt ? "home" : "away") };
  if (home.source !== "match") return { home: lineupKit(null, color === TEAM_MARKERS.home.shirt ? "away" : "home"), away };
  return { home, away };
}

export function teamLineup({ rows = [], lineup = null } = {}) {
  // Note 0 de l’API = joueur non noté (remplaçant entré tard ou resté sur le banc).
  const players = rows.map((row) => ({ ...row, rating: Number(row.rating) > 0 ? Number(row.rating) : null, player_name: repairMojibake(row.player_name), placement: parseGrid(row.grid) }));
  const placed = players.filter((row) => row.placement);
  const starters = placed.length >= 7 ? placed : players.filter((row) => row.starter);
  const starterIds = new Set(starters.map((row) => row.id));
  const bench = players.filter((row) => !starterIds.has(row.id)).sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  const byLine = new Map();
  for (const row of starters.filter((item) => item.placement)) {
    const list = byLine.get(row.placement.line) || [];
    list.push(row);
    byLine.set(row.placement.line, list);
  }
  const lines = [...byLine.entries()].sort((a, b) => a[0] - b[0]).map(([, list]) => list.sort((a, b) => a.placement.column - b.placement.column));
  const colors = lineup?.ext?.team?.colors || {};
  return {
    formation: lineup?.formation || null,
    coach: lineup?.ext?.coach?.name ? { name: repairMojibake(lineup.ext.coach.name), photo: lineup.ext.coach.photo || null } : null,
    starters: [...starters].sort((a, b) => (a.placement?.line ?? 99) - (b.placement?.line ?? 99) || (a.placement?.column ?? 99) - (b.placement?.column ?? 99) || (a.number ?? 99) - (b.number ?? 99)),
    bench,
    lines,
    colors: {
      player: { shirt: hex(colors.player?.primary), number: hex(colors.player?.number), border: hex(colors.player?.border) },
      goalkeeper: { shirt: hex(colors.goalkeeper?.primary), number: hex(colors.goalkeeper?.number), border: hex(colors.goalkeeper?.border) },
    },
  };
}

// Pastille de note pleine (lisible sur le terrain comme dans les listes).
export function ratingBadge(value) {
  const rating = Number(value);
  if (value == null || !Number.isFinite(rating)) return "bg-white/[0.08] text-muted";
  if (rating >= 8) return "bg-emerald-400 text-slate-950";
  if (rating >= 7) return "bg-lime-400 text-slate-950";
  if (rating >= 6) return "bg-amber-300 text-slate-950";
  return "bg-red-400 text-white";
}

// Précision d'un fait de match en français ; null si l'icône suffit
// (« Normal Goal », « Yellow Card »…).
const EVENT_DETAILS = [
  [/^normal goal$|^yellow card$|^red card$|^substitution \d+$/i, null],
  [/^own goal$/i, "contre son camp"],
  [/^penalty$/i, "penalty"],
  [/^missed penalty$/i, "penalty manqué"],
  [/^second yellow card$/i, "deuxième jaune"],
  [/^goal cancelled$/i, "but annulé"],
  [/^penalty confirmed$/i, "penalty confirmé"],
  [/^card upgrade$/i, "carton aggravé"],
];
export function eventDetailLabel(detail) {
  const text = String(detail ?? "").trim();
  if (!text) return null;
  const rule = EVENT_DETAILS.find(([pattern]) => pattern.test(text));
  return rule ? rule[1] : text;
}

// Joueur d'un fait de match retrouvé par son nom parmi les joueurs DU match :
// le passeur et le joueur entrant n'ont pas d'identifiant en base, et l'API
// abrège les noms (« W. Boteli » pour « Winsley Boteli Mokango »). Initiale +
// nom de famille, sans accents ; lien posé seulement si un seul joueur correspond.
const words = (text) => foldText(repairMojibake(text)).replace(/[^\p{L}\p{N}.\s'-]/gu, " ").split(/\s+/).filter(Boolean);

export function findMatchPlayer(name, rows = []) {
  const target = words(name);
  if (!target.length) return null;
  const candidates = rows.filter((row) => row.player_id && row.player_name);
  const exact = candidates.filter((row) => words(row.player_name).join(" ") === target.join(" "));
  const pick = (list) => (new Set(list.map((row) => row.player_id)).size === 1 ? list[0].player_id : null);
  if (exact.length) return pick(exact);
  const initial = /^(\p{L})\.$/u.exec(target[0])?.[1];
  const surname = initial ? target.slice(1) : target;
  if (!surname.length) return null;
  const loose = candidates.filter((row) => {
    const parts = words(row.player_name);
    return surname.every((part) => parts.includes(part)) && (!initial || parts[0]?.startsWith(initial));
  });
  return pick(loose);
}

export function matchEventMinute(event) {
  return event.minute != null ? `${event.minute}${event.extra_minute ? `+${event.extra_minute}` : ""}’` : null;
}

export function matchSubstitution(event, rows = [], players = {}) {
  if (event.type !== "sub") return null;
  const teammates = event.club_id ? rows.filter((row) => row.club_id === event.club_id) : rows;
  // API-Football: player = sortant, assist = entrant.
  const resolve = (label, externalId, playerId = null) => {
    const matches = externalId ? teammates.filter((row) =>
      String(row.player_external_id) === String(externalId) && (!event.source || row.source === event.source)) : [];
    const matched = matches.length === 1 ? matches[0] : null;
    const id = playerId || matched?.player_id;
    const name = repairMojibake(label || players[id]?.name || matched?.player_name || "").trim();
    const resolvedId = id || findMatchPlayer(name, teammates);
    const exactNumber = matched && (!playerId || playerId === matched.player_id) ? matched.number : null;
    const recordedNumbers = new Set((resolvedId ? teammates.filter((row) => row.player_id === resolvedId) : [])
      .map((row) => row.number).filter((value) => Number.isInteger(value) && value >= 0));
    const number = Number.isInteger(exactNumber) && exactNumber >= 0 ? exactNumber
      : recordedNumbers.size === 1 ? [...recordedNumbers][0] : null;
    return { name, id: resolvedId, number };
  };
  return {
    minute: matchEventMinute(event),
    clubId: event.club_id,
    outgoing: resolve(event.player_name, event.provider_player_id, event.player_id),
    incoming: resolve(event.assist_name, event.provider_assist_id),
  };
}
