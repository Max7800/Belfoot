// Côté navigateur : la première réponse « base fermée » (402, 540) prévient le bandeau de
// maintenance. Rien n'est demandé en plus, ni à Supabase ni à Vercel.
export const CLOSED_EVENT = "belfoot:base-fermee";
let closed = false;
export const databaseClosed = () => closed;

export async function watchedFetch(input, init) {
  const response = await fetch(input, init);
  if (typeof window !== "undefined" && !closed && (response.status === 402 || response.status === 540)) {
    closed = true;
    window.dispatchEvent(new Event(CLOSED_EVENT));
  }
  return response;
}
