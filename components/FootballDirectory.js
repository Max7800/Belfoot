import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import Breadcrumbs from "./Breadcrumbs";
import { buildMetadata } from "@/lib/seo";
import { loadPublicDirectory } from "@/lib/publicDirectory";

const PAGE_SIZE = 60;
const DIRECTORIES = {
  clubs: { title: "Clubs des joueurs suivis", path: "/clubs", collection: "clubs", detail: "/clubs", related: ["Tous les joueurs", "/joueurs"] },
  players: { title: "Tous les joueurs", path: "/joueurs", collection: "players", detail: "/players", related: ["Clubs des joueurs suivis", "/clubs"] },
};

function directoryPath(path, page) {
  return page > 1 ? `${path}?page=${page}` : path;
}

function pageNumber(value) {
  return typeof value === "string" && /^[1-9]\d{0,3}$/.test(value) ? Number(value) : 1;
}

export async function directoryMetadata(kind, searchParams) {
  const { title, path } = DIRECTORIES[kind];
  const page = pageNumber((await searchParams)?.page);
  return buildMetadata({ title: page > 1 ? `${title} · page ${page}` : title, description: "Retrouve les fiches des joueurs et des clubs suivis par Belfoot.", path: directoryPath(path, page) });
}

export default async function FootballDirectory({ kind, searchParams }) {
  const { title, path, detail, collection, related } = DIRECTORIES[kind];
  const params = await searchParams;
  const page = pageNumber(params?.page);
  if (page === 1 && params?.page != null) permanentRedirect(path);
  const rows = (await loadPublicDirectory())[collection];
  const last = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (page > last) notFound();
  const start = (page - 1) * PAGE_SIZE;
  const href = directoryPath(path, page);
  return <section className="mx-auto max-w-4xl">
    <Breadcrumbs trail={page > 1 ? [{ name: title, href: path }, { name: `Page ${page}`, href }] : [{ name: title, href }]} />
    <h1 className="text-3xl font-black">{title}</h1>
    <nav aria-label="Explorer Belfoot" className="my-4 flex flex-wrap gap-4 text-sm">
      <Link href={related[1]} prefetch={false} className="underline">{related[0]}</Link>
      <Link href="/belges-a-l-etranger" prefetch={false} className="underline">Belges à l’étranger</Link>
      <Link href="/competitions" prefetch={false} className="underline">Compétitions</Link>
    </nav>
    {rows.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {rows.slice(start, start + PAGE_SIZE).map(({ id, name, club }) => <li key={id} className="rounded-xl border border-line/15 bg-surface px-3 py-2">
        <Link href={`${detail}/${id}`} prefetch={false} className="block font-semibold hover:underline">{name}</Link>
        {club && <Link href={`/clubs/${club.id}`} prefetch={false} className="text-xs text-muted hover:underline">{club.name}</Link>}
      </li>)}
    </ul> : <p className="text-muted">L’annuaire est momentanément indisponible.</p>}
    {last > 1 && <nav aria-label="Pages de l’annuaire" className="mt-5 flex flex-wrap gap-4 text-sm">
      {page > 1 && <Link href={directoryPath(path, page - 1)} prefetch={false} className="underline">Page précédente</Link>}
      <span className="text-muted">{page} / {last}</span>
      {page < last && <Link href={directoryPath(path, page + 1)} prefetch={false} className="underline">Page suivante</Link>}
    </nav>}
  </section>;
}
