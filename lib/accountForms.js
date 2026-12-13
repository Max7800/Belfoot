// Ces aides ne considèrent pas une requête acceptée ou une mise à jour sans
// ligne comme une preuve que le compte ou le pseudo sont enregistrés.
export function signupPasswordError(password, confirmation) {
  return password === confirmation ? "" : "Les mots de passe ne correspondent pas.";
}

export async function registerWithEmail(auth, email, password, origin) {
  const options = origin ? { emailRedirectTo: new URL("/auth/callback", origin).href } : undefined;
  const { data, error } = await auth.signUp({ email: email.trim(), password, ...(options ? { options } : {}) });
  if (error) throw error;
  if (data?.session) return { signedIn: true, message: "Ton compte est connecté." };
  return { signedIn: false, message: "Si cette adresse peut être utilisée, vérifie ta boîte mail et suis le lien de confirmation. Pense aussi aux courriers indésirables." };
}

export async function saveAccountUsername(db, userId, username) {
  const { data, error } = await db.from("profiles").update({ username: username.trim() }).eq("id", userId).select("username").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Le profil n’a pas pu être enregistré. Réessaie ou contacte Belfoot.");
  return data.username || "";
}
