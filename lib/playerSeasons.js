// Fiche joueur : statistiques regroupées par saison (« Toutes les compétitions et
// saisons » était une seule table mêlant Pro League 2026-2027, Ligue Europa,
// Nations League 2026…, jugée brouillonne le 28/10/2026). Une saison = l'année de
// début : la Nations League « 2026 » rejoint 2026-2027.
const startYear = (value) => Number((String(value ?? "").match(/\d{4}/) || [0])[0]);

// Matchs amicaux (« Friendlies Clubs », préparation) : affichés, hors du total de la saison.
export const isFriendlyCompetition = (competition) => /friendl|amical|amicaux/i.test(competition?.name || "");
export const isCountableSeasonStat = (row, competitionsById = {}) => !row.duplicateOf && !row.copiedFrom && !isFriendlyCompetition(competitionsById[row.competition_id]);

// Passes décisives jamais fournies par la source (relevé du 01/01/2027 : 0 pour 50 à 110 buts,
// champ vide sur toutes les lignes). Un 0 y veut dire « inconnu ». Année de début de saison.
const NO_ASSISTS = { "pro league": [2016, 2017, 2018, 2019, 2023], "challenger pro league": [2018, 2019, 2020, 2021, 2022], "croky cup": [2021, 2022, 2023, 2024] };
export const hasUnknownAssists = (row, competition) => !row.locked && !Number(row.assists) && Number(row.appearances) > 0
  && Boolean(NO_ASSISTS[String(competition?.name || "").trim().toLowerCase()]?.includes(startYear(row.season)));

export function groupStatsBySeason(stats = [], competitionsById = {}) {
  const seasons = new Map();
  for (const row of stats) {
    const year = startYear(row.season);
    if (!year) continue;
    const season = seasons.get(year) || { year, label: `${year}-${year + 1}`, rows: [], totals: { appearances: 0, lineups: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, rating: null }, _weight: 0, _total: 0, _hidden: 0 };
    season.rows.push(row);
    if (row.copiedFrom) season.unverified = true;
    // Doublon probable de la source : affiché, mais hors du total de la saison.
    if (!isCountableSeasonStat(row, competitionsById)) { seasons.set(year, season); continue; }
    // Nombre de matchs faux : les minutes, buts et passes comptent, pas les matchs.
    const falseMatches = Boolean(row.falseMatches);
    // Le championnat porte l'essentiel des passes : sans lui, le total de la saison est inconnu.
    if (hasUnknownAssists(row, competitionsById[row.competition_id]) && isLeagueCompetition(competitionsById[row.competition_id])) season.totals.assistsUnknown = true;
    if (falseMatches) { season.unverified = true; season._hidden += Number(row.appearances) || 0; }
    const appearances = falseMatches ? Math.max(1, Math.round((Number(row.minutes) || 0) / 90)) : Number(row.appearances) || 0;
    for (const key of ["appearances", "lineups", "minutes", "goals", "assists", "yellow", "red"]) if (!falseMatches || !["appearances", "lineups"].includes(key)) season.totals[key] += Number(row[key]) || 0;
    const rating = Number(row.rating);
    if (rating > 0 && appearances > 0) { season._total += rating * appearances; season._weight += appearances; }
    season.totals.rating = season._weight ? season._total / season._weight : null;
    seasons.set(year, season);
  }
  // Saison vide (ni match ni minute, ex. effectif sans temps de jeu) : n'apporte rien, écartée.
  return [...seasons.values()]
    // Une saison dont tous les chiffres sont à vérifier reste visible, avec la mention.
    .filter((season) => season.totals.appearances > 0 || season.totals.minutes > 0 || season.unverified)
    .sort((a, b) => b.year - a.year)
    // L'essentiel de la saison a un nombre de matchs faux : un total partiel tromperait.
    .map((season) => (season._hidden > season.totals.appearances ? { ...season, totals: { ...season.totals, matchesUnknown: true } } : season))
    .map((season) => ({ year: season.year, label: season.label, ...(season.unverified ? { unverified: true } : {}), totals: season.totals, rows: [...season.rows].sort((a, b) => (Number(b.appearances) || 0) - (Number(a.appearances) || 0)) }));
}

// Couleur d'un pourcentage selon la mesure (anneaux du widget) : vert = bon,
// ambre = moyen, rose = faible. Les anneaux étaient tous rouge Belfoot : 85 %
// de passes réussies avait l'air aussi alarmant que 30 %.
export const SHARE_THRESHOLDS = { passes: [85, 75], duels: [55, 45], dribbles: [60, 45], shots: [50, 35] };
export const SHARE_TONES = { good: "#34d399", fair: "#fbbf24", low: "#fb7185", none: "rgba(255,255,255,0.2)" };

export function shareTone(metric, value) {
  if (value == null || !Number.isFinite(Number(value))) return SHARE_TONES.none;
  const [good, fair] = SHARE_THRESHOLDS[metric] || [70, 50];
  return Number(value) >= good ? SHARE_TONES.good : Number(value) >= fair ? SHARE_TONES.fair : SHARE_TONES.low;
}

