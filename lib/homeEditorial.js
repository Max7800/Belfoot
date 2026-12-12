import { splitHomeNews } from "./newsEditorial";

const DAY = 86400000;

function articleTopics(article) {
  return [article.category, article.title, ...(Array.isArray(article.data?.tags) ? article.data.tags : [])]
    .filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function homeEditorialSelection(items, context) {
  const { news, brief } = splitHomeNews(items);
  if (!context?.now || context.live) return { news, brief };
  const ranking = (article) => {
    const age = context.now - Date.parse(article.published_at || "");
    if (!(age >= 0 && age <= 3 * DAY)) return 0;
    const topic = articleTopics(article);
    if (context.international && /diables|selection belge|equipe nationale/.test(topic)) return 3;
    if (context.monday && /recap|bilan|belges a l.etranger/.test(topic)) return 2;
    if (context.results && age <= DAY && /recap|bilan|resultats|a chaud/.test(topic)) return 2;
    if (context.quiet && /la releve|dossier|espoirs/.test(topic)) return 1;
    return 0;
  };
  return { news: [...news].sort((a, b) => ranking(b) - ranking(a)), brief };
}
