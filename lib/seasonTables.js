// Tableaux de saison contrôlés : effectif complet d'un championnat terminé, préparé hors du
// fournisseur. Ce fichier ne lit ni n'écrit la base ; il contrôle le tableau, le rapproche de
// nos lignes et décide quoi corriger.
//
// Contrôle central : dans un effectif complet, la somme des titularisations d'un club vaut
// exactement 11 × son nombre de matchs, et celle des minutes un peu moins de 990 × ce nombre.
// Un joueur oublié ou un chiffre faux casse l'égalité : le club entier est alors laissé de côté.
export const TABLE_COLUMNS = ["nom", "naissance", "club", "matchs", "titularisations", "minutes", "buts", "passes", "jaunes", "rouges"];
const FIGURES = { matchs: "appearances", titularisations: "lineups", minutes: "minutes", buts: "goals", passes: "assists", jaunes: "yellow", rouges: "red" };
const MIN_MINUTES_SHARE = 0.96;
const MIN_ASSISTS_GAP = 2;

const SPECIAL = { ø: "o", đ: "d", ı: "i", ł: "l", æ: "ae", œ: "oe", ß: "ss", þ: "th" };
export function nameTokens(value) {
  return String(value || "").toLowerCase().replace(/[øđıłæœßþ]/g, (char) => SPECIAL[char])
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z]+/).filter(Boolean);
}
const sharesName = (a, b) => { const other = new Set(nameTokens(b)); return nameTokens(a).some((token) => token.length > 2 && other.has(token)); };
// « S. Mignolet » et « Simon Mignolet » : même nom de famille, même initiale ailleurs.
function sameFullName(ours, theirs) {
  const mine = nameTokens(ours);
  const last = mine.at(-1);
  const rest = nameTokens(theirs).filter((token) => token !== last);
  return last?.length > 2 && nameTokens(theirs).includes(last) && mine.length > 1 && rest.some((token) => token[0] === mine[0][0]);
}

function splitLine(line) {
  const cells = [];
  let cell = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (char === ";" && !quoted) { cells.push(cell); cell = ""; }
    else cell += char;
  }
  return [...cells, cell].map((value) => value.trim());
}

