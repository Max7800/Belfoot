import { sectionMetadata } from "@/lib/seo";
import siteConfig from "@/config/site";

export const metadata = {
  ...sectionMetadata({ title: "Recherche", description: "Rechercher une compétition, un club, un joueur ou un article sur Belfoot." }),
  robots: { index: false, follow: Boolean(siteConfig.seo?.indexable) },
};

export default function Layout({ children }) {
  return children;
}
