import Breadcrumbs from "@/components/Breadcrumbs";
import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({ title: "Belges à l’étranger : matchs, buts et statistiques", description: "Tous les footballeurs belges hors de Belgique : leur club, leurs prochains matchs, leurs buts, passes décisives et minutes de la saison.", path: "/belges-a-l-etranger" });

export default function Layout({ children }) {
  return <>
    <Breadcrumbs trail={[{ name: "Belges à l’étranger", href: "/belges-a-l-etranger" }]} />
    {children}
  </>;
}
