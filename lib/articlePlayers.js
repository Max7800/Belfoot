import { unstable_cache } from "next/cache";
import { publicServerClient } from "./publicServerClient";
import { readAll } from "./readAll";

// Liens automatiques des articles vers les fiches des joueurs cités.
//
// Les fiches n'ont souvent que l'initiale (« N. Raskin ») : « Nicolas Raskin » y mène
// seulement si, parmi TOUS les joueurs actifs de la base, un seul a ce nom et une
// initiale ou un prénom compatible, et s'il est suivi. Au moindre doute, pas de lien
// (deux « I. Cisse », « R. Garcia »…). Le nom de famille seul ne suffit jamais.
const normalize = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[øØ]/g, "o").replace(/[łŁ]/g, "l").replace(/[đĐ]/g, "d").replace(/ß/g, "ss").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const firstName = (value) => normalize(value).replaceAll(" ", "-");

// Clé « initiale + nom » → [[prénom ou initiale, identifiant si suivi]].
export function buildPlayerIndex(rows = []) {
  const all = new Map();
  for (const { id, name, tracked } of rows) {
    const [first, ...rest] = String(name || "").trim().split(/\s+/);
    const given = firstName(first); const family = normalize(rest.join(" "));
    if (!given || !family) continue;
    const key = `${given[0]} ${family}`;
    if (!all.has(key)) all.set(key, []);
    all.get(key).push([given, tracked ? id : null]);
  }
  return Object.fromEntries([...all].filter(([, players]) => players.some(([, id]) => id)));
}

function findPlayer(index, first, family) {
  const given = firstName(first);
  const players = Object.hasOwn(index, `${given[0]} ${normalize(family)}`) ? index[`${given[0]} ${normalize(family)}`] : [];
  const compatible = players.filter(([name]) => name.length === 1 || name === given);
  return compatible.length === 1 ? compatible[0][1] : null;
}

const WORD = "\\p{Lu}[\\p{L}\\p{M}’'-]*";
const PARTICLE = "(?:[Dd]e|[Vv]an|[Dd]en|[Dd]er|Le|La|El|Al|von|[Dd]os|[Dd]a)";
const NAME = new RegExp(`(?<![\\p{L}\\p{N}-])(${WORD})(\\s+)((?:${PARTICLE}\\s+)*${WORD}(?:\\s+${WORD})?)`, "gu");
// Jamais dans un titre, un lien, une légende ou du code.
const SKIPPED = new Set(["a", "h1", "h2", "h3", "h4", "figcaption", "code", "pre"]);

function linkText(text, index, done) {
  let result = ""; let position = 0; let match;
  NAME.lastIndex = 0;
  while ((match = NAME.exec(text))) {
    const [, first, space, family] = match;
    const words = family.split(/(\s+)/);
    let found = null;
    // Du nom le plus long au plus court : « Van der Heyden Junior », puis « Van der Heyden ».
    for (let size = words.length; size > 0 && !found; size -= 2) {
      const candidate = words.slice(0, size).join("");
      const id = first.length > 2 ? findPlayer(index, first, candidate) : null;
      if (id) found = { id, label: first + space + candidate };
    }
    if (!found) { NAME.lastIndex = match.index + first.length; continue; }
    const end = match.index + found.label.length;
    NAME.lastIndex = end;
    if (done.has(found.id)) continue;
    done.add(found.id);
    result += `${text.slice(position, match.index)}<a href="/players/${found.id}" class="player-link">${found.label}</a>`;
    position = end;
  }
  return result + text.slice(position);
}

// html : déjà assaini. Un seul lien par joueur, à sa première mention.
export function linkArticlePlayers(html, index) {
  if (!html || !index) return html || "";
  const done = new Set([...html.matchAll(/href="[^"]*\/players\/([0-9a-f-]{36})/gi)].map(([, id]) => id.toLowerCase()));
  let skipped = 0;
  return html.split(/(<[^>]+>)/).map((part) => {
    const tag = /^<(\/?)([a-z0-9]+)/i.exec(part);
    if (tag) {
      if (SKIPPED.has(tag[2].toLowerCase())) skipped = Math.max(0, skipped + (tag[1] ? -1 : 1));
      return part;
    }
    return skipped || !part.trim() ? part : linkText(part, index, done);
  }).join("");
}

// Noms relus une fois par jour : une fiche ne change presque jamais de nom.
const cachedIndex = unstable_cache(async () => {
  const db = publicServerClient();
  if (!db) throw new Error("Base non configurée");
  const { data, error } = await readAll(() => db.from("players").select("id,name,tracked").eq("active", true).is("duplicate_of", null));
  if (error) throw error;
  return buildPlayerIndex(data);
}, ["article-player-index-v2"], { revalidate: 86400 });

// Sans index, l'article s'affiche simplement sans liens automatiques.
export function loadArticlePlayerIndex() {
  return cachedIndex().catch(() => null);
}
