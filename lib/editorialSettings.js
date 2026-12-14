import { supabase } from "./supabaseClient";
import { editorialSettings } from "./editorialTaxonomy";

export async function readEditorialSettings() {
  const { data } = await supabase.from("site_settings").select("editorial:data->editorial").eq("id", 1)
    .maybeSingle().abortSignal(AbortSignal.timeout(6000));
  return editorialSettings(data?.editorial);
}
