"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Play, X } from "lucide-react";
import { isTrustedArticleImage, mediaSourceLink } from "@/lib/articleMedia";
import { MEDIA_PROVIDERS, setMediaChoice, useMediaChoices } from "@/lib/mediaConsent";

const WIDTH = { small: "w-full max-w-[18rem]", medium: "w-full max-w-[29rem]", full: "w-full" };
const ALIGN = { left: "mr-auto", center: "mx-auto", right: "ml-auto" };

export default function ArticleMedia({ media }) {
  const [consent, setConsent] = useState(null);
  const choices = useMediaChoices();
  const provider = MEDIA_PROVIDERS[media.kind];
  const localImage = media.kind === "image" && isTrustedArticleImage(media.original);
  const active = localImage || (provider ? Boolean(choices[media.kind]) : consent === media.original);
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
      : provider ? <details className="text-sm">
        <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-lg border border-line/20 bg-surface px-3 font-semibold text-content hover:border-line/40 hover:bg-surface2 [&::-webkit-details-marker]:hidden">
          <Play aria-hidden size={14} /> Afficher · {provider.label}
        </summary>
        <div className="mt-2 max-w-lg rounded-xl border border-line/15 bg-surface px-3 py-2.5">
          <p className="text-sm text-muted">Le lecteur {provider.label} reçoit votre adresse IP et peut utiliser des cookies et d’autres traceurs. Ce choix s’applique à tous ses médias sur Belfoot dans ce navigateur.</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button type="button" onClick={() => setMediaChoice(media.kind, true)} className="min-h-11 rounded-lg border border-line/20 px-3 font-bold text-content hover:border-line/40 hover:bg-surface2">Autoriser {provider.label}</button>
            <Link prefetch={false} href="/confidentialite#medias-externes" className="article-meta-link py-2 text-xs">Gérer les préférences</Link>
          </div>
        </div>
      </details> : <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setConsent(media.original)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line/20 bg-surface px-3 text-sm font-semibold text-content hover:border-line/40 hover:bg-surface2">
          <Play aria-hidden size={14} /> Afficher l’image externe
        </button>
        <span className="text-xs text-muted">Le site d’origine reçoit votre adresse IP.</span>
      </div>}
    {(media.caption || media.credit || media.source) && <figcaption className="mt-2 text-sm text-muted">
      {media.caption && <span className="block">{media.caption}</span>}
      {(media.credit || media.source) && <span className="block text-xs">
        {media.credit && <>Crédit · {media.credit} </>}
        {media.source && (sourceUrl ? <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="article-meta-link">Source</a> : <span>Source · {media.source}</span>)}
      </span>}
    </figcaption>}
    {!localImage && !getty && <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
      <a href={media.original} target="_blank" rel="noopener noreferrer" className="article-meta-link inline-flex items-center gap-1 text-xs">
        Voir l’original <ExternalLink aria-hidden size={12} />
      </a>
      {active && !provider && <button type="button" onClick={() => setConsent(null)} className="inline-flex items-center gap-1 text-muted hover:text-content"><X aria-hidden size={12} /> Masquer le média</button>}
    </div>}
  </figure>;
}
