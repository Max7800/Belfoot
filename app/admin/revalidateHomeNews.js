"use server";

import { revalidatePath, updateTag } from "next/cache";
import { articlePath } from "@/lib/editorialTaxonomy";
import { NEWS_RELATED_CACHE_TAG } from "@/lib/newsEditorial";
import { getAdmin } from "@/lib/supabaseAdmin";

export async function revalidateHomeNews(token, slug, previousSlug) {
  if (typeof token !== "string" || !token) return false;
  const db = getAdmin();
  const { data: { user }, error } = await db.auth.getUser(token);
  if (error || !user) return false;
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") return false;

  revalidatePath("/");
  revalidatePath("/actus");
  // La route interne du sitemap est la destination de la réécriture.
  revalidatePath("/sitemaps/actualites.xml");
  updateTag(NEWS_RELATED_CACHE_TAG);
  for (const value of new Set([slug, previousSlug])) {
    if (typeof value === "string" && value.length > 0 && value.length <= 240 && value !== "." && value !== "..") {
      const path = articlePath(value);
      if (path.length <= 1024) revalidatePath(path);
    }
  }
  return true;
}
