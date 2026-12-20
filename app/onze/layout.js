import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({ title: "Le 11 de la semaine", description: "Compose et partage ton onze, vote pour l’équipe de la semaine.", path: "/onze" });

export default function Layout({ children }) {
  return children;
}
