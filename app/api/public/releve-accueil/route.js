import { homeProspectsPayload } from "@/lib/homeProspects";
import { readSharedProspects } from "@/lib/sharedProspects";
import { sharedJsonResponse } from "@/lib/sharedPublicJson";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  return sharedJsonResponse(async () => homeProspectsPayload(await readSharedProspects()));
}
