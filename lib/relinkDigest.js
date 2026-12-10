import { createHash } from "node:crypto";

// Empreinte du lot complet (pas seulement des 20 liens montrés par l'API).
// Elle lie l'aperçu à sa cible et au curseur ; ce n'est pas une autorisation.
export function relinkDigest({ target, competitionId, afterId, report }) {
  const links = (report.links || []).map((link) => target === "performances"
    ? { id: String(link.id), player_id: String(link.player_id) }
    : { id: String(link.id), side: String(link.side), club_id: String(link.club_id) })
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const providerLeagues = Object.entries(report.providerLeagues || {}).sort(([a], [b]) => a.localeCompare(b));
  return createHash("sha256").update(JSON.stringify({ target, competitionId: competitionId || null, afterId: afterId || null, scanned: report.scanned, linkable: report.linkable, unresolved: report.unresolved, ambiguous: report.ambiguous, noExternalId: report.noExternalId ?? null, competition: report.competition || null, providerLeagues, done: report.done, nextAfterId: report.nextAfterId || null, links })).digest("hex");
}
