import { readSharedBelgians } from "@/lib/sharedBelgians";
import { sharedJsonResponse } from "@/lib/sharedPublicJson";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  return sharedJsonResponse(async () => {
    const { generatedAt, abroad } = await readSharedBelgians();
    return { generatedAt, ...abroad };
  });
}
