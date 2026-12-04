// Vainqueurs vérifiés dans les archives de l'UEFA, consultées le 04/12/2026.
// Année de finale, de la première édition à 2025-2026.
const champions = [
  "Real Madrid", "Real Madrid", "Real Madrid", "Real Madrid", "Real Madrid", "Benfica", "Benfica", "AC Milan", "Inter Milan", "Inter Milan", "Real Madrid", "Celtic", "Manchester United", "AC Milan", "Feyenoord", "Ajax", "Ajax", "Ajax", "Bayern Munich", "Bayern Munich", "Bayern Munich", "Liverpool", "Liverpool", "Nottingham Forest", "Nottingham Forest", "Liverpool", "Aston Villa", "Hamburger SV", "Liverpool", "Juventus", "Steaua Bucarest", "FC Porto", "PSV Eindhoven", "AC Milan", "AC Milan", "Étoile rouge de Belgrade", "FC Barcelone", "Marseille", "AC Milan", "Ajax", "Juventus", "Borussia Dortmund", "Real Madrid", "Manchester United", "Real Madrid", "Bayern Munich", "Real Madrid", "AC Milan", "FC Porto", "Liverpool", "FC Barcelone", "AC Milan", "Manchester United", "FC Barcelone", "Inter Milan", "FC Barcelone", "Chelsea", "Bayern Munich", "Real Madrid", "FC Barcelone", "Real Madrid", "Real Madrid", "Real Madrid", "Liverpool", "Bayern Munich", "Chelsea", "Real Madrid", "Manchester City", "Real Madrid", "Paris Saint-Germain", "Paris Saint-Germain",
];
const europa = [
  "Tottenham", "Liverpool", "Feyenoord", "Borussia Mönchengladbach", "Liverpool", "Juventus", "PSV Eindhoven", "Borussia Mönchengladbach", "Eintracht Francfort", "Ipswich Town", "IFK Göteborg", "Anderlecht", "Tottenham", "Real Madrid", "Real Madrid", "IFK Göteborg", "Bayer Leverkusen", "Napoli", "Juventus", "Inter Milan", "Ajax", "Juventus", "Inter Milan", "Parma", "Bayern Munich", "Schalke 04", "Inter Milan", "Parma", "Galatasaray", "Liverpool", "Feyenoord", "FC Porto", "Valencia", "CSKA Moscou", "Séville", "Séville", "Zénith Saint-Pétersbourg", "Shakhtar Donetsk", "Atlético Madrid", "FC Porto", "Atlético Madrid", "Chelsea", "Séville", "Séville", "Séville", "Manchester United", "Atlético Madrid", "Chelsea", "Séville", "Villarreal", "Eintracht Francfort", "Séville", "Atalanta", "Tottenham", "Aston Villa",
];
const conference = ["AS Rome", "West Ham", "Olympiacos", "Chelsea", "Crystal Palace"];

const editions = (firstYear, winners) => winners.map((winner, index) => [firstYear + index, winner]);
export const CHAMPIONS_LEAGUE_WINNERS = editions(1956, champions);
export const EUROPA_LEAGUE_WINNERS = editions(1972, europa);
export const CONFERENCE_LEAGUE_WINNERS = editions(2022, conference);
