import { getAdmin } from "@/lib/supabaseAdmin";
import { sanitizeRichHtml } from "@/lib/sanitizeRichHtml";

export const dynamic = "force-dynamic";

export async function POST(request) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "Connexion requise." }, { status: 401 });
  const db = getAdmin();
  const { data: { user }, error } = await db.auth.getUser(token);
  if (error || !user) return Response.json({ error: "Connexion requise." }, { status: 401 });
  const { data: profile, error: profileError } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError || !["admin", "writer", "reviewer"].includes(profile?.role)) return Response.json({ error: "Accès réservé à la rédaction." }, { status: 403 });
  try {
    const body = await request.json();
    if (typeof body?.html !== "string" || body.html.length > 100000) return Response.json({ error: "Contenu invalide ou trop long." }, { status: 400 });
    return Response.json({ html: sanitizeRichHtml(body.html) });
  } catch { return Response.json({ error: "Aperçu indisponible." }, { status: 400 }); }
}
