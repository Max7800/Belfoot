import { unstable_cache } from "next/cache";
import { supabase } from "./supabaseClient";
import { editorialSettings } from "./editorialTaxonomy";
import { NEWS_RELATED_CACHE_TAG } from "./newsEditorial";
import { isDatabaseClosed, rescueEditorial } from "./rescueArticles";

const settingsRow = () => supabase.from("site_settings").select("editorial:data->editorial").eq("id", 1)
  .maybeSingle().abortSignal(AbortSignal.timeout(6000));

export async function readEditorialSettings() {
  const { data, error, status } = await settingsRow();
  return editorialSettings(isDatabaseClosed({ error, status }) ? await rescueEditorial() : data?.editorial);
}

// Réglages réutilisés entre deux ouvertures d'article. L'enregistrement des
// réglages ou d'un article invalide cette étiquette (revalidateHomeNews).
// Une erreur est relancée pour ne jamais mettre en cache des réglages par défaut.
export const readCachedEditorialSettings = unstable_cache(async () => {
  const { data, error } = await settingsRow();
  if (error) throw error;
  return editorialSettings(data?.editorial);
}, ["editorial-settings-v1"], { revalidate: 300, tags: [NEWS_RELATED_CACHE_TAG] });
