import Breadcrumbs from "@/components/Breadcrumbs";
import OnlyAt from "@/components/OnlyAt";
import { sectionMetadata } from "@/lib/seo";

// Les sous-pages ont leur propre layout : elles ne reprennent pas cette adresse canonique.

export const metadata = sectionMetadata({ title: "Compétitions : Pro League, Challenger, Croky Cup et Europe", description: "Pro League, Challenger Pro League, Croky Cup, coupes d’Europe et sélections : classements, calendriers, résultats et buteurs.", path: "/competitions" });

export default function Layout({ children }) {
  return <>
    <OnlyAt path="/competitions"><Breadcrumbs trail={[{ name: "Compétitions", href: "/competitions" }]} /></OnlyAt>
    {children}
  </>;
}
