import Link from "next/link";
import StructuredData from "./StructuredData";
import { absoluteUrl } from "@/lib/siteUrl";

// `visible={false}` : la page montre déjà son propre chemin, seuls les moteurs lisent celui-ci.
export default function Breadcrumbs({ trail, className = "", visible = true }) {
  const steps = [{ name: "Accueil", href: "/" }, ...trail];
  return <>
    {visible && <nav aria-label="Fil d’Ariane" className={`mb-4 text-xs leading-5 text-muted ${className}`}>
      <ol className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {steps.map(({ name, href }, index) => <li key={href} className="inline-flex min-w-0 items-baseline gap-2">
          {index > 0 && <span aria-hidden>›</span>}
          {index + 1 === steps.length
            ? <span aria-current="page" className="font-semibold text-content [overflow-wrap:anywhere]">{name}</span>
            : <Link href={href} prefetch={false} className="underline-offset-4 hover:text-content hover:underline">{name}</Link>}
        </li>)}
      </ol>
    </nav>}
    <StructuredData value={{
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: steps.map(({ name, href }, index) => ({
        "@type": "ListItem", position: index + 1, name, item: absoluteUrl(href),
      })),
    }} />
  </>;
}
