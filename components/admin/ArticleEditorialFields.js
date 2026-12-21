"use client";

import { BRIEF_LABELS, DEFAULT_RUBRICS, NEWS_TYPES, newsBriefLabel, newsRubric, newsType } from "@/lib/editorialTaxonomy";
import { articleCoverFormat, safeImageUrl } from "@/lib/articleMedia";
import HomeCarouselCover from "@/components/HomeCarouselCover";
import CategoryField from "@/components/ui/CategoryField";
import ImageField from "@/components/ui/ImageField";
import { shareImageSource, SHARE_SAFE_HEIGHT, SHARE_HEIGHT } from "@/lib/articleShareImage";

const FIELD = "mt-1 block w-full rounded border border-line/15 bg-surface2 px-2 py-1.5 text-sm text-content";

export function ArticleClassificationFields({ entry, onChange, onCoverChange, rubrics = DEFAULT_RUBRICS }) {
  const rubric = newsRubric(entry, rubrics);
  const type = newsType(entry, rubric);
  function chooseRubric(id) {
    const selected = rubrics.find((option) => option.id === id);
    onChange("rubric", id);
    if (!entry.data?.contentType && selected?.defaultType) onChange("contentType", selected.defaultType);
    if (!entry.cover_url && selected?.coverUrl) onCoverChange?.(selected.coverUrl);
  }
  return <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-xs font-bold text-muted">Type de contenu
        <select className={FIELD} value={type.value} onChange={(event) => onChange("contentType", event.target.value)}>
          {NEWS_TYPES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="text-xs font-bold text-muted">Rubrique récurrente
        <select className={FIELD} value={rubric?.id || ""} onChange={(event) => chooseRubric(event.target.value)}>
          <option value="">Aucune</option>
          {rubrics.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        {rubric?.cadence && <span className="mt-1 block font-normal">{rubric.cadence}</span>}
      </label>
      {type.value === "brief" && <label className="text-xs font-bold text-muted">Pastille de la brève
        <select className={FIELD} value={newsBriefLabel(entry, type)?.value || ""} onChange={(event) => onChange("briefLabel", event.target.value)}>
          <option value="">Aucune</option>
          {BRIEF_LABELS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
    </div>;
}

export function ArticleHomeTopic({ value, onChange }) {
  return <details className="rounded-lg border border-line/15 p-3">
    <summary className="cursor-pointer text-sm font-bold">Onglet sportif de l’accueil (facultatif)</summary>
    <p className="mb-2 mt-2 text-xs text-muted">Indique un sujet comme Pro League ou Diables pour classer l’article dans cet onglet. La rubrique récurrente suffit pour les séries comme Le Café Belfoot.</p>
    <CategoryField scope="news" inputLabel="Onglet sportif" placeholder="Par exemple Pro League, Europe ou Diables Rouges" value={value} onChange={onChange} />
  </details>;
}

export default function ArticleEditorialFields({ entry, onChange, rubrics = DEFAULT_RUBRICS, uploadScope = "admin" }) {
  const data = entry.data || {};
  const rubric = newsRubric(entry, rubrics);
  const image = safeImageUrl(entry.cover_url);
  const dedicatedShare = shareImageSource(data.shareImageUrl) ? safeImageUrl(data.shareImageUrl) : null;
  const sharePreview = dedicatedShare || (shareImageSource(entry.cover_url) ? image : null);
  const coverFormat = articleCoverFormat(data.coverFormat, rubric?.id === "cafe-belfoot" ? "banner" : "original");
  return <section className="space-y-3 rounded-xl border border-line/15 p-3" aria-label="Présentation de l’article">
    <label className="block text-xs font-bold text-muted">Format de l’image principale
      <select className={FIELD} value={data.coverFormat || ""} onChange={(event) => onChange("coverFormat", event.target.value)}>
        <option value="">{rubric?.id === "cafe-belfoot" ? "Automatique · bandeau Café Belfoot" : "Automatique · proportions d’origine"}</option><option value="original">Proportions d’origine</option><option value="banner">Bandeau éditorial (2,5:1 conseillé)</option><option value="standard">Image standard</option><option value="large">Grande illustration</option>
      </select>
    </label>
    <fieldset className="space-y-2 rounded-lg border border-line/15 p-2">
      <legend className="px-1 text-sm font-bold">Image de partage · Facebook / X</legend>
      <p className="text-xs text-muted">1200 × 630 px. Sans visuel dédié, la couverture est centrée sans recadrage dans une zone sûre pour X. Une image externe non hébergée sur Belfoot ne peut pas être adaptée automatiquement.</p>
      <ImageField value={data.shareImageUrl || ""} onChange={(value) => onChange("shareImageUrl", value)} uploadScope={uploadScope} showPreview={false} />
      {data.shareImageUrl && !shareImageSource(data.shareImageUrl) && <p role="status" className="text-xs text-amber-400">Source non compatible avec la génération automatique : importe le fichier sur Belfoot.</p>}
      <div className="flex aspect-[1200/630] w-full max-w-md items-center justify-center overflow-hidden rounded-lg bg-[#10151d]">
        {sharePreview ? <img src={sharePreview} alt="Aperçu du partage" className="w-full object-contain" style={{ height: dedicatedShare ? "100%" : `${SHARE_SAFE_HEIGHT / SHARE_HEIGHT * 100}%` }} /> : <div className="p-5 font-bold text-white"><span className="block text-xs text-amber-400">BELFOOT</span>{entry.title || "Titre de l’article"}</div>}
      </div>
    </fieldset>
    {image && <>
      <div className="grid gap-2 sm:grid-cols-2">
        <fieldset className="min-w-0 space-y-2 rounded-lg border border-line/15 p-2">
          <legend className="px-1 text-sm font-bold">Accueil · image entière</legend>
          <div className="overflow-hidden rounded-lg"><HomeCarouselCover src={image} preview /></div>
          <p className="text-xs text-muted">Le cadre s’ajuste aux proportions du visuel. Pour remplir un bandeau panoramique : 1 500 × 600 px.</p>
        </fieldset>
        <fieldset className="min-w-0 space-y-2 rounded-lg border border-line/15 p-2">
          <legend className="px-1 text-sm font-bold">Article · image entière</legend>
          <img src={image} alt="" loading="lazy" decoding="async" className={`article-cover article-cover-${coverFormat} w-full rounded-lg`} />
        </fieldset>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {[["coverAlt", "Texte alternatif"], ["coverCaption", "Légende"], ["coverCredit", "Crédit photographique"], ["coverSource", "Source ou lien"]].map(([key, label]) => <label key={key} className="text-xs font-bold text-muted">
          {label}<input className={FIELD} value={data[key] || ""} onChange={(event) => onChange(key, event.target.value)} />
        </label>)}
      </div>
    </>}
  </section>;
}
