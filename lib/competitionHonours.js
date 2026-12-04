import { BELGIAN_CUP_WINNERS } from "./belgianCupHonours";
import { CHALLENGER_WINNERS } from "./challengerHonours";
import { CHAMPIONS_LEAGUE_WINNERS, EUROPA_LEAGUE_WINNERS, CONFERENCE_LEAGUE_WINNERS } from "./europeanHonours";

// Marc Andries, RSSSF, Belgium - List of Champions:
// https://www.rsssf.org/tablesb/belgchamp.html (consulté le 04/12/2026).
// Les noms historiques sont conservés même lorsqu'un héritage est lié à une fiche actuelle.
// Année de fin de saison ; cet historique ne crée pas de saisons complètes en base.
const PRO_LEAGUE_CHAMPIONS = [
  "RWDM", "Club Bruges", "Club Bruges", "Club Bruges", "SK Beveren", "Club Bruges",
  "Anderlecht", "Standard de Liège", "Standard de Liège", "SK Beveren", "Anderlecht", "Anderlecht", "Anderlecht", "Club Bruges", "KV Malines", "Club Bruges",
  "Anderlecht", "Club Bruges", "Anderlecht", "Anderlecht", "Anderlecht", "Club Bruges", "Lierse SK", "Club Bruges", "Genk", "Anderlecht",
  "Anderlecht", "Genk", "Club Bruges", "Anderlecht", "Club Bruges", "Anderlecht", "Anderlecht", "Standard de Liège", "Standard de Liège", "Anderlecht",
  "Genk", "Anderlecht", "Anderlecht", "Anderlecht", "La Gantoise", "Club Bruges", "Anderlecht", "Club Bruges", "Genk", "Club Bruges",
  "Club Bruges", "Club Bruges", "Antwerp", "Club Bruges", "Union Saint-Gilloise", "Club Bruges",
];

// Années non disputées exclues : 1915-1919, 1940-1941 et 1945.
const EARLY_CHAMPIONS = [
  [1896, "FC Liège"], [1897, "Racing Bruxelles"], [1898, "FC Liège"], [1899, "FC Liège"], [1900, "Racing Bruxelles"], [1901, "Racing Bruxelles"], [1902, "Racing Bruxelles"], [1903, "Racing Bruxelles"], [1904, "Union Saint-Gilloise"], [1905, "Union Saint-Gilloise"], [1906, "Union Saint-Gilloise"], [1907, "Union Saint-Gilloise"], [1908, "Racing Bruxelles"], [1909, "Union Saint-Gilloise"], [1910, "Union Saint-Gilloise"], [1911, "Cercle Bruges"], [1912, "Daring CB"], [1913, "Union Saint-Gilloise"], [1914, "Daring CB"],
  [1920, "Club Bruges"], [1921, "Daring CB"], [1922, "Beerschot"], [1923, "Union Saint-Gilloise"], [1924, "Beerschot"], [1925, "Beerschot"], [1926, "Beerschot"], [1927, "Cercle Bruges"], [1928, "Beerschot"], [1929, "Antwerp"], [1930, "Cercle Bruges"], [1931, "Antwerp"], [1932, "Lierse SK"], [1933, "Union Saint-Gilloise"], [1934, "Union Saint-Gilloise"], [1935, "Union Saint-Gilloise"], [1936, "Daring CB"], [1937, "Daring CB"], [1938, "Beerschot"], [1939, "Beerschot"],
  [1942, "Lierse SK"], [1943, "KV Malines"], [1944, "Antwerp"], [1946, "KV Malines"], [1947, "Anderlecht"], [1948, "KV Malines"], [1949, "Anderlecht"], [1950, "Anderlecht"], [1951, "Anderlecht"], [1952, "FC Liège"], [1953, "FC Liège"], [1954, "Anderlecht"], [1955, "Anderlecht"], [1956, "Anderlecht"], [1957, "Antwerp"], [1958, "Standard de Liège"], [1959, "Anderlecht"], [1960, "Lierse SK"], [1961, "Standard de Liège"], [1962, "Anderlecht"], [1963, "Standard de Liège"], [1964, "Anderlecht"], [1965, "Anderlecht"], [1966, "Anderlecht"], [1967, "Anderlecht"], [1968, "Anderlecht"], [1969, "Standard de Liège"], [1970, "Standard de Liège"], [1971, "Standard de Liège"], [1972, "Anderlecht"], [1973, "Club Bruges"], [1974, "Anderlecht"],
];

