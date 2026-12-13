"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/supabaseAdmin";

export async function revalidateHomeNews(token) {
  if (typeof token !== "string" || !token) return false;
  const db = getAdmin();
  const { data: { user }, error } = await db.auth.getUser(token);
  if (error || !user) return false;
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") return false;

  revalidatePath("/");
  return true;
}
