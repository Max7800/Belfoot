// Articles publiés sous une mauvaise adresse, corrigée ensuite. Les anciens
// liens mènent à la nouvelle : ne jamais retirer une ligne.
const MOVED = {
  "test": "saint-trond-fait-tomber-l-ajax-gand-renverse-thoune",
  "Le Café Belfoot #1 : les hommages à Philippe Clement, la folie à Groningen et la fête à Beveren.": "le-cafe-belfoot-1-courage-phil-onze-buts-et-un-petit-tour-a-beveren",
};

// Un lien copié sans encodage perd tout ce qui suit le « # ».
export function movedNewsSlug(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const slug = value.normalize("NFC");
  const found = Object.keys(MOVED).find((old) => old === slug || (old.includes("#") && old.split("#")[0].trim() === slug.trim()));
  return found ? MOVED[found] : null;
}
