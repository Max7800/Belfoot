import { supabase } from "@/lib/supabaseClient";
import { competitionHref } from "@/lib/competitionLinks";
import { COMPETITION_SCOPE_BY_KEY, resolveCompetitionScope } from "@/lib/competitionScopes";
import { matchesQuery } from "@/lib/textMatch";
import { fullPlayerName } from "@/lib/officialNames";

// Provider de recherche du module football. Alimente la recherche unifiée
// via le même contrat que le socle : { key, types, search(query) }.
//
// Compétitions : seulement les compétitions VISIBLES (une page masquée n'est pas
// une page publique), comparées sans accents (« conference » → « Conférence
// League ») sur le nom, le titre du bandeau et le slug ; lien canonique ou par
// identifiant pour les homonymes (competitionHref).
const COMPETITION_LIMIT = 10;

export function matchingCompetitions(competitions = [], query = "") {
  if (!query?.trim()) return [];
  const visible = competitions.filter((competition) => competition.public_visible !== false);
  return visible
    // Le slug compte aussi : « jupiler » trouve la Pro League (/competitions/jupiler-pro-league).
    .filter((competition) => matchesQuery([competition.name, competition.header_title, String(competition.slug || "").replace(/-/g, " ")], query))
    .slice(0, COMPETITION_LIMIT)
    .map((competition) => ({
      id: competition.id,
      type: "competition",
      typeLabel: "Compétitions",
      title: competition.header_title?.trim() || competition.name,
      subtitle: COMPETITION_SCOPE_BY_KEY[resolveCompetitionScope(competition)]?.label || null,
      url: competitionHref(competition, competitions),
    }))
    .filter((result) => result.url);
}

// Chaque mot dans le nom ou le prénom : « Joaquin Seys », « seys » et « J. Seys » trouvent
// la même fiche. La ponctuation est retirée, elle a un sens pour le filtre de la base.
export function playerSearch(db, query) {
  const words = query.replace(/[^\p{L}\p{N}'’-]+/gu, " ").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const search = words.reduce((request, word) => request.or(`name.ilike.%${word}%,first_name.ilike.%${word}%`), db.from("players").select("id,name,first_name").is("duplicate_of", null));
  return words.length ? search.order("tracked", { ascending: false, nullsFirst: false }).limit(10) : Promise.resolve({ data: [] });
}

const footballSearch = {
  key: "football",
  types: [{ key: "competition", label: "Compétitions" }, { key: "club", label: "Clubs" }, { key: "player", label: "Joueurs" }],
  async search(query, { locale } = {}) {  // locale acceptée (contrat), réservée
    if (!query?.trim()) return [];
    const q = `%${query}%`;
    const [{ data: competitions }, { data: clubs }, { data: players }] = await Promise.all([
      // Peu de lignes (quelques dizaines) : filtrées ici, sans accents.
      supabase.from("competitions").select("id,name,slug,header_title,public_visible,competition_scope"),
      supabase.from("clubs").select("id,name").ilike("name", q).limit(10),
      playerSearch(supabase, query),
    ]);
    return [
      ...matchingCompetitions(competitions || [], query),
      ...(clubs || []).map((c) => ({ id: c.id, type: "club", typeLabel: "Clubs", title: c.name, url: `/clubs/${c.id}` })),
      ...(players || []).map((p) => ({ id: p.id, type: "player", typeLabel: "Joueurs", title: fullPlayerName(p), url: `/players/${p.id}` })),
    ];
  },
};
export default footballSearch;
