import { UEFA_DRAW_SNAPSHOTS_KEY, validStoredUefaDraw } from "./internationalDrawWatch";
import { UEFA_EURO_2028_PROVISIONAL_KEY, groupsForCountry, validateProvisionalGroups } from "./uefaProvisionalDraw";

// Une source définitive valide prime toujours sur l'article du tirage initial.
// Une erreur ultérieure n'efface pas un relevé valide ; elle reste visible.
export function selectUefaDrawState(event, settings, { belgiumOnly = false } = {}) {
  if (!event) return null;
  const draw = settings?.[UEFA_DRAW_SNAPSHOTS_KEY]?.[event.id];
  if (Number.isFinite(Date.parse(draw?.observedAt || "")) && validStoredUefaDraw(event, draw.groups)) {
    const groups = belgiumOnly ? draw.groups.filter((group) => group.teams.some((team) => team.code === "BEL")) : draw.groups;
    return groups.length ? { type: "verified", groups, allGroups: draw.groups, observedAt: draw.observedAt, pending: Boolean(draw.pending), error: draw.error || null } : null;
  }
  if (event.id !== "euro-2028-qualifying") return null;
  const provisional = settings?.[UEFA_EURO_2028_PROVISIONAL_KEY];
  if (!Number.isFinite(Date.parse(provisional?.observedAt || "")) || !validateProvisionalGroups(provisional.groups)) return null;
  const groups = belgiumOnly ? groupsForCountry(provisional.groups, "Belgium") : provisional.groups;
  return groups.length ? { type: "provisional", groups, observedAt: provisional.observedAt, error: provisional.error || null } : null;
}
