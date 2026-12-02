export const DIVISION_HISTORY_TARGETS = {
  "144": { years: 10, label: "Pro League" },
  "145": { years: 5, label: "Challenger Pro League" },
  "2": { years: 5, label: "Ligue des champions" },
};

export function divisionHistoryTarget(competition) {
  return competition?.provider === "apifootball" ? DIVISION_HISTORY_TARGETS[String(competition.external_id)] || null : null;
}
