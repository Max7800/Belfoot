"use client";

import { MEDIA_PROVIDERS, setMediaChoice, useMediaChoices } from "@/lib/mediaConsent";

export default function MediaPreferences() {
  const choices = useMediaChoices();
  return <section id="medias-externes" className="scroll-mt-24 rounded-2xl border border-line/15 bg-surface p-4">
    <h2 className="font-bold text-content">Préférences des médias externes</h2>
    <p className="mt-1">Choisissez quels fournisseurs peuvent charger leurs contenus sur Belfoot. Vos autorisations sont mémorisées jusqu’à 180 jours dans ce navigateur.</p>
    <ul className="mt-3 divide-y divide-line/10">
      {Object.entries(MEDIA_PROVIDERS).map(([kind, { label, purpose, privacy }]) => <li key={kind} className="flex flex-wrap items-center justify-between gap-x-4 px-1 py-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-content">
          <input type="checkbox" className="h-4 w-4 accent-accent" checked={Boolean(choices[kind])} onChange={(event) => setMediaChoice(kind, event.target.checked)} />
          {label}
          <span className="text-xs font-normal text-muted">{purpose}</span>
        </label>
        <a href={privacy} target="_blank" rel="noopener noreferrer" className="py-2 text-xs underline" aria-label={`Confidentialité · ${label}`}>Confidentialité</a>
      </li>)}
    </ul>
  </section>;
}
