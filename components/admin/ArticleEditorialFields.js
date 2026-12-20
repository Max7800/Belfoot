"use client";

import { BRIEF_LABELS, DEFAULT_RUBRICS, NEWS_TYPES, newsBriefLabel, newsRubric, newsType } from "@/lib/editorialTaxonomy";
import { mediaFocal, safeImageUrl } from "@/lib/articleMedia";
import HomeCarouselCover from "@/components/HomeCarouselCover";
import CategoryField from "@/components/ui/CategoryField";
import ImageField from "@/components/ui/ImageField";
import { shareImageSource } from "@/lib/articleShareImage";

const FIELD = "mt-1 block w-full rounded border border-line/15 bg-surface2 px-2 py-1.5 text-sm text-content";

function Focal({ title, value, onChange, image, fit, onFitChange }) {
  const point = value || { x: 50, y: 50 };
  return <fieldset className="space-y-2 rounded-lg border border-line/15 p-2">
    <legend className="px-1 text-sm font-bold">{title}</legend>
    {onFitChange ? <>
      <label className="block text-xs font-bold text-muted">Affichage dans le carrousel
        <select className={FIELD} value={fit || ""} onChange={(event) => onFitChange(event.target.value || null)}>
          <option value="">Automatique</option>
          <option value="contain">Image entière</option>
          <option value="cover">Remplir le cadre</option>
        </select>
      </label>
      <div className="overflow-hidden rounded-lg"><HomeCarouselCover src={image} focal={value} fit={fit} preview /></div>
      {fit !== "contain" && <p className="text-xs text-muted">Les curseurs agissent quand la photo remplit le cadre.</p>}
    </> : image && <img src={image} alt="" loading="lazy" className="aspect-[3/1] w-full rounded object-cover" style={{ objectPosition: mediaFocal(point) }} />}
    {fit !== "contain" && [["x", "Horizontal"], ["y", "Vertical"]].map(([key, label]) => <label key={key} className="flex items-center gap-2 text-xs text-muted">
      <span className="w-16">{label}</span>
      <input type="range" min={0} max={100} value={point[key]} onChange={(event) => onChange({ ...point, [key]: Number(event.target.value) })} className="min-w-0 flex-1 accent-accent" />
      <span className="w-9 text-right tabular-nums">{point[key]} %</span>
    </label>)}
    {fit !== "contain" && value && <button type="button" onClick={() => onChange(null)} className="text-xs font-bold text-accent">Cadrage par défaut</button>}
  </fieldset>;
}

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
  return <section className="space-y-3 rounded-xl border border-line/15 p-3" aria-label="Présentation de l’article">
    <label className="block text-xs font-bold text-muted">Format de l’image principale
      <select className={FIELD} value={data.coverFormat || ""} onChange={(event) => onChange("coverFormat", event.target.value)}>
        <option value="">{rubric?.id === "cafe-belfoot" ? "Automatique · bandeau Café Belfoot" : "Automatique · proportions d’origine"}</option><option value="original">Proportions d’origine</option><option value="banner">Bandeau éditorial</option><option value="standard">Image standard</option><option value="large">Grande illustration</option>
      </select>
    </label>
    <fieldset className="space-y-2 rounded-lg border border-line/15 p-2">
      <legend className="px-1 text-sm font-bold">Image de partage · Facebook / X</legend>
      <p className="text-xs text-muted">1200 × 630 px idéalement. Sans visuel dédié, la couverture est adaptée sans recadrage. Une image externe non hébergée sur Belfoot ne peut pas être adaptée automatiquement.</p>
      <ImageField value={data.shareImageUrl || ""} onChange={(value) => onChange("shareImageUrl", value)} uploadScope={uploadScope} />
      {data.shareImageUrl && !shareImageSource(data.shareImageUrl) && <p role="status" className="text-xs text-amber-400">Source non compatible avec la génération automatique : importe le fichier sur Belfoot.</p>}
      <div className="flex aspect-[1200/630] w-full max-w-md items-center justify-center overflow-hidden rounded-lg bg-[#10151d]">
        {(shareImageSource(data.shareImageUrl) ? safeImageUrl(data.shareImageUrl) : shareImageSource(entry.cover_url) ? image : null) ? <img src={shareImageSource(data.shareImageUrl) ? safeImageUrl(data.shareImageUrl) : image} alt="Aperçu du partage" className="h-full w-full object-contain" /> : <div className="p-5 font-bold text-white"><span className="block text-xs text-amber-400">BELFOOT</span>{entry.title || "Titre de l’article"}</div>}
      </div>
    </fieldset>
    {image && <>
      <div className="grid gap-2 sm:grid-cols-2">
        <Focal title="Cadrage sur l’accueil" image={image} value={data.homeFocal} onChange={(value) => onChange("homeFocal", value)}
          fit={data.homeCoverFit} onFitChange={(value) => onChange("homeCoverFit", value)} />
        <Focal title="Cadrage dans l’article" image={image} value={data.articleFocal} onChange={(value) => onChange("articleFocal", value)} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {[["coverAlt", "Texte alternatif"], ["coverCaption", "Légende"], ["coverCredit", "Crédit photographique"], ["coverSource", "Source ou lien"]].map(([key, label]) => <label key={key} className="text-xs font-bold text-muted">
          {label}<input className={FIELD} value={data[key] || ""} onChange={(event) => onChange(key, event.target.value)} />
        </label>)}
      </div>
    </>}
  </section>;
}
