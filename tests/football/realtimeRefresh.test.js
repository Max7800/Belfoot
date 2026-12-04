import { afterEach, describe, expect, it, vi } from "vitest";
import { createRealtimeRefresh } from "@/lib/realtimeRefresh";

afterEach(() => vi.useRealTimers());

describe("rafales de mises à jour en direct", () => {
  it("regroupe les notifications, puis applique un intervalle minimal", async () => {
    vi.useFakeTimers();
    const refresh = vi.fn(async () => {});
    const scheduler = createRealtimeRefresh(refresh, { delayMs: 1000, minIntervalMs: 5000 });
    for (let i = 0; i < 300; i++) scheduler.schedule();
    await vi.advanceTimersByTimeAsync(1000);
    expect(refresh).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 100; i++) scheduler.schedule();
    await vi.advanceTimersByTimeAsync(4999);
    expect(refresh).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(refresh).toHaveBeenCalledTimes(2);
    scheduler.stop();
  });

  it("n'exécute pas deux lectures en même temps et annule le rappel à la fermeture", async () => {
    vi.useFakeTimers();
    let finish;
    const refresh = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    const scheduler = createRealtimeRefresh(refresh, { delayMs: 10, minIntervalMs: 50 });
    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(10);
    scheduler.schedule();
    await vi.advanceTimersByTimeAsync(500);
    expect(refresh).toHaveBeenCalledTimes(1);
    finish();
    await Promise.resolve();
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(100);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
