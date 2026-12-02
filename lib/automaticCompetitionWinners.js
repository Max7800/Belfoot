import { randomUUID } from "node:crypto";
import { loadCupWinnerSuggestions } from "./competitionWinnerSuggestions";
import { updateSiteSettings } from "./siteSettings";
import { absoluteUrl } from "./siteUrl";

const KEY = "football_champions_winners_last";
const INTERVAL = 6 * 60 * 60 * 1000;
const RETRY = 60 * 60 * 1000;
const LEASE = 2 * 60 * 1000;

function due(state, now) {
  const started = Date.parse(state?.running?.at || "");
  if (Number.isFinite(started) && now - started < LEASE) return false;
  const last = Date.parse(state?.at || "");
  return !Number.isFinite(last) || now - last >= (state.ok === false ? RETRY : INTERVAL);
}

// Aucun appel au fournisseur : les sources UEFA et les finales importées sont
// comparées avant ajout. Les entrées manuelles restent prioritaires en base.
export async function runAutomaticCompetitionWinners(db, now = Date.now()) {
  const token = randomUUID();
  const claimed = await updateSiteSettings(db, (settings) => {
    if (settings.football_champions_winners_enabled === false || !due(settings[KEY], now)) return null;
    return { [KEY]: { ...(settings[KEY] || {}), running: { token, at: new Date(now).toISOString() } } };
  });
  if (!claimed) return null;
  let next;
  try {
    const result = await db.from("competitions").select("id,name,provider,external_id,public_visible,competition_type,ext").eq("provider", "apifootball").eq("external_id", "2");
    if (result.error) throw result.error;
    const competitions = (result.data || []).filter((item) => item.public_visible !== false);
    if (competitions.length !== 1 || !["cup", "hybrid"].includes(competitions[0].competition_type)) throw new Error("Ligue des champions introuvable, ambiguë ou de format non pris en charge.");
    const items = await loadCupWinnerSuggestions(db, competitions[0]);
    const candidates = items.filter((item) => item.status === "candidate" && /^\d{4}-\d{4}$/.test(item.season) && (item.source || (item.clubId && item.matchId)))
      .map((item) => ({ season: item.season, winner: item.winner, club_id: item.clubId || null, source: item.source || absoluteUrl(`/matchs/${encodeURIComponent(item.matchId)}`) }));
    const review = items.filter((item) => item.status === "needs_review" && item.reason !== "Import complet non confirmé" && item.reason !== "finale_non_confirmee");
    const saved = await db.rpc("append_competition_winners", { p_competition_id: competitions[0].id, p_entries: candidates });
    if (saved.error) throw saved.error;
    next = { at: new Date().toISOString(), ok: true, added: saved.data, review: review.length, detail: `${saved.data} vainqueur(s) ajouté(s) · ${review.length} saison(s) à vérifier` };
  } catch (error) {
    next = { at: new Date().toISOString(), ok: false, detail: String(error?.message || "Erreur inconnue").replace(/https?:\/\/\S+/gi, "[adresse masquée]").slice(0, 200) };
  }
  await updateSiteSettings(db, (settings) => settings[KEY]?.running?.token === token ? { [KEY]: next } : null);
  return next;
}
