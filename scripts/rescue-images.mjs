// Avant chaque compilation : copie les images des articles de secours dans public/secours,
// pour qu'elles s'affichent même si le stockage Supabase est fermé. Source fermée : on
// reprend la copie déjà en ligne. Un échec ne bloque jamais la mise en ligne.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const STORAGE = /https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/media\/[A-Za-z0-9/_-]+\/([A-Za-z0-9_-]+\.(?:webp|jpe?g|png|gif|avif))/g;
const LIVE = "https://belfoot.com/secours/";
const MAX_BYTES = 3_000_000;

export function rescueImages(text) {
  return new Map([...text.matchAll(STORAGE)].map(([url, name]) => [name, url]));
}

async function download(url, fetchImpl) {
  try {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok || !/^image\//.test(response.headers.get("content-type") || "")) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length && bytes.length <= MAX_BYTES ? bytes : null;
  } catch { return null; }
}

export async function copyRescueImages(text, { fetchImpl = fetch, save }) {
  const queue = [...rescueImages(text)];
  const missing = []; let copied = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const [name, url] = queue.shift();
      const bytes = await download(url, fetchImpl) || await download(LIVE + name, fetchImpl);
      if (bytes) { await save(name, bytes); copied++; } else missing.push(name);
    }
  }));
  return { copied, missing };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await mkdir("public/secours", { recursive: true });
    const { copied, missing } = await copyRescueImages(await readFile("data/secours/articles.json", "utf8"), { save: (name, bytes) => writeFile(`public/secours/${name}`, bytes) });
    console.log(`Images de secours : ${copied} copiées, ${missing.length} manquantes.`);
  } catch (error) { console.warn("Images de secours non copiées :", error?.message || error); }
}
