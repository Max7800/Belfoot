import { publicServerClient } from "@/lib/publicServerClient";
import { loadForumCategory, loadForumCategoryMetadata } from "@/lib/pageMetadataLoaders";
import Breadcrumbs from "@/components/Breadcrumbs";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  return loadForumCategoryMetadata(publicServerClient(), slug);
}

export default async function Layout({ children, params }) {
  const category = await loadForumCategory(publicServerClient(), (await params).slug);
  return <>
    {category && <Breadcrumbs visible={false} trail={[{ name: "Le Noyau", href: "/forum" }, { name: category.name, href: `/forum/c/${encodeURIComponent(category.slug)}` }]} />}
    {children}
  </>;
}
