"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CLOSED_EVENT, databaseClosed } from "@/lib/databaseClosed";

const subscribe = (notify) => { window.addEventListener(CLOSED_EVENT, notify); return () => window.removeEventListener(CLOSED_EVENT, notify); };

export default function MaintenanceNotice() {
  const closed = useSyncExternalStore(subscribe, databaseClosed, () => false);
  if (!closed) return null;
  return <p role="status" className="border-b border-amber-300/30 bg-amber-300/10 px-4 py-3 text-center text-sm text-content">
    Scores, classements et statistiques en pause quelques jours. <Link href="/actus" prefetch={false} className="font-bold underline underline-offset-4">Les articles restent à lire.</Link>
  </p>;
}
