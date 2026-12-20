import { publicServerClient } from "@/lib/publicServerClient";
import { loadPublicDirectory } from "@/lib/publicDirectory";
import { SITEMAP_SECTIONS, readSitemapSection, sitemapUrlsetXml, xmlResponse } from "@/lib/sitemaps";

export const dynamic = "force-static";
export const revalidate = 3600;

export function generateStaticParams() {
  return SITEMAP_SECTIONS.map((section) => ({ file: `${section}.xml` }));
}

export const dynamicParams = false;

export async function GET(_request, { params }) {
  const { file } = await params;
  const section = SITEMAP_SECTIONS.find((candidate) => file === `${candidate}.xml`);
  if (!section) return new Response("Sitemap introuvable", { status: 404 });
  const rows = await readSitemapSection(section, { db: publicServerClient(), loadDirectory: loadPublicDirectory });
  return xmlResponse(sitemapUrlsetXml(rows));
}
