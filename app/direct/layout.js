import Breadcrumbs from "@/components/Breadcrumbs";
import { sectionMetadata } from "@/lib/seo";

export const metadata = sectionMetadata({ title: "Scores en direct du foot belge", description: "Les scores en direct des clubs belges, des Diables Rouges et des compétitions suivies par Belfoot, avec buteurs et cartons.", path: "/direct" });

export default function Layout({ children }) {
  return <>
    <Breadcrumbs trail={[{ name: "Scores en direct", href: "/direct" }]} />
    {children}
  </>;
}
