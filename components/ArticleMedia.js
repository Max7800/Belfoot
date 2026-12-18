"use client";

import { useState } from "react";
import { ExternalLink, Play, X } from "lucide-react";
import { isTrustedArticleImage, mediaSourceLink } from "@/lib/articleMedia";

const WIDTH = { small: "w-full max-w-[18rem]", medium: "w-full max-w-[29rem]", full: "w-full" };
const ALIGN = { left: "mr-auto", center: "mx-auto", right: "ml-auto" };

export default function ArticleMedia({ media }) {
  const [consent, setConsent] = useState(null);
  const localImage = media.kind === "image" && isTrustedArticleImage(media.original);
  const consentKey = media.embed || media.original;
  const active = localImage || consent === consentKey;
  const sourceUrl = mediaSourceLink(media.source);
  const video = media.kind === "youtube";
  const getty = media.kind === "getty";

  return <figure className={`article-media my-6 ${WIDTH[media.size]} ${ALIGN[media.align]}`}
    style={getty && media.width ? { width: `min(100%, ${media.width}px)` } : undefined}>
    {active ? media.kind === "image" ? <img src={media.original} alt={media.alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
      : <iframe key={media.embed} src={media.embed} title={media.caption || `Publication ${media.label}`} loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
        allow={getty ? undefined : "encrypted-media; picture-in-picture; fullscreen"} allowFullScreen={!getty}
        style={getty ? { aspectRatio: media.width && media.height ? `${media.width} / ${media.height}` : "4 / 3" } : undefined}
        className={`block w-full rounded-xl border border-line/15 bg-surface ${getty ? "" : video ? "aspect-video min-h-[200px]" : media.kind === "x" ? "h-[370px] sm:h-[480px]" : "h-[440px] sm:h-[580px]"}`} />
      : <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line/15 bg-surface px-4 py-6 text-center">
        <p className="text-sm text-muted">L’affichage de ce contenu permet au site d’origine de recevoir des données et d’utiliser des cookies.</p>
        <button type="button" onClick={() => setConsent(consentKey)} className="inline-flex items-center gap-2 rounded-lg border border-accent/35 px-3 py-1.5 text-sm font-bold text-content hover:bg-accent/10">
          <Play aria-hidden size={15} />{media.kind === "image" ? "Afficher l’image externe" : `Afficher sur Belfoot · ${media.label}`}
        </button>
      </div>}
    {(media.caption || media.credit || media.source) && <figcaption className="mt-2 text-sm text-muted">
      {media.caption && <span className="block">{media.caption}</span>}
      {(media.credit || media.source) && <span className="block text-xs">
        {media.credit && <>Crédit · {media.credit} </>}
        {media.source && (sourceUrl ? <a href={sourceUrl} target="_blank" rel="noopener noreferrer">Source</a> : <span>Source · {media.source}</span>)}
      </span>}
    </figcaption>}
    {!localImage && <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
      <a href={media.original} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">
        {getty ? "Voir l’original sur Getty Images" : "Voir l’original"} <ExternalLink aria-hidden size={12} />
      </a>
      {active && <button type="button" onClick={() => setConsent(null)} className="inline-flex items-center gap-1 text-muted hover:text-content"><X aria-hidden size={12} /> Masquer le média</button>}
    </div>}
  </figure>;
}
