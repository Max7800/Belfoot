// Patch limité aux champs touchés dans le formulaire. Les autres colonnes
// peuvent avoir été mises à jour par une synchronisation pendant l'édition.
export function changedEntityFields(original, edited) {
  return Object.fromEntries(Object.entries(edited || {}).filter(([key, value]) =>
    key !== "id" && JSON.stringify(value ?? null) !== JSON.stringify(original?.[key] ?? null)));
}

// Ne proposer ce champ que si une ligne effectivement lue confirme que la
// colonne existe. Une liste vide ne permet pas de déduire le schéma.
export function seasonZonesEditable(table, original, rows = []) {
  if (table !== "seasons") return true;
  if (original) return Object.hasOwn(original, "zones_by_phase");
  return rows.some((row) => Object.hasOwn(row, "zones_by_phase"));
}

// Une modification n'est écrite que si chaque champ touché est encore égal à
// la valeur de référence. Les colonnes structurées de ces formulaires sont JSONB.
export async function updateEntityFields(db, table, original, patch) {
  if (!original?.id) throw new Error("Fiche d’origine introuvable : recharge avant d’enregistrer.");
  if (!Object.keys(patch).length) return { unchanged: true };
  let query = db.from(table).update(patch).eq("id", original.id);
  for (const key of Object.keys(patch)) {
    const value = original[key] ?? null;
    query = value === null ? query.is(key, null) : query.eq(key, typeof value === "object" ? JSON.stringify(value) : value);
  }
  const { data, error } = await query.select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("La fiche a changé ou n’est plus accessible. Recharge-la avant de réessayer ; rien n’a été enregistré.");
  return { unchanged: false };
}