// Lignes en double venues de la source (API-Football), relevées le 29/10/2026 sur
// les 5 793 lignes des Belges suivis :
//  1. copie d'un championnat sur une coupe ou des matchs amicaux : chiffres
//     identiques au match près (A. Engels : Premiership, FA Cup et League Cup à
//     35 matchs, 2 135 min, 9 buts, 6 passes) — 178 lignes chez 97 joueurs. Deux
//     championnats identiques restent (M. Svilar, 38 matchs complets deux saisons) ;
//  2. même championnat, même saison, deux clubs au nombre de matchs voisin
//     (A. Bertaccini : 33 + 33 en Pro League 2024-2025) — 30 cas : on ne sait pas
//     lequel est juste ; les deux lignes restent affichées, seule la plus jouée
//     compte dans le total de la saison (`duplicateOf` sur l'autre).
//  3. même championnat, deux saisons aux chiffres identiques (Y. Verschaeren : 35 matchs,
//     2 097 min, 4 buts, 4 passes en 2023-2024 ET en 2024-2025) : la source a renvoyé la
//     saison suivante à la place de l'ancienne. Vérifié ailleurs le 31/12/2026 sur sept
//     joueurs : la plus ANCIENNE est toujours la copie (Pro League 2023, Challenger 2022).
//     Même erreur quand il a changé de championnat (M. Vandevoordt : Genk 2023-2024 porte
//     ses chiffres de Bundesliga 2024-2025) : 30 lignes de plus chez les suivis.
//     Elle reste affichée « à vérifier » (`copiedFrom`), hors des totaux.
const CUP_NAME = /(cup|coupe|beker|pokal|copa|coppa|taça|friendl|amica)/i;
const isLeagueCompetition = (competition) => String(competition?.competition_type || "").toLowerCase() === "league" && !CUP_NAME.test(competition?.name || "");
// Championnat de clubs : la source type aussi « league » les Nations League, JO, tournois ou coupes d'Europe.
const isClubLeague = (competition) => isLeagueCompetition(competition) && !/(qualif|nations|olymp|euro|world|mondial|champions|conf[eé]rence|gold|uefa|jeunesse|youth|tournoi|tournament)/i.test(competition?.name || "");
const figures = (row) => ["appearances", "minutes", "goals", "assists"].map((key) => Number(row[key]) || 0).join("|");

// Une saison à matchs tous complets (gardien) peut se répéter vraiment : il faut alors aussi
// la même note, au millionième (M. Svilar : 38 matchs complets deux fois, notes différentes).
// Une ligne verrouillée a été contrôlée à la main : jamais marquée.
const COPY_KEYS = ["appearances", "lineups", "minutes", "goals", "assists"];
const sameFigures = (a, b) => COPY_KEYS.every((key) => (Number(a[key]) || 0) === (Number(b[key]) || 0));
export function copiedSeasons(rows = [], competitionsById = {}) {
  const clubLeague = (row) => isClubLeague(competitionsById[row.competition_id]);
  const comparable = (row, other) => other.competition_id === row.competition_id || (Number(row.appearances) >= 5 && clubLeague(row) && clubLeague(other));
  const provider = rows.filter((row) => row.competition_id && Number(row.appearances) >= 3 && Number(row.minutes) > 0 && !["match-sheets", "league-scan"].includes(row.source));
  const copies = new Map();
  for (const row of provider) {
    if (row.locked) continue;
    const later = provider.filter((other) => comparable(row, other) && startYear(other.season) > startYear(row.season) && sameFigures(row, other)
      && (Number(row.minutes) < Number(row.appearances) * 90 || (Number(row.rating) > 0 && Number(row.rating) === Number(other.rating))))
      .sort((a, b) => startYear(a.season) - startYear(b.season))[0];
    if (later) copies.set(row.id, `${startYear(later.season)}-${startYear(later.season) + 1}`);
  }
  return copies;
}

// Lignes dégradées de la source (relevé du 01/01/2027, saisons 2022 à 2024 surtout, tous
// championnats) : la case « banc » (`substitutes.bench`) y est vide. Le fournisseur y compte
// les matchs passés sur le banc comme joués (J. Kongolo, Genk 2024-2025 : 35 matchs pour
// 222 minutes, 7 en réalité) et range parfois la saison dans un club rejoint plus tard
// (R. Lukaku 2022-2023 : « Naples » 26 matchs, à côté de la bonne ligne, Inter 25).
// Presque toutes les saisons copiées (155 sur 156) portent aussi cette marque.
export const isWeakSeasonRow = ({ bench, entered }) => (bench === null || bench === undefined) && entered !== null && entered !== undefined;

// Nombre de matchs manifestement faux : moins de 60 minutes par titularisation annoncée.
// Un remplaçant entré seulement en fin de match (aucune titularisation) n'est pas concerné.
export const hasFalseMatchCount = (row) => Boolean(row.weak) && !row.locked && Number(row.lineups) > 0 && Number(row.minutes) < Number(row.lineups) * 60;

