const CUP_PHASE = /(^|\b)(knockout(?: round)? play-?offs?|barrages?|round of \d+|\d+(st|nd|rd|th) round|quarter[ -]?finals?|semi[ -]?finals?|finals?|huiti[eè]mes?|quarts?|demi-finales?|finale)\b/i;
const LEAGUE_PHASE = /(regular season|championship round|relegation round|play-?off group)/i;
// Phase nommée exactement « Play-offs » (barrages des qualifications U21, play-offs
// à élimination) : élimination directe. Les phases « Europe Play-offs » ou
// « Conference League Play-offs » (mini-championnats) ne sont PAS concernées.
const PLAYOFFS_ONLY = /^\s*play-?offs?\s*$/i;
// Libellés français également employés par des programmes officiels :
// ne pas confondre « 16es de finale » avec « 16e tour de qualification ».
const FRENCH_FINAL_ROUND = /\b(?:\d+\s*(?:e|es|ème|èmes|eme|emes)|seizi[eè]mes?|trente-deuxi[eè]mes?)\s+de\s+finale\b/i;

// En Challenger, les barrages de promotion peuvent être des groupes ou des
// tours à élimination selon la saison. Ne basculer qu'en présence de tours
// explicites : « Promotion Play-offs - 1 » peut être une journée de groupe.
function hasChallengerKnockout(matches) {
  return matches.some((match) => {
    const phase = String(match.phase || match.round_raw || "");
    return /\bpromotion\s+play[- ]?offs?\b/i.test(phase)
      && /\b(?:quarter[ -]?finals?|semi[ -]?finals?|finals?|quarts?|demi-finales?|finale)\b/i.test(phase);
  });
}

export function formatCompetitionName(value) {
  const name = String(value || "").trim();
  if (/^(uefa\s+)?champion['’]?s\s+league$/i.test(name)) return `${/^uefa\s+/i.test(name) ? "UEFA " : ""}Champions League`;
  return name;
}

export function isEuropeanClubCompetition(competition) {
  const name = formatCompetitionName(competition?.header_title || competition?.name);
  if (competition?.competition_scope === "international") return false;
  if (competition?.competition_scope === "europe") return true;
  // Noms français depuis le 30/10/2026 (« Ligue des champions », « Ligue Conférence »).
  return /(?:champions|europa|conference) league|ligue des champions|ligue europa|ligue conf[ée]rence/i.test(name);
}

const declaredType = (competition) => String(competition?.competition_type || "").toLowerCase();
const sourceType = (competition) => String(
  competition?.ext?.providerType || competition?.ext?.provider_type || competition?.ext?.type || ""
).toLowerCase();
const isChallenger = (competition) =>
  competition?.provider === "apifootball" && String(competition?.external_id) === "145";

export function competitionTypeNeedsPhases(competition) {
  const declared = declaredType(competition);
  if (declared === "hybrid") return false;
  return declared === "cup" || isChallenger(competition) || sourceType(competition) !== "league";
}

// competition_type reste le choix éditorial de référence. Les indices provider/rounds
// servent de filet de sécurité pour les anciennes lignes créées avant l'ajout du champ.
export function getCompetitionType(competition, matches = []) {
  const declared = declaredType(competition);
  const providerType = sourceType(competition);

  if (declared === "hybrid") return "hybrid";
  if (declared === "cup" || providerType === "cup") {
    // Une coupe peut commencer par des groupes : le tableau à élimination ne
    // doit pas remplacer leurs classements. Ne changer de format que lorsque
    // les données de cette saison identifient explicitement cette phase.
    const hasGroups = matches.some((match) => /\b(?:group(?:e|s)?|group stage|phase de groupes)\b/i.test(String(match.phase || match.round_raw || "")));
    return hasGroups ? "hybrid" : "cup";
  }
  // La Challenger est un championnat, mais ses barrages à élimination doivent
  // être présentés comme tels lorsqu'ils apparaissent dans le calendrier.
  if (isChallenger(competition) && hasChallengerKnockout(matches)) return "hybrid";
  if (providerType === "league") return "league";

  const phases = [...new Set(matches.map((m) => m.phase || m.round_raw).filter(Boolean))];
  const cupSignals = phases.filter((p) => CUP_PHASE.test(p) || FRENCH_FINAL_ROUND.test(p)).length;
  const leagueSignals = phases.filter((p) => LEAGUE_PHASE.test(p)).length;
  if (cupSignals >= 2 && cupSignals > leagueSignals) return "cup";

  return declared === "cup" ? "cup" : "league";
}

export function isKnockoutPhase(phase) {
  const value = String(phase || "");
  return CUP_PHASE.test(value) || PLAYOFFS_ONLY.test(value) || FRENCH_FINAL_ROUND.test(value);
}

// Ne pas choisir une finale future à la place du tour réellement entamé.
export function currentInternationalKnockoutPhase(matches = [], now = Date.now()) {
  const started = matches.filter((match) => isKnockoutPhase(match.phase)
    && (match.status === "finished" || match.status === "live")
    && match.kickoff && Number.isFinite(Date.parse(match.kickoff)) && Date.parse(match.kickoff) <= now);
  started.sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff));
  return started[0]?.phase || null;
}

export function competitionPhases(matches = [], type = "league") {
  const grouped = new Map();
  for (const match of matches) {
    const phase = match.phase || "—";
    const item = grouped.get(phase) || { phase, count: 0, first: null, last: null };
    const kickoff = match.kickoff ? new Date(match.kickoff).getTime() : null;
    item.count++;
    if (kickoff != null && !Number.isNaN(kickoff)) {
      item.first = item.first == null ? kickoff : Math.min(item.first, kickoff);
      item.last = item.last == null ? kickoff : Math.max(item.last, kickoff);
    }
    grouped.set(phase, item);
  }

  const rows = [...grouped.values()];
  if (type === "cup") {
    return rows.sort((a, b) => (a.first ?? Infinity) - (b.first ?? Infinity)).map((x) => x.phase);
  }
  if (type === "hybrid") {
    const league = rows.filter((row) => !isKnockoutPhase(row.phase)).sort((a, b) => b.count - a.count || (a.first ?? Infinity) - (b.first ?? Infinity));
    const knockout = rows.filter((row) => isKnockoutPhase(row.phase)).sort((a, b) => (a.first ?? Infinity) - (b.first ?? Infinity));
    return [...league, ...knockout].map((row) => row.phase);
  }
  return rows.sort((a, b) => b.count - a.count).map((x) => x.phase);
}
