import { describe, expect, it, vi } from "vitest";
import { registerWithEmail, saveAccountUsername, signupPasswordError } from "@/lib/accountForms";

describe("inscription par e-mail", () => {
  it("détecte une confirmation différente sans modifier les mots de passe", () => {
    expect(signupPasswordError("MotDePasse!", "MotDePasse!")).toBe("");
    expect(signupPasswordError("MotDePasse!", "motdepasse!")).toMatch(/ne correspondent pas/);
    expect(signupPasswordError("secret", "secret ")).toMatch(/ne correspondent pas/);
  });
  it("demande de vérifier l'e-mail sans affirmer qu'un compte a été créé", async () => {
    const auth = { signUp: vi.fn().mockResolvedValue({ data: { user: null, session: null }, error: null }) };
    const result = await registerWithEmail(auth, "  personne@example.test  ", "secret");
    expect(auth.signUp).toHaveBeenCalledWith({ email: "personne@example.test", password: "secret" });
    expect(result.signedIn).toBe(false);
    expect(result.message).toMatch(/vérifie ta boîte mail/);
    expect(result.message).not.toMatch(/compte créé/i);
  });
  it("renvoie la confirmation d'inscription vers le domaine utilisé", async () => {
    const auth = { signUp: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) };
    await registerWithEmail(auth, "a@b.test", "secret", "https://belfoot.test");
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "a@b.test", password: "secret", options: { emailRedirectTo: "https://belfoot.test/auth/callback" },
    });
  });
  it("reconnaît une session ouverte et transmet les erreurs", async () => {
    const auth = { signUp: vi.fn().mockResolvedValueOnce({ data: { session: { access_token: "test" } }, error: null }).mockResolvedValueOnce({ data: null, error: new Error("Échec") }) };
    expect((await registerWithEmail(auth, "a@b.test", "secret")).signedIn).toBe(true);
    await expect(registerWithEmail(auth, "a@b.test", "secret")).rejects.toThrow("Échec");
  });
});

describe("sauvegarde du pseudo", () => {
  const database = (result) => {
    const query = { update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue(result) };
    return { from: vi.fn(() => query), query };
  };
  it("confirme uniquement un profil effectivement retourné", async () => {
    const db = database({ data: { username: "Max" }, error: null });
    expect(await saveAccountUsername(db, "user-1", " Max ")).toBe("Max");
    expect(db.query.update).toHaveBeenCalledWith({ username: "Max" });
    expect(db.query.eq).toHaveBeenCalledWith("id", "user-1");
  });
  it("signale une erreur ou une mise à jour sans ligne", async () => {
    await expect(saveAccountUsername(database({ data: null, error: new Error("RLS") }), "u", "Max")).rejects.toThrow("RLS");
    await expect(saveAccountUsername(database({ data: null, error: null }), "u", "Max")).rejects.toThrow(/profil/);
  });
});
