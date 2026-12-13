import { useEffect, useState } from "react";

export function useVoteClock(sessions) {
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    const boundaries = sessions.flatMap((session) => [session.opens_at, session.closes_at]);
    const next = Math.min(...boundaries.map(Date.parse).filter((time) => time > clock));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setClock(Date.now()), Math.max(0, Math.min(next - Date.now() + 50, 2147483647)));
    return () => clearTimeout(timer);
  }, [sessions, clock]);

  return clock;
}
