import FootballDirectory, { directoryMetadata } from "@/components/FootballDirectory";

export const revalidate = 3600;

export function generateMetadata({ searchParams }) {
  return directoryMetadata("clubs", searchParams);
}

export default function ClubsPage({ searchParams }) {
  return <FootballDirectory kind="clubs" searchParams={searchParams} />;
}
