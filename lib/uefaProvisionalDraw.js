// Les places conditionnelles restent séparées des équipes et matchs confirmés.
export const UEFA_EURO_2028_DRAW_URL = "https://www.uefa.com/euro2028/news/02ac-223e575c25a1-f2bcf1856137-1000--uefa-euro-2028-qualifying-draw-made/";
export const UEFA_EURO_2028_PROVISIONAL_KEY = "football_uefa_euro_2028_provisional";
const TEXT = /^[\p{L}\p{M} .'-]+$/u;
export function parseEuro2028Groups(text) {
  const lines = [...String(text || "").matchAll(/^Group ([A-L]):\s*([^\n\r]+)/gm)];
  if (lines.length !== 12 || new Set(lines.map((m) => m[1])).size !== 12) throw new Error("Les 12 groupes distincts sont requis");
  const groups = [], confirmed = new Set(), pairs = new Map(), conditionalTeams = new Set();
  for (const [, letter, raw] of lines) {
    const slots = raw.split(",").map((part) => part.trim().replace(/\*+$/, "").trim());
    if (![4, 5].includes(slots.length) || slots.some((part) => !part)) throw new Error(`Groupe ${letter} incomplet`);
    const teams = slots.map((slot) => {
      const match = /^(Winner|Defeated team) ([^/]+)\/([^/]+)$/.exec(slot);
      if (match) {
        const candidates = [match[2].trim(), match[3].trim()];
        if (candidates.some((name) => !TEXT.test(name)) || candidates[0] === candidates[1]) throw new Error("Place conditionnelle invalide");
        const key = [...candidates].sort().join("/"), outcome = match[1] === "Winner" ? "winner" : "loser";
        const seen = pairs.get(key) || new Set();
        if (seen.has(outcome)) throw new Error("Place conditionnelle dupliquée");
        seen.add(outcome); pairs.set(key, seen); candidates.forEach((name) => conditionalTeams.add(name));
        return { kind: "conditional", outcome, candidates };
      }
      if (!TEXT.test(slot) || confirmed.has(slot)) throw new Error("Équipe invalide ou dupliquée");
      confirmed.add(slot); return { kind: "confirmed", name: slot };
    });
    groups.push({ label: `Groupe ${letter}`, teams });
  }
  if (groups.filter((g) => g.teams.length === 4).length !== 6 || groups.filter((g) => g.teams.length === 5).length !== 6 || confirmed.size !== 46 || pairs.size !== 4 || conditionalTeams.size !== 8 || [...pairs.values()].some((outcomes) => outcomes.size !== 2) || [...conditionalTeams].some((team) => confirmed.has(team))) throw new Error("Tirage incomplet ou incohérent");
  return groups.sort((a, b) => a.label.localeCompare(b.label));
}
export function groupsForCountry(groups, country) {
  return groups.filter((group) => group.teams.some((team) => team.kind === "confirmed" ? team.name === country : team.candidates.includes(country)));
}
export function validateProvisionalGroups(groups) {
  try {
    if (!Array.isArray(groups)) return false;
    const text = groups.map((group) => {
      if (!/^Groupe [A-L]$/.test(group?.label || "") || !Array.isArray(group.teams)) throw new Error();
      const slots = group.teams.map((team) => {
        if (team?.kind === "confirmed") return team.name;
        if (team?.kind !== "conditional" || !["winner", "loser"].includes(team.outcome) || !Array.isArray(team.candidates) || team.candidates.length !== 2) throw new Error();
        return `${team.outcome === "winner" ? "Winner" : "Defeated team"} ${team.candidates.join("/")}`;
      });
      return `${group.label.replace("Groupe", "Group")}: ${slots.join(", ")}`;
    }).join("\n");
    return groupsForCountry(parseEuro2028Groups(text), "Belgium").length === 2;
  } catch { return false; }
}
