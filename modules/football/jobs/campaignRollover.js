// Renouvellement automatique d'une campagne (lib/campaignRollover.js) :
// 1 appel pour lire les saisons de la ligue, puis, seulement si une nouvelle
// campagne en cours ou future datée n'est pas encore importée (ou importée sans aucun
// match) : autorisation dans le plan pour CETTE compétition, import complet
// au niveau choisi pour la compétition (« Archive résultats » par défaut,
// ~4 appels), contrôles de publication et marquage
// contrôles puis publication automatique si les données de base sont sûres.
// Les détails et effectifs peuvent continuer à se compléter après publication.
//
// Résultat structuré (meta.status, enregistré par le cron) : ineligible,
// no-campaign, up-to-date, not-prepared, waiting (calendrier pas encore publié),
// incomplete (contrôles non satisfaits), ready.
import "@/modules/football/apifootball";
import { getProvider } from "../providers";
import { requireCompetitionId } from "@/lib/jobScope";
import { detectNewCampaign, planWithCampaign, rolloverEligibility, WAITING_RETRY_HOURS } from "@/lib/campaignRollover";
import { auditSeasonReadiness } from "@/lib/seasonReadiness";
import { updateSiteSettings } from "@/lib/siteSettings";
import { syncCompetition } from "../syncCompetition";

const result = (status, detail, extra = {}) => ({ detail, meta: { status, ...extra } });

async function campaignMatchCount(db, competitionId, label) {
  const { data: season, error } = await db.from("seasons").select("id").eq("competition_id", competitionId).eq("label", label).maybeSingle();
  if (error) throw error;
  if (!season) return 0;
  const { count, error: countError } = await db.from("matches").select("id", { count: "exact", head: true }).eq("season_id", season.id);
  if (countError) throw countError;
  return count || 0;
}

async function publishIfEnabled(db, competition, season, config, league, existingReport = null) {
  if (!config?.enabled || config.auto_publish === false || (competition.public_visible === false && config.watch !== true)) return null;
  const report = existingReport || await auditSeasonReadiness(db, season.id);
  // Les feuilles et les statistiques des matchs futurs ne peuvent pas encore
  // exister : la publication du calendrier dépend de ces contrôles de base.
  const required = new Set(["whitelist", "migrations", "matches", "clubs"]);
  const failedChecks = report.checks.filter((check) => required.has(check.key) && !check.ok);
  if (failedChecks.length || [...required].some((key) => !report.checks.some((check) => check.key === key))) {
    const failed = failedChecks.map((check) => `${check.label} (${check.detail})`).join(", ") || "contrôle du calendrier indisponible";
    return result("incomplete", `${competition.name} : publication automatique en attente des contrôles (${failed}).`, { label: season.label, hidden: competition.public_visible === false });
  }
  const announced = (league?.seasons || []).find((item) => String(item.year) === season.label.slice(0, 4));
  const announcedEnd = Date.parse(`${String(announced?.end || "").slice(0, 10)}T23:59:59Z`);
  if (!Number.isFinite(announcedEnd) || announcedEnd < Date.now()) return result("activation-waiting", `${competition.name} : saison ${season.label} préparée ; dates fournisseur insuffisantes pour une publication automatique.`, { label: season.label, hidden: competition.public_visible === false });
  const { data: active, error: activeError } = await db.from("seasons").select("id,label").eq("competition_id", competition.id).eq("public_active", true).maybeSingle();
  if (activeError) throw activeError;
  if (active && active.id !== season.id && active.label < season.label) {
    const previous = (league?.seasons || []).find((item) => String(item.year) === active.label.slice(0, 4));
    const end = Date.parse(`${String(previous?.end || "").slice(0, 10)}T23:59:59Z`);
    if (!Number.isFinite(end) || end >= Date.now()) return result("activation-waiting", `${competition.name} : saison ${season.label} préparée ; bascule en attente de la fin confirmée de ${active.label}.`, { label: season.label, hidden: competition.public_visible === false });
  }
  const { data, error } = await db.rpc("auto_publish_competition_season", { target_season: season.id });
  if (error) throw error;
  if (data !== "published") throw new Error("Publication automatique non confirmée.");
  return result("published", `${competition.name} : calendrier ${season.label} publié automatiquement après contrôle${report.ok ? "" : " ; effectifs et détails restent à compléter"}.`, { label: season.label, hidden: false, detailsPending: !report.ok });
}

