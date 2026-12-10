// Un aperçu partiel ou interrompu ne permet jamais l'application.
export function canApplyRelink({ status, report, confirmation, competitionsLoaded }) {
  return competitionsLoaded && status === "done" && report && report.apply === false && confirmation === "RELIER";
}

// Ne pas déclarer un parcours complet si la pagination est incohérente, et ne
// pas répéter indéfiniment des requêtes si un curseur boucle.
export function nextRelinkCursor(result, seen) {
  if (result?.done === true) return null;
  const cursor = result?.nextAfterId;
  if (typeof cursor !== "string" || !cursor || seen.has(cursor)) throw new Error("Pagination incomplète ou curseur répété : analyse interrompue.");
  seen.add(cursor);
  return cursor;
}
