import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function HomePanelHeading({ id, title, href, action, icon: Icon, color = "text-accent" }) {
  return <div className="mb-3 flex min-h-8 items-center justify-between gap-2">
    <h2 id={id} className="flex min-w-0 items-center gap-2.5 text-xl font-black leading-tight sm:text-2xl">{Icon && <Icon aria-hidden className={`h-5 w-5 shrink-0 ${color}`} />}{title}</h2>
    <Link href={href} prefetch={false} className="flex min-h-10 shrink-0 items-center gap-1 text-xs font-bold text-muted hover:text-content">
      {action}<ArrowRight aria-hidden size={14} />
    </Link>
  </div>;
}
