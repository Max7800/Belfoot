const EUROPEAN_CUP_ORDER = ["2", "3", "848"]; // Ligue des champions, Ligue Europa, Ligue Conférence

export function competitionPortalScope(competition) {
  if (["national", "europe", "international"].includes(competition?.competition_scope)) return competition.competition_scope;
  if (competition?.ext?.imported_for === "national-teams") return "international";
  return "national";
}

export function compareCompetitionPositions(a, b) {
  return (a.position ?? 999) - (b.position ?? 999) || (a.name || "").localeCompare(b.name || "");
}

export function orderPortalCompetitions(competitions, portal, configuredIds) {
  const defaultOrder = [...competitions].sort(compareCompetitionPositions);
  const featuredIds = Array.isArray(configuredIds) ? configuredIds.filter(Boolean) : [];
  const byId = new Map(defaultOrder.map((competition) => [competition.id, competition]));
  const ordered = [];

  for (const id of featuredIds) {
    if (byId.has(id)) {
      ordered.push(byId.get(id));
      byId.delete(id);
    }
  }

  if (portal === "europe") {
    for (const externalId of EUROPEAN_CUP_ORDER) {
      const cup = defaultOrder.find((competition) => competition.provider === "apifootball"
        && String(competition.external_id) === externalId && byId.has(competition.id));
      if (cup) {
        ordered.push(cup);
        byId.delete(cup.id);
      }
    }
  }

  return [...ordered, ...byId.values()];
}
