import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function HomePanelHeading({ id, title, href, action }) {
  return <div className="mb-2.5 flex min-h-8 items-center justify-between gap-2">
    <h2 id={id} className="min-w-0 text-xl font-black leading-tight tracking-tight sm:text-2xl">{title}</h2>
    <Link href={href} prefetch={false} className="flex shrink-0 items-center gap-1 text-xs font-bold text-muted hover:text-content">
      {action}<ArrowRight aria-hidden size={14} />
    </Link>
  </div>;
}
