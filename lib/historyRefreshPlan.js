// Planification pure sur un instantané fourni, sans accès réseau ni exécution.
export const PLAYER_HISTORY_SCOPES = Object.freeze({ pro_league: 10, challenger: 5, champions: 5, europa: 5, conference: 5, belgians: 10 });
export function previousSeasons(currentStartYear, count) {
  if (!Number.isInteger(currentStartYear) || !Number.isInteger(count) || count < 0 || count > 10) throw new Error("Fenêtre de saisons invalide");
  return Array.from({ length: count }, (_, index) => String(currentStartYear - count + index));
}
export function planPlayerHistory(players, currentStartYear) {
  if (!Array.isArray(players)) throw new Error("Liste de joueurs requise");
  const grouped = new Map(), issues = [];
  for (const player of players) {
    if (!player?.id) { issues.push({ reason: "identifiant joueur absent" }); continue; }
    if (!Array.isArray(player.scopes) || !player.scopes.length) { issues.push({ id: player.id, reason: "périmètre absent" }); continue; }
    const unknown = player.scopes.filter((scope) => !PLAYER_HISTORY_SCOPES[scope]);
    if (unknown.length) throw new Error(`Périmètre inconnu : ${unknown.join(", ")}`);
    const current = grouped.get(player.id) || { id: player.id, scopes: new Set(), seasons: {} };
    for (const scope of player.scopes) current.scopes.add(scope);
    for (const [season, status] of Object.entries(player.seasons || {})) {
      if (current.seasons[season] && current.seasons[season] !== status) throw new Error(`États contradictoires pour ${player.id}, saison ${season}`);
      current.seasons[season] = status;
    }
    grouped.set(player.id, current);
  }
  const work = []; let completed = 0;
  for (const player of grouped.values()) {
    const scopes = [...player.scopes].sort();
    const years = Math.max(...scopes.map((scope) => PLAYER_HISTORY_SCOPES[scope]));
    for (const season of previousSeasons(currentStartYear, years)) {
      const status = player.seasons[season] || "unknown";
      if (status === "done") { completed++; continue; }
      if (!["unknown", "missing", "error", "running", "unavailable"].includes(status)) throw new Error(`État inconnu : ${status}`);
      work.push({ playerId: player.id, season, status, action: { unknown: "verify", missing: "import", error: "retry", running: "wait", unavailable: "investigate" }[status], scopes });
    }
  }
  return { players: grouped.size, completed, work, issues };
}
export function planCompetitionArchives(competitions, currentStartYear, count = 3) {
  if (!Array.isArray(competitions)) throw new Error("Liste de compétitions requise");
  const years = previousSeasons(currentStartYear, count), work = [], seen = new Set(); let verified = 0;
  for (const competition of competitions) {
    if (!competition?.id || seen.has(competition.id)) throw new Error("Compétition absente ou répétée"); seen.add(competition.id);
    for (const season of years) {
      const status = competition.seasons?.[season] || "unknown";
      if (status === "verified") { verified++; continue; }
      if (!["unknown", "missing", "partial", "error", "unavailable"].includes(status)) throw new Error(`État inconnu : ${status}`);
      work.push({ competitionId: competition.id, season, status, action: { unknown: "verify", missing: "import", partial: "repair", error: "retry", unavailable: "investigate" }[status], scope: "results_only" });
    }
  }
  return { verified, work };
}
