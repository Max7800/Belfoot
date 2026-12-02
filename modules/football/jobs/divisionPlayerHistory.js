import "@/modules/football/apifootball";
import { requireCompetitionId } from "@/lib/jobScope";
import { syncDivisionPlayerHistory } from "../divisionPlayerHistory";
import { divisionHistoryTarget } from "@/lib/divisionHistoryTargets";

const divisionPlayerHistoryJob = {
  key: "football.division-history",
  async run({ db, competitionId, ...ctx }) {
    requireCompetitionId("football.division-history", competitionId);
    const { data: competition, error } = await db.from("competitions").select("*").eq("id", competitionId).maybeSingle();
    if (error) throw error;
    const target = divisionHistoryTarget(competition);
    if (!target) throw new Error("Ce traitement est réservé aux compétitions configurées pour les historiques.");
    return syncDivisionPlayerHistory(db, competition, { ...ctx, historyYears: target.years, providerAttempts: 1 });
  },
};

export default divisionPlayerHistoryJob;
