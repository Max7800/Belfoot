import FootballDirectory, { directoryMetadata } from "@/components/FootballDirectory";

export const revalidate = 3600;

export function generateMetadata({ searchParams }) {
  return directoryMetadata("players", searchParams);
}

export default function PlayersPage({ searchParams }) {
  return <FootballDirectory kind="players" searchParams={searchParams} />;
}