// Liens établis uniquement pour les identités confirmées ; aucun rattachement par nom approché.
const CLUB_IDS = {
  "Anderlecht": "1dd8dc41-0a5d-4e53-9d7e-b7024cdffca1",
  "Club Bruges": "f012418d-b844-431b-82b6-aafce85b2ef0",
  "Union Saint-Gilloise": "6ce140ec-b484-4fcf-967f-bdd8a7322a44",
  "Standard de Liège": "95971151-6b05-48e0-96cf-74baa9e5647f",
  "Antwerp": "157b749f-79aa-4ed2-937b-61ab6f8c7d88",
  "Cercle Bruges": "f79900c9-3fc8-4d6e-bb37-49f102d2c6c7",
  "Genk": "19e1f24b-1e12-4fc6-a5a8-2e3ebe3ada4f",
  "La Gantoise": "127e0d8c-4dba-4c5a-8364-17436f721591",
  "RWDM": "3d6a316c-4a4e-4456-9e9b-00c73116b8bc",
  "RWDM historique": "3d6a316c-4a4e-4456-9e9b-00c73116b8bc",
  "RWDM actuel": "3d6a316c-4a4e-4456-9e9b-00c73116b8bc",
  "SK Beveren": "97f2b450-320e-42bd-a97d-5d29c5bf7372",
  "Beveren actuel": "97f2b450-320e-42bd-a97d-5d29c5bf7372",
  "Lierse SK": "63f47d26-ec35-4af6-9e01-56cf57f87cae",
  "Beerschot": "ca7a476c-ee5c-4f42-b022-506d73e6d07e",
  "Beerschot AC": "ca7a476c-ee5c-4f42-b022-506d73e6d07e",
  "Beerschot VA": "ca7a476c-ee5c-4f42-b022-506d73e6d07e",
  "Real Madrid": "41d0cc74-195f-4313-aea4-238ad9c6725e",
  "AC Milan": "740c26d1-de69-48f7-b07a-3df75fd0733c",
  "Inter Milan": "d6ff1c12-daa8-4f29-bbbc-9850eca0b5da",
  "Bayern Munich": "158be67f-247a-459a-877c-70f5ae911633",
  "Liverpool": "a03c601f-de6d-42de-93b3-05f91add4699",
  "Ajax": "03be133c-8c13-4742-b796-97dc4edb1e33",
  "Manchester United": "e1aef313-8d8d-42c5-a571-36d3e4332ad8",
  "Manchester City": "57497883-017e-455e-9823-8867354d0205",
  "Chelsea": "22991949-3ae8-4161-b5a9-c3f7131e468b",
  "FC Porto": "b4645b70-11ca-44ca-a202-bbbd1b43eec3",
  "Benfica": "f5dd10f4-1384-49a9-bc7d-cc0fb9c23b35",
  "Juventus": "f8632dfe-27d2-4701-a992-cade0b1901cd",
  "Feyenoord": "dfa5c3c9-8c89-4985-b5d1-1fa8839be698",
  "Tottenham": "9ff021ed-dae2-4496-bee7-3754e8dc8f1e",
  "West Ham": "364ccf18-6c67-4a34-89be-5e5c1d23855c",
  "Atalanta": "d9a0c94a-6b8e-4470-9292-d4a9af6bba07",
  "Villarreal": "6ecc8d94-13de-4343-93fa-633557a16592",
  "Paris Saint-Germain": "b864d38b-b935-4118-ad69-9006e0d31939",
  "Crystal Palace": "62c6f460-37a5-4052-b93c-da8abe8e2332",
  "Aston Villa": "e3c30d2d-22b0-4cb1-a84a-fe628abb0fcd",
  "Atlético Madrid": "953e925f-ad10-4267-9003-b6be23debbcc",
  "Borussia Dortmund": "0caefb0a-3042-4ea7-931e-35145ac42df7",
  "PSV Eindhoven": "d6496d1b-75db-45ec-be53-cab35f548a7a",
  "Celtic": "6988987f-1e40-4ace-8191-d9e23a02c8d8",
  "Hamburger SV": "e65acf86-17ea-4963-91b1-1fbaed82dc3b",
  "Nottingham Forest": "f37ac3c4-d57f-427a-bea1-2a5c642eded3",
  "Galatasaray": "88a440f1-25ca-40f6-a4be-ed8739303b29",
};
// Les fiches historiques existantes gardent leurs titres ; les fiches actuelles
// affichent ces titres séparément, comme héritage et non comme continuité juridique.
const HERITAGE = {
  "RWDM": { label: "RWDM historique · matricule 47" },
  "RWDM historique": { label: "RWDM historique · matricule 47" },
  "SK Beveren": { label: "KSK Beveren historique · matricule 2300", historicalClubId: "c23fc43c-25af-4ecc-9268-13262e8e29f4" },
  "Lierse SK": { label: "Lierse historique · matricule 30", historicalClubId: "c855c329-2811-40fd-b777-1195f31bf677" },
};
const PRO_LEAGUE_ID = "72bd27e6-04d2-4aa9-b6d7-622efbdb611f";
const CUP_ID = "dd0ab0e9-0bd4-4039-ab44-b6249650007a";
const CHALLENGER_ID = "74eb8198-be11-443a-a09e-44d47233c841";

