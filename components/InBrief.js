import Link from "next/link";

// Résumé écrit par le serveur et liens vers les fiches voisines, en bas de page : lisible
// sans JavaScript, par un visiteur comme par un moteur ou un assistant.
export default function InBrief({ title, sentences = [], groups = [] }) {
  const shown = groups.filter(({ links }) => links?.length);
  if (!sentences.length && !shown.length) return null;
  return <section aria-labelledby="en-bref" className="mt-10 rounded-2xl border border-line/10 bg-surface/60 p-5 text-content">
    <h2 id="en-bref" className="text-base font-bold">{title}</h2>
    {sentences.length > 0 && <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{sentences.join(" ")}</p>}
    {shown.map(({ label, links }) => <p key={label} className="mt-3 text-sm leading-7 text-muted"><b className="text-content">{label} : </b>{links.map((link, index) => <span key={link.href}>{index > 0 && ", "}<Link href={link.href} prefetch={false} className="underline decoration-line/30 underline-offset-4 hover:text-content">{link.label}</Link></span>)}</p>)}
  </section>;
}