const campaignRolloverJob = {
  key: "football.campaign-rollover",
  async run({ db, competitionId, ...ctx }) {
    requireCompetitionId("football.campaign-rollover", competitionId);
    const { data: competition, error } = await db.from("competitions").select("*").eq("id", competitionId).maybeSingle();
    if (error) throw error;
    const { data: settings, error: settingsError } = await db.from("site_settings").select("data").eq("id", 1).maybeSingle();
    if (settingsError) throw settingsError;
    const rawPlan = settings?.data?.football_import_plan || {};
    const ineligible = rolloverEligibility(competition, rawPlan);
    if (ineligible) return result("ineligible", `${competition?.name || "Compétition"} : ${ineligible} — aucun appel API.`);
    const hidden = competition.public_visible === false;

    const provider = getProvider("apifootball");
    const league = await provider.fetchLeagueSeasons(competition, ctx);
    const announced = detectNewCampaign({ competition, league }).label || null;
    const importedMatches = announced ? await campaignMatchCount(db, competition.id, announced) : null;
    const detection = detectNewCampaign({ competition, league, importedMatches });
    if (!detection.label) return result("no-campaign", `${competition.name} : ${detection.skip}.`);
    if (detection.upToDate) {
      const { data: existing, error: existingError } = await db.from("seasons").select("id,label,import_status,public_active").eq("competition_id", competition.id).eq("label", detection.label).maybeSingle();
      if (existingError) throw existingError;
      if (existing && (existing.public_active || existing.import_status === "ready")) {
        if (!existing.public_active || hidden) {
          const publication = await publishIfEnabled(db, competition, existing, rawPlan.competitions?.[competition.id], league);
          if (publication) return publication;
        }
        return result("up-to-date", `${competition.name} : ${detection.skip}.`, { label: detection.label });
      }
      // Import achevé mais contrôle interrompu ou incomplet : reprendre.
    }
    // Campagne terminée encore annoncée « en cours » : rien à importer.
    if (detection.ended) return result("no-campaign", `${competition.name} : ${detection.skip}.`, { label: detection.label });

    const next = planWithCampaign(rawPlan, detection.label, competition.id);
    if (next.skip) return result("not-prepared", `${competition.name} : campagne ${detection.label} détectée, non préparée (${next.skip}).`, { label: detection.label });
    if (next.changed) {
      // Plan relu à chaque tentative et écriture conditionnée par la révision
      // (lib/siteSettings.js) : rien d'autre dans site_settings n'est écrasé.
      let skipped = null;
      await updateSiteSettings(db, (latest) => {
        const merged = planWithCampaign(latest.football_import_plan || {}, detection.label, competition.id);
        skipped = merged.skip || null;
        return merged.skip ? null : { football_import_plan: merged.plan };
      });
      if (skipped) return result("not-prepared", `${competition.name} : campagne ${detection.label} détectée, non préparée (${skipped}).`, { label: detection.label });
    }

    const imported = await syncCompetition(db, competition, { ...ctx, season: detection.label, mode: "full" });

    // Saison annoncée sans calendrier : rien à contrôler, nouvel essai plus tard.
    const matches = await campaignMatchCount(db, competition.id, detection.label);
    if (!matches) return result("waiting", `${competition.name} : campagne ${detection.label} annoncée par l'API mais aucun match publié — nouvel essai dans ${WAITING_RETRY_HOURS} h.`, { label: detection.label, hidden });

    const { data: season, error: seasonError } = await db.from("seasons").select("id,label,import_status,public_active").eq("competition_id", competition.id).eq("label", detection.label).maybeSingle();
    if (seasonError) throw seasonError;
    if (!season) return result("incomplete", `${competition.name} : campagne ${detection.label} importée (${imported}) mais saison introuvable.`, { label: detection.label, hidden });
    const report = await auditSeasonReadiness(db, season.id);
    if (!report.ok) {
      const publication = await publishIfEnabled(db, competition, season, rawPlan.competitions?.[competition.id], league, report);
      if (publication) return publication;
      const failed = report.checks.filter((check) => check.blocking && !check.ok).map((check) => `${check.label} (${check.detail})`).join(", ");
      return result("incomplete", `${competition.name} : campagne ${detection.label} importée, contrôles incomplets (${failed}) — non publiée. ${imported}`, { label: detection.label, hidden });
    }
    if (!season.public_active && ["draft", "importing", "error"].includes(season.import_status)) {
      const { error: readyError } = await db.from("seasons").update({ import_status: "ready" }).eq("id", season.id).eq("public_active", false);
      if (readyError) throw readyError;
    }
    const publication = await publishIfEnabled(db, competition, season, rawPlan.competitions?.[competition.id], league, report);
    if (publication) return publication;
    const nextStep = hidden
      ? "compétition encore MASQUÉE : à publier (la rendre visible, puis activer la saison depuis la page Saisons)"
      : "à activer depuis la page Saisons";
    return result("ready", `${competition.name} : campagne ${detection.label} importée et PRÊTE — ${nextStep}. ${imported}`, { label: detection.label, hidden });
  },
};

export default campaignRolloverJob;
