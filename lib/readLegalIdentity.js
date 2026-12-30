import { publicServerClient } from "./publicServerClient";
import { normalizeLegal } from "./legalIdentity";

export async function readLegalIdentity(db = publicServerClient()) {
  if (!db) return normalizeLegal(null);
  try {
    const { data, error } = await db.from("site_settings").select("legal:data->legal").eq("id", 1).maybeSingle();
    return normalizeLegal(error ? null : data?.legal);
  } catch { return normalizeLegal(null); }
}
