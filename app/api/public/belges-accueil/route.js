import { loadHomeBelgians } from "@/lib/homeBelgians";
import { publicServerClient } from "@/lib/publicServerClient";
import { sharedJsonResponse } from "@/lib/sharedPublicJson";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Mêmes droits qu'un visiteur : clé publique, règles d'accès de la base respectées.
export async function GET() {
  return sharedJsonResponse(publicServerClient(), loadHomeBelgians);
}
