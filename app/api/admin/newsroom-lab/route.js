import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getAdmin } from "@/lib/supabaseAdmin";
import { compareNewsroomModels } from "@/lib/newsroomLab";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return new Response("Unauthorized", { status: 401 });
  const admin = getAdmin(), { data: { user }, error } = await admin.auth.getUser(token);
  if (error || !user) return new Response("Unauthorized", { status: 401 });
  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") return new Response("Forbidden", { status: 403 });
  try {
    const input = await request.json();
    const charter = await readFile(join(process.cwd(), "docs/BELFOOT_CHARTE_REDACTIONNELLE.md"), "utf8");
    return Response.json({ results: await compareNewsroomModels(input, { key: process.env.OPENROUTER_API_KEY, charter }) });
  } catch (error) {
    return Response.json({ error: String(error?.message || "Essai impossible.").slice(0, 250) }, { status: 400 });
  }
}
