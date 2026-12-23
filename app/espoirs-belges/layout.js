import Breadcrumbs from "@/components/Breadcrumbs";
import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({
  title: "Espoirs belges : les jeunes joueurs à suivre",
  description: "Le onze de la relève, les joueurs en forme et tous les Belges de 23 ans et moins : minutes, buts, passes et sélections U21, U19, U18 et U17.",
  path: "/espoirs-belges",
});
export default function Layout({ children }) {
  return <>
    <Breadcrumbs trail={[{ name: "Espoirs belges", href: "/espoirs-belges" }]} />
    {children}
  </>;
}
