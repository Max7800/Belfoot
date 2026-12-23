import { publicServerClient } from "@/lib/publicServerClient";
import { loadTopicIdentity, loadTopicMetadata } from "@/lib/pageMetadataLoaders";
import Breadcrumbs from "@/components/Breadcrumbs";

export async function generateMetadata({ params }) {
  const { id } = await params;
  return loadTopicMetadata(publicServerClient(), id);
}

export default async function Layout({ children, params }) {
  const topic = await loadTopicIdentity(publicServerClient(), (await params).id);
  return <>
    {topic && <Breadcrumbs visible={false} trail={[{ name: "Le Noyau", href: "/forum" }, { name: topic.title, href: `/forum/${topic.id}` }]} />}
    {children}
  </>;
}
