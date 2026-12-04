// Regroupe les événements d'une rafale et garde au plus une lecture en cours.
export function createRealtimeRefresh(refresh, { delayMs = 1000, minIntervalMs = 5000 } = {}) {
  let timer = null;
  let running = false;
  let pending = false;
  let stopped = false;
  let lastStarted = -Infinity;

  function schedule() {
    if (stopped) return;
    pending = true;
    if (running || timer !== null) return;
    const delay = Math.max(delayMs, lastStarted + minIntervalMs - Date.now());
    timer = setTimeout(async () => {
      timer = null;
      if (stopped) return;
      pending = false;
      running = true;
      lastStarted = Date.now();
      try { await refresh(); } catch { /* La prochaine notification permettra un nouvel essai. */ }
      finally {
        running = false;
        if (pending && !stopped) schedule();
      }
    }, delay);
  }
  function stop() {
    stopped = true;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    pending = false;
  }
  return { schedule, stop };
}
