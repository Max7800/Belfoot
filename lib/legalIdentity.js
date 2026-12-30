// Éditeur du site, saisi dans l'administration et gardé en base : aucune donnée personnelle
// dans le dépôt. Affiché par les mentions légales, les CGU et la confidentialité.
export const LEGAL_FIELDS = [
  { key: "publisher", label: "Nom et prénom, ou nom de la société", required: true },
  { key: "status", label: "Statut (particulier, indépendant, société…)", required: true },
  { key: "address", label: "Adresse, visible par tous (seulement avec un numéro d’entreprise)" },
  { key: "email", label: "Adresse e-mail de contact, visible par tous", required: true, type: "email" },
  { key: "number", label: "Numéro d’entreprise (BCE), si tu en as un" },
  { key: "court", label: "Tribunaux compétents (ville)", required: true },
  { key: "minAge", label: "Âge minimum pour s’inscrire (13 à 18)", required: true, type: "number" },
];

export function normalizeLegal(value) {
  const legal = Object.fromEntries(LEGAL_FIELDS.map(({ key }) => [key, String(value?.[key] ?? "").trim().slice(0, 300)]));
  const age = Number(legal.minAge);
  legal.minAge = Number.isInteger(age) && age >= 13 && age <= 18 ? String(age) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(legal.email)) legal.email = "";
  legal.updatedAt = /^\d{4}-\d{2}-\d{2}/.test(value?.updatedAt || "") ? value.updatedAt : null;
  return legal;
}

// Une adresse postale n'est réclamée qu'avec un numéro d'entreprise.
export const missingLegal = (value) => {
  const legal = normalizeLegal(value);
  return LEGAL_FIELDS.filter(({ key, required }) => !legal[key] && (required || (key === "address" && legal.number)));
};

// Champ rempli mais refusé (e-mail ou âge) : à corriger avant d'enregistrer. Un champ vide n'empêche rien.
export const invalidLegal = (value) => {
  const legal = normalizeLegal(value);
  return LEGAL_FIELDS.filter(({ key }) => String(value?.[key] ?? "").trim() && !legal[key]);
};
