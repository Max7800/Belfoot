export const DIVISION_HISTORY_TARGETS = {
  "144": { years: 10, label: "Pro League" },
  "145": { years: 5, label: "Challenger Pro League" },
  "2": { years: 5, label: "Ligue des champions" },
};

export function divisionHistoryTarget(competition) {
  return competition?.provider === "apifootball" ? DIVISION_HISTORY_TARGETS[String(competition.external_id)] || null : null;
}


export const EXTRA_HISTORY_TARGETS = [
  { externalId: "2", label: "Ligue des champions", enabledKey: "football_champions_history_enabled", stateKey: "football_champions_history_last" },
  { externalId: "145", label: "Challenger Pro League", enabledKey: "football_challenger_history_enabled", stateKey: "football_challenger_history_last" },
];

export const JPL_HISTORY_TARGET = { externalId: "144", label: "Pro League", enabledKey: "football_jpl_history_enabled", stateKey: "football_jpl_history_last", explicitEnable: true };
