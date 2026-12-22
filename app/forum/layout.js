import { sectionMetadata } from "@/lib/seo";

// Les sous-pages ont leur propre layout : elles ne reprennent pas cette adresse canonique.

export const metadata = sectionMetadata({ title: "Le Noyau", description: "Le forum de Belfoot : débats sur le foot belge, les Diables et les Belges à l’étranger.", path: "/forum" });

export default function Layout({ children }) {
  return children;
}
