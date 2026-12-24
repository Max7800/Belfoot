import { elevenRows, highlights, minutesByTeam } from "./prospectViews";

// La relève sur l'accueil : quelques lignes tirées du calcul déjà partagé par la page
// Espoirs (lib/sharedProspects.js). Aucune lecture en plus dans la base.
export function homeProspectsPayload({ generatedAt, freshSeconds, prospects, latest = [] }) {
  const slim = ({ id, name, photo_url }) => ({ id, name, photo_url });
  const players = new Map(prospects.filter((item) => !item.otherCountry).map((item) => [item.player.id, item.player]));
  return {
    generatedAt, freshSeconds,
    count: prospects.length,
    // Deux noms : le second sert si le premier est déjà le Belge du moment.
    moment: highlights(prospects, 2).form.map((item) => ({
      player: slim(item.player), age: item.age, club: { name: item.form.team || item.club.name, logo_url: item.club.logo_url },
      appearances: item.form.appearances, minutes: item.form.minutes, goals: item.form.goals, assists: item.form.assists,
    })),
    eleven: elevenRows(prospects),
    // Temps de jeu de la saison, club et réserve compris, comme sur la page Espoirs.
    minutes: highlights(prospects, 5).minutes.map((item) => ({ player: slim(item.player), club: minutesByTeam(item), minutes: item.totals.minutes })),
    latest: latest.filter((row) => players.has(row.playerId)).slice(0, 5).map(({ playerId, ...row }) => ({ ...row, player: slim(players.get(playerId)) })),
  };
}