// Saison la plus citée dans les liens et remarques (« /2024-2025/ », « 2024-25 »), ou null.
// Une date de naissance (« 2000-01-10 ») n'est pas une saison.
export function detectSeasonYear(files) {
  const counts = new Map();
  for (const text of files) for (const [, start, end] of String(text).matchAll(/(?<!\d)((?:19|20)\d{2})[-/](?:20)?(\d{2})(?!\d|-\d{2}(?!\d))/g)) {
    if ((Number(start) + 1) % 100 === Number(end)) counts.set(Number(start), (counts.get(Number(start)) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function parseSeasonTables(files) {
  const rows = [], errors = [];
  for (const [fileIndex, text] of files.entries()) {
    const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
    const header = splitLine(lines[0] || "").map((name) => name.toLowerCase());
    const missing = TABLE_COLUMNS.filter((name) => !header.includes(name));
    if (missing.length) { errors.push(`Fichier ${fileIndex + 1} : colonnes absentes (${missing.join(", ")}).`); continue; }
    for (const [index, line] of lines.slice(1).entries()) {
      if (!line.trim()) continue;
      const cells = splitLine(line);
      const raw = Object.fromEntries(header.map((name, position) => [name, cells[position] ?? ""]));
      const where = `Fichier ${fileIndex + 1}, ligne ${index + 2} (${raw.nom || "sans nom"})`;
      const figures = {};
      let valid = Boolean(raw.nom && raw.club);
      for (const [source, target] of Object.entries(FIGURES)) {
        if (!/^\d{1,4}$/.test(raw[source])) valid = false;
        figures[target] = Number(raw[source]);
      }
      if (!valid) { errors.push(`${where} : nom, club ou chiffre manquant.`); continue; }
      const birth = /^\d{4}-\d{2}-\d{2}$/.test(raw.naissance) ? raw.naissance : null;
      if (figures.lineups > figures.appearances || figures.minutes > figures.appearances * 90 || (figures.appearances > 0 && !figures.minutes)) {
        errors.push(`${where} : chiffres impossibles entre eux.`); continue;
      }
      const split = /classique (\d+) \+ play-offs (\d+)(?: \+ barrage[^\d]*(\d+))?/i.exec(raw.remarque || "");
      if (split && split.slice(1).reduce((sum, value) => sum + Number(value || 0), 0) !== figures.appearances) {
        errors.push(`${where} : la répartition des matchs ne donne pas le total.`); continue;
      }
      rows.push({ key: rows.length, name: raw.nom, birth, club: raw.club, figures, sources: [raw.source1_url, raw.source2_url].filter((url) => /^https:\/\//.test(url || "")) });
    }
  }
  const seen = new Set();
  for (const row of rows) {
    const key = `${row.club}|${row.birth}|${nameTokens(row.name).join(" ")}`;
    if (seen.has(key)) errors.push(`${row.name} (${row.club}) : présent deux fois.`);
    seen.add(key);
  }
  return { rows, errors };
}

const sum = (rows, key) => rows.reduce((total, row) => total + row.figures[key], 0);

// `known` : matchs et buts du club dans nos scores ({ matches, goals }). Nos scores comptent
// aussi les buts contre son camp et, parfois, un barrage contre un club de D2.
export function checkClub(club, rows, known) {
  const starts = sum(rows, "lineups"), minutes = sum(rows, "minutes"), goals = sum(rows, "goals");
  const matches = starts / 11;
  const problems = [];
  if (!Number.isInteger(matches)) problems.push(`${starts} titularisations : pas un multiple de 11, effectif incomplet ou chiffre faux`);
  else if (minutes > matches * 990 || minutes < matches * 990 * MIN_MINUTES_SHARE) problems.push(`${minutes} minutes pour ${matches} matchs`);
  if (known?.matches && Number.isInteger(matches)) {
    if (Math.abs(known.matches - matches) > 2) problems.push(`${matches} matchs dans le tableau, ${known.matches} chez nous`);
    if (known.matches >= matches && goals > known.goals) problems.push(`${goals} buts dans le tableau, ${known.goals} dans nos scores`);
  }
  return { club, players: rows.length, matches: Math.round(matches * 10) / 10, minutes, goals, knownMatches: known?.matches || 0, knownGoals: known?.goals || 0, ok: problems.length === 0, problems };
}

// Rapproche le tableau et nos lignes d'un même club, du lien le plus sûr au moins sûr. Un lien
// n'est retenu que s'il est unique des deux côtés.
export function matchClubRows(table, ours) {
  const links = new Map();
  let left = table, free = ours;
  for (const [kind, test] of [
    ["sûr", (a, b) => a.birth && a.birth === b.birth && sharesName(b.name, a.name)],
    ["nom", (a, b) => sameFullName(b.name, a.name)],
    ["naissance", (a, b) => a.birth && a.birth === b.birth],
  ]) {
    const pairs = left.flatMap((a) => free.filter((b) => test(a, b)).map((b) => [a, b]));
    const count = (side, item) => pairs.filter((pair) => pair[side] === item).length;
    for (const [a, b] of pairs) if (count(0, a) === 1 && count(1, b) === 1) links.set(a.key, { row: b, kind });
    left = left.filter((a) => !links.has(a.key));
    const used = new Set([...links.values()].map(({ row }) => row));
    free = free.filter((b) => !used.has(b));
  }
  return { links, left, free };
}

const isComplete = (row) => row.ext?.substitutes?.bench !== null && row.ext?.substitutes?.bench !== undefined;
const FIGURE_KEYS = Object.values(FIGURES);
const figuresOf = (row) => Object.fromEntries([...FIGURE_KEYS, "rating"].map((key) => [key, row[key] ?? null]));
const near = (a, b) => Math.abs(a - b) <= Math.max(15, b * 0.02);

// stats : lignes { id, player_id, club_id, …, name, birth, club } ; players : fiches pouvant
// correspondre à un joueur du tableau sans ligne chez nous.
export function planSeasonTables({ rows, stats, players = [], known = {}, competitionId, season, seasonId, batch, at, newId }) {
  const plan = { clubs: [], writes: [], rewritten: [], assistsAdded: [], confirmed: 0, differences: [], emptied: [], created: [], unknown: [], toReview: [], alreadyLocked: [] };
  const clubIds = new Map(stats.map((row) => [row.club, row.club_id]));
  const write = (base, figures, ext, before) => plan.writes.push({
    id: base.id, player_id: base.player_id, club_id: base.club_id, competition_id: competitionId, season: base.season, season_id: base.season_id ?? null,
    source: base.source ?? null, external_id: base.external_id ?? null, ...figures, locked: true,
    ext: { ...ext, manual_check: { at, batch, ...(before ? { before } : { created: true }), ...(base.sources?.length ? { sources: base.sources } : {}) } },
  });
  const line = (name, club, before, after) => ({ name, club, before: before && [before.appearances, before.lineups, before.minutes, before.goals, before.assists], after: after && [after.appearances, after.lineups, after.minutes, after.goals, after.assists] });
  const save = (row) => ({ ...figuresOf(row), substitutes: row.ext?.substitutes ?? null });

  for (const club of [...new Set(rows.map((row) => row.club))]) {
    const table = rows.filter((row) => row.club === club);
    const check = checkClub(club, table, known[club]);
    if (!clubIds.has(club)) { check.ok = false; check.problems.push("nom de club inconnu chez nous pour cette saison"); }
    plan.clubs.push(check);
    if (!check.ok) continue;
    const ours = stats.filter((row) => row.club === club);
    const { links, left, free } = matchClubRows(table, ours);
    for (const entry of table) {
      const link = links.get(entry.key);
      if (!link) continue;
      const row = { ...link.row, sources: entry.sources };
      const next = entry.figures;
      const same = row.appearances === next.appearances && row.lineups === next.lineups && near(Number(row.minutes), next.minutes);
      const label = line(entry.name, club, row, next);
      if (link.kind !== "sûr") label.link = link.kind === "nom" ? `date de naissance différente (${row.birth || "absente"} chez nous)` : `nom différent (${row.name} chez nous)`;
      if (row.locked) { if (!same || row.goals !== next.goals) plan.alreadyLocked.push(label); else plan.confirmed++; continue; }
      if (same && isComplete(row)) {
        if (!row.assists && next.assists >= MIN_ASSISTS_GAP) {
          write(row, { ...figuresOf(row), assists: next.assists }, row.ext, { assists: row.assists ?? null, only: "assists" });
          plan.assistsAdded.push(label);
        } else if (row.goals !== next.goals || (row.assists ?? 0) !== next.assists) plan.differences.push(label);
        else plan.confirmed++;
        continue;
      }
      write(row, { ...next, rating: same ? row.rating ?? null : null }, {}, save(row));
      plan.rewritten.push(label);
    }
    const orphans = [];
    for (const entry of left) {
      const named = players.filter((player) => entry.birth && player.birth_date === entry.birth && sharesName(player.name, entry.name));
      const tracked = named.filter((player) => player.tracked);
      const player = named.length === 1 ? named[0] : tracked.length === 1 ? tracked[0] : null;
      // Une ligne du même joueur existe déjà dans ce club sous une autre forme : à voir à la main.
      if (!player || ours.some((row) => row.player_id === player.id)) { orphans.push(entry); continue; }
      write({ id: newId(), player_id: player.id, club_id: clubIds.get(club), season, season_id: seasonId, source: "manual", sources: entry.sources }, { ...entry.figures, rating: null }, {}, null);
      plan.created.push(line(entry.name, club, null, entry.figures));
    }
    for (const entry of orphans) plan.unknown.push(line(entry.name, club, null, entry.figures));
    for (const row of free) {
      if (!(row.appearances > 0) || row.locked) continue;
      const label = line(row.name, club, row, null);
      // Une ligne complète, ou qui ressemble à un joueur du tableau non rapproché : jamais vidée.
      if (isComplete(row) || table.some((entry) => sharesName(row.name, entry.name)) || orphans.some((entry) => near(Number(row.minutes), entry.figures.minutes))) { plan.toReview.push(label); continue; }
      write(row, { ...Object.fromEntries(FIGURE_KEYS.map((key) => [key, 0])), rating: null }, {}, save(row));
      plan.emptied.push(label);
    }
  }
  return plan;
}

// Retour à l'état d'avant un import : les lignes créées sont à supprimer, les autres reprennent
// leurs anciens chiffres et redeviennent ouvertes aux synchronisations.
export function planUndo(stats, batch) {
  const mine = stats.filter((row) => row.ext?.manual_check?.batch === batch);
  const deletions = mine.filter((row) => row.ext.manual_check.created).map(({ id }) => id);
  const writes = mine.filter((row) => !row.ext.manual_check.created).map((row) => {
    const { manual_check: { before }, ...ext } = row.ext;
    const { substitutes, only, ...figures } = before;
    return { id: row.id, player_id: row.player_id, club_id: row.club_id, competition_id: row.competition_id, season: row.season, season_id: row.season_id ?? null,
      source: row.source ?? null, external_id: row.external_id ?? null, ...figuresOf(row), ...figures, locked: false, ext: only ? ext : substitutes ? { substitutes } : {} };
  });
  return { deletions, writes };
}