// Les mêmes minutes dans deux clubs, à 15 % près : la ligne dégradée double la bonne. Sous
// 300 minutes, l'écart doit être presque nul : un vrai transfert d'hiver peut laisser deux
// petits temps de jeu voisins (A. Lapage 2024-2025 : Westerlo 100 min, Anderlecht 95).
export const sameMinutes = (a, b, share = 0.85) => {
  const [low, high] = [Number(a.minutes) || 0, Number(b.minutes) || 0].sort((x, y) => x - y);
  return high > 0 && low >= high * (high < 300 ? Math.max(share, 0.96) : share);
};

// Coupe nationale : neuf tours au plus. Une ligne dégradée qui en annonce davantage recopie un
// championnat (M. Smets : 26 matchs de Coupe), même quand la ligne copiée a été corrigée depuis
// et n'a donc plus les mêmes chiffres. Qualifications et coupes continentales non concernées.
const NATIONAL_CUP = /(cup|coupe|beker|pokal|copa|coppa|taça)/i;
const NOT_NATIONAL_CUP = /(qualif|monde|world|mundial|friendl|amica|libertadores|sudamericana|am[eé]rica|afri|asi[ae]|concacaf|uefa|nations)/i;
export const isImpossibleCup = (row, competition) => Boolean(row.weak) && !row.locked && Number(row.appearances) > 9
  && NATIONAL_CUP.test(competition?.name || "") && !NOT_NATIONAL_CUP.test(competition?.name || "");

export function dedupeSeasonStats(stats = [], competitionsById = {}) {
  const leagueFigures = new Set(stats.filter((row) => isLeagueCompetition(competitionsById[row.competition_id]) && Number(row.appearances) >= 3).map(figures));
  // Même chose entre deux coupes d'Europe : la ligne dégradée qui reprend une ligne complète.
  const completeFigures = new Set(stats.filter((row) => !row.weak && Number(row.appearances) >= 3 && Number(row.minutes) > 0).map((row) => `${startYear(row.season)}|${figures(row)}`));
  const copied = (row) => row.weak && !row.locked && !isLeagueCompetition(competitionsById[row.competition_id]) && completeFigures.has(`${startYear(row.season)}|${figures(row)}`);
  const kept = stats.filter((row) => !isImpossibleCup(row, competitionsById[row.competition_id]) && !copied(row)).filter((row) => row.source === "match-sheets" || isLeagueCompetition(competitionsById[row.competition_id]) || !leagueFigures.has(figures(row)));
  const groups = new Map();
  for (const row of kept) {
    const key = `${row.competition_id}|${startYear(row.season)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const duplicateOf = new Map();
  for (const group of groups.values()) {
    // La ligne complète fait foi, même avec moins de matchs que la dégradée.
    for (const row of group) {
      const better = row.weak && !row.locked && group.find((other) => !other.weak && other.club_id !== row.club_id && Number(other.minutes) > 0 && sameMinutes(row, other));
      if (better) duplicateOf.set(row.id, better.id);
    }
    const rows = group.filter((row) => !duplicateOf.has(row.id));
    if (!rows.length) continue;
    // Le plus joué fait foi ; à matchs égaux, le plus de minutes (A. Bertaccini 2024-2025 :
    // 33 matchs des deux côtés, 2 765 min à Saint-Trond où il jouait encore en 2025-2026).
    const [top, ...others] = [...rows].sort((a, b) => (Number(b.appearances) || 0) - (Number(a.appearances) || 0) || (Number(b.minutes) || 0) - (Number(a.minutes) || 0));
    const topApps = Number(top.appearances) || 0;
    for (const row of others) {
      const apps = Number(row.appearances) || 0;
      if (row.club_id !== top.club_id && topApps >= 10 && apps >= 10 && apps >= topApps * 0.75) duplicateOf.set(row.id, top.id);
    }
  }
  const copies = copiedSeasons(kept, competitionsById);
  return kept.map((row) => ({ ...row, ...(duplicateOf.has(row.id) ? { duplicateOf: duplicateOf.get(row.id) } : {}), ...(copies.has(row.id) ? { copiedFrom: copies.get(row.id) } : {}), ...(hasFalseMatchCount(row) ? { falseMatches: true } : {}) }));
}

// Détail d'une saison à l'écran : clubs de la saison (logo dans l'en-tête, le
// plus joué d'abord), compétitions du club puis de la sélection, lignes vides
// (ni match ni minute, ex. « Friendlies 0 match ») retirées.
export function seasonDisplay(rows = [], clubsById = {}) {
  const visible = rows.filter((row) => (Number(row.appearances) || 0) > 0 || (Number(row.minutes) || 0) > 0);
  const isNational = (row) => clubsById[row.club_id]?.team_type === "national";
  const clubApps = new Map();
  for (const row of visible) {
    if (isNational(row) || row.duplicateOf || !row.club_id) continue;
    clubApps.set(row.club_id, (clubApps.get(row.club_id) || 0) + (Number(row.appearances) || 0));
  }
  return {
    clubIds: [...clubApps.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id),
    clubRows: visible.filter((row) => !isNational(row)),
    nationalRows: visible.filter(isNational),
  };
}