const COMPETITIONS = {
  [PRO_LEAGUE_ID]: { title: "Champion de Belgique", path: "/competitions/pro-league?tab=palmares", source: "https://www.rsssf.org/tablesb/belgchamp.html", sourceLabel: "Marc Andries, RSSSF · Belgium – List of Champions", note: "La source signale une incertitude historique concernant le titre de 1983, qu’elle inclut dans sa liste.", years: [...EARLY_CHAMPIONS, ...PRO_LEAGUE_CHAMPIONS.map((winner, index) => [1975 + index, winner])] },
  [CUP_ID]: { title: "Coupe de Belgique", path: "/competitions/croky-cup?tab=palmares", source: "https://www.rsssf.org/tablesb/belgcuphist.html", sourceLabel: "Marc Andries, RSSSF · Belgium – List of Cup Finals", note: "Les éditions non disputées et les premières coupes entre sélections provinciales ne sont pas incluses.", years: BELGIAN_CUP_WINNERS },
  [CHALLENGER_ID]: { title: "Champion de D2 belge", path: "/competitions/challenger-pro-league?tab=palmares", source: "https://www.rsssf.org/tablesb/belg2champ.html", sourceLabel: "Hans Schöggl, RSSSF · Belgium – List of Second Level Champions (jusqu’en 2015)", extraSource: "https://fbref.com/en/comps/69/history/Challenger-Pro-League-Seasons", extraSourceLabel: "FBref · saisons 2015-2016 à 2025-2026", note: "Certaines saisons comptent plusieurs champions de groupe ; les vainqueurs des barrages ne sont pas comptés comme champions. Les clubs historiques distincts sont conservés séparément.", years: CHALLENGER_WINNERS },
  "a9fdcedd-0bcd-42ed-8457-a401aa365556": { title: "Ligue des champions", path: "/competitions/ligue-des-champions?tab=palmares", source: "https://www.uefa.com/uefachampionsleague/news/0275-15407684c988-5b733e851bf5-1000--champions-league-winning-coaches-carlo-ancelotti-leads-th/", sourceLabel: "UEFA · vainqueurs de la Coupe des clubs champions et de la Ligue des champions", note: "Le palmarès inclut la Coupe des clubs champions européens avant 1992.", years: CHAMPIONS_LEAGUE_WINNERS },
  "a8408beb-72fb-48b1-b53b-e6d923f045e1": { title: "Ligue Europa", path: "/competitions/ligue-europa?tab=palmares", source: "https://www.uefa.com/MultimediaFiles/Download/uefaorg/General/02/40/05/26/2400526_DOWNLOAD.pdf", sourceLabel: "UEFA · palmarès jusqu’en 2016", extraSource: "https://www.uefa.com/uefaeuropaleague/history/", extraSourceLabel: "UEFA · archives récentes", note: "Le palmarès inclut la Coupe UEFA avant 2009.", years: EUROPA_LEAGUE_WINNERS },
  "c22aa24a-5b40-4d2d-a438-77812b451871": { title: "Ligue Conférence", path: "/competitions/ligue-conference?tab=palmares", source: "https://www.uefa.com/uefaconferenceleague/news/0298-1d6e887134f4-450771540b4a-1000/", sourceLabel: "UEFA · vainqueurs de la Ligue Conférence", note: "La compétition a débuté en 2021-2022.", years: CONFERENCE_LEAGUE_WINNERS },
};

