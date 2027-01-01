import { getAdmin } from "@/lib/supabaseAdmin";
import { applySeasonTables, previewSeasonTables, undoSeasonTables } from "@/modules/football/seasonTableImport";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_FILES = 12;
const MAX_CHARACTERS = 1_500_000;

async function adminContext(request) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return { response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  const db = getAdmin();
  const { data: { user }, error } = await db.auth.getUser(token);
  if (error || !user) return { response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") return { response: Response.json({ error: "Forbidden" }, { status: 403 }) };
  return { db };
}

export async function POST(request) {
  try {
    const { db, response } = await adminContext(request);
    if (response) return response;
    const input = await request.json().catch(() => ({}));
    const year = Number(input.year);
    if (!input.competitionId || !Number.isInteger(year) || year < 1990 || year > 2100) return Response.json({ error: "Choisis une compétition et une saison." }, { status: 400 });
    const scope = { competitionId: String(input.competitionId), year };
    if (input.action === "undo") {
      if (!/^\d{4}-[a-f0-9]{12}$/.test(input.batch || "")) return Response.json({ error: "Import inconnu." }, { status: 400 });
      return Response.json(await undoSeasonTables(db, { ...scope, batch: input.batch }));
    }
    const files = Array.isArray(input.files) ? input.files.filter((text) => typeof text === "string") : [];
    if (!files.length || files.length > MAX_FILES || files.reduce((total, text) => total + text.length, 0) > MAX_CHARACTERS) return Response.json({ error: "Ajoute entre 1 et 12 fichiers CSV." }, { status: 400 });
    if (input.action === "apply") {
      const result = await applySeasonTables(db, { ...scope, files, fingerprint: input.fingerprint });
      return Response.json(result, { status: result.ok ? 200 : 409 });
    }
    const { report } = await previewSeasonTables(db, { ...scope, files });
    return Response.json({ ok: true, report });
  } catch (error) {
    return Response.json({ error: error.message || String(error) }, { status: 500 });
  }
}
