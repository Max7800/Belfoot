import { getAdmin } from "@/lib/supabaseAdmin";
import { runJob } from "@/lib/jobs";
import { runExtraDivisionHistory } from "@/lib/extraDivisionHistory";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "") || request.headers.get("x-jobs-secret") || "";
  if (![process.env.JOBS_SECRET, process.env.CRON_SECRET].filter(Boolean).includes(token)) return new Response("Unauthorized", { status: 401 });
  try {
    const result = await runExtraDivisionHistory(getAdmin(), runJob, Date.now(), "144");
    return Response.json(result || { ok: true, skipped: true, reason: "Aucun passage Pro League à lancer" }, { status: result?.ok === false ? 500 : 200 });
  } catch {
    return Response.json({ ok: false, error: "Impossible de lancer le suivi des historiques." }, { status: 500 });
  }
}

export const POST = GET;
