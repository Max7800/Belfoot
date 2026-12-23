import Link from "next/link";

// Premier affichage d'une fiche (components/FirstPaint.js), à la taille de son en-tête.
export default function PageIntro({ image, round = false, title, facts, links = [], text }) {
  return <section aria-busy="true" className="min-h-52 rounded-3xl border border-line/10 bg-gradient-to-br from-surface via-surface2/80 to-bg p-5 text-content sm:p-7">
    <div className="flex items-center gap-4">
      {image && <img src={image} alt="" className={round ? "h-24 w-24 shrink-0 rounded-3xl object-cover sm:h-28 sm:w-28" : "h-16 w-16 shrink-0 object-contain sm:h-20 sm:w-20"} />}
      <div className="min-w-0"><h1 className="break-words text-3xl font-black leading-[1.05] sm:text-4xl">{title}</h1>{facts && <p className="mt-1.5 text-sm font-bold text-muted">{facts}</p>}</div>
    </div>
    {links.length > 0 && <p className="mt-4 flex flex-wrap gap-2 text-sm">{links.map(({ href, label }) => <Link key={href} href={href} prefetch={false} className="inline-flex min-h-10 items-center rounded-xl border border-line/10 bg-bg/50 px-3 font-bold">{label}</Link>)}</p>}
    <p className="mt-3 text-sm leading-6 text-muted">{text}</p>
  </section>;
}
