import Breadcrumbs from "@/components/Breadcrumbs";
import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({ title: "Classements du foot belge", description: "Les classements à jour de la Pro League, de la Challenger Pro League et des coupes d’Europe : points, matchs joués, buts et forme.", path: "/classement" });

export default function Layout({ children }) {
  return <>
    <Breadcrumbs trail={[{ name: "Classements", href: "/classement" }]} />
    {children}
  </>;
}
