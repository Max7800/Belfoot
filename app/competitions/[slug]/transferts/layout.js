import { publicServerClient } from "@/lib/publicServerClient";
import { loadCompetitionTransfersMetadata } from "@/lib/pageMetadataLoaders";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  return loadCompetitionTransfersMetadata(publicServerClient(), slug);
}

export default function Layout({ children }) {
  return children;
}
