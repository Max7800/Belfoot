import { Clock3 } from "lucide-react";
import HomePanelHeading from "./HomePanelHeading";

export default function HomeNewsFeed({ children, error, wide = false }) {
  return (
    <section aria-labelledby="home-feed">
      <HomePanelHeading id="home-feed" icon={Clock3} color="text-violet-400" title="Le fil d’actualité" href="/actus" action="Tout voir" />
      {error ? <p className="py-2 text-sm text-muted">Les actualités sont momentanément indisponibles.</p> : (
        <ol className={`overflow-hidden rounded-2xl border border-line/10 bg-surface/60 ${wide ? "lg:grid lg:grid-cols-2" : ""}`}>
          {children}
        </ol>
      )}
    </section>
  );
}
