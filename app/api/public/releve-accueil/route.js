import { homeProspectsPayload } from "@/lib/homeProspects";
import { readSharedProspects } from "@/lib/sharedProspects";
import { sharedJsonResponse } from "@/lib/sharedPublicJson";

export const dynamic = "force-dynamic";
// Attente de la base, sans calcul : le renouvellement en arrière-plan était coupé à 60 s (23/12/2026).
export const maxDuration = 180;

export async function GET() {
  return sharedJsonResponse(async () => homeProspectsPayload(await readSharedProspects()));
}
