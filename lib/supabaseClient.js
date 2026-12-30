import { createClient } from "@supabase/supabase-js";
import { watchedFetch } from "./databaseClosed";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const supabase = createClient(url, key, { global: { fetch: watchedFetch } });
