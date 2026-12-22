import { unstable_cache } from "next/cache";
import { loadAbroadFormData } from "./abroadForm";
import { packAbroadView } from "./abroadView";
import { loadHomeBelgians } from "./homeBelgians";
import { publicServerClient } from "./publicServerClient";
import { SHARED_SECONDS } from "./sharedPublicJson";

// Un seul calcul pour l'accueil et la page des Belges, avec les droits d'un visiteur.
export async function computeSharedBelgians(db) {
  if (!db) throw new Error("Base non configurée");
  const data = await loadAbroadFormData(db, { includeUpcoming: true, strict: true });
  // Une lecture partielle ne remplace jamais un résultat complet.
  if (data.performancesLimited || data.performancesUnavailable) throw new Error("Performances lues en partie seulement");
  return { generatedAt: new Date().toISOString(), home: await loadHomeBelgians(db, data), abroad: packAbroadView(data) };
}

// Gardé d'une mise en ligne à l'autre. Passé le délai, l'ancien résultat est servi
// pendant que le suivant se prépare ; si celui-ci échoue, l'ancien reste.
// Changer le numéro de version si la forme du résultat change.
const cachedBelgians = unstable_cache(() => computeSharedBelgians(publicServerClient()), ["belges-partages-v1"], { revalidate: SHARED_SECONDS });

// Deux visiteurs au même moment : un seul calcul.
let pending = null;
export function readSharedBelgians() {
  pending ||= cachedBelgians().finally(() => { pending = null; });
  return pending;
}