export function competitionHonours(competition, automatic = []) {
  const config = COMPETITIONS[competition?.id];
  if (!config) return null;
  const editions = config.years.map(([endYear, winner]) => ({ endYear, season: `${endYear - 1}-${endYear}`, winner, clubId: CLUB_IDS[winner] || null, heritage: HERITAGE[winner] || null })).sort((a, b) => b.endYear - a.endYear || a.winner.localeCompare(b.winner, "fr"));
  const knownSeasons = new Set(editions.map((row) => row.season));
  for (const row of automatic) {
    const parsed = /^(\d{4})-(\d{4})$/.exec(row.season_label || "");
    if (row.competition_id !== competition.id || !parsed || Number(parsed[1]) < 2026 || Number(parsed[2]) !== Number(parsed[1]) + 1 || knownSeasons.has(row.season_label) || !row.club_id || !row.winner_name) continue;
    const knownName = editions.find((edition) => edition.clubId === row.club_id && !edition.heritage)?.winner;
    editions.push({ endYear: Number(parsed[2]), season: row.season_label, winner: knownName || row.winner_name, clubId: row.club_id, heritage: null, automatic: true });
    knownSeasons.add(row.season_label);
  }
  editions.sort((a, b) => b.endYear - a.endYear || a.winner.localeCompare(b.winner, "fr"));
  const totals = new Map();
  for (const edition of editions) {
    const existing = totals.get(edition.winner) || { winner: edition.winner, titles: 0, clubId: edition.clubId, heritage: edition.heritage };
    existing.titles++;
    totals.set(edition.winner, existing);
  }
  const ranking = [...totals.values()]
    .sort((a, b) => b.titles - a.titles || a.winner.localeCompare(b.winner, "fr"));
  return { editions, ranking, source: config.source, sourceLabel: config.sourceLabel, extraSource: config.extraSource, extraSourceLabel: config.extraSourceLabel, note: config.note };
}

export function clubCompetitionHonours(clubId, automatic = []) {
  if (!clubId) return [];
  return Object.entries(COMPETITIONS).flatMap(([id, config]) => {
    const editions = competitionHonours({ id }, automatic).editions.filter((edition) => edition.clubId === clubId || edition.heritage?.historicalClubId === clubId);
    const groups = new Map();
    for (const edition of editions) {
      const label = edition.clubId === clubId ? edition.heritage?.label || "" : "";
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(edition.season);
    }
    return [...groups].map(([heritageLabel, seasons]) => ({ title: config.title, count: seasons.length, seasons, competitionHref: config.path, heritageLabel }));
  });
}

export function mergeClubHonours(manual, linked) {
  const automaticTitles = new Set(linked.map((item) => item.title.trim().toLocaleLowerCase("fr")));
  return [...linked, ...manual.filter((item) => !automaticTitles.has(String(item.title || "").trim().toLocaleLowerCase("fr")))];
}
