import { readPlayerProfile } from "@/lib/sharedLeagueProfiles";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Place du joueur dans son championnat (lib/sharedLeagueProfiles.js), ou null.
export async function GET(request, { params }) {
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Joueur inconnu" }, { status: 400 });
  try {
    return Response.json({ profile: await readPlayerProfile(id) }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=43200, stale-while-revalidate=604800" } });
  } catch (error) {
    console.error("Profil de joueur impossible", error?.message || error);
    return Response.json({ error: "Données momentanément indisponibles" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
