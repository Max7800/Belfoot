// Calculs lourds refaits une fois par nuit : statistiques arrêtées, aucun score en direct.
// Le 24/12/2026, la page Espoirs se recalculait toutes les demi-heures, 2 s de processeur
// à chaque fois. À 5 h, les feuilles des matchs du soir sont lues.
export const NIGHTLY_TAG = "calculs-de-la-nuit";
export const NIGHTLY_HOUR = 5;
// Un peu plus d'un jour : filet de sécurité si la tâche de 5 h n'a pas tourné.
export const NIGHTLY_SECONDS = 26 * 3600;

export function isNightlyHour(now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Brussels", hour: "2-digit", hourCycle: "h23" }).format(now)) === NIGHTLY_HOUR;
}
