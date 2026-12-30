// Date de la dernière saisie de l'éditeur ; rien tant qu'elle n'est pas connue.
export default function LegalDate({ legal }) {
  if (!legal.updatedAt) return null;
  return <p className="mt-1 text-xs">Dernière mise à jour : {new Date(legal.updatedAt).toLocaleDateString("fr-BE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" })}</p>;
}
