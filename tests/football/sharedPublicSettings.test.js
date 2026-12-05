import { afterEach, describe, expect, it, vi } from "vitest";
import { invalidatePublicSettings, readPublicSettings } from "@/lib/sharedPublicSettings";

const database = (read) => ({ from: vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: read }) }) })) });
afterEach(() => { invalidatePublicSettings(); vi.useRealTimers(); });

describe("lectures publiques des réglages", () => {
  it("partage la requête simultanée et réutilise le résultat pendant un court délai", async () => {
    vi.useFakeTimers();
    const read = vi.fn(async () => ({ data: { data: { labels: { titre: "Belfoot" } } }, error: null }));
    const db = database(read);
    const [labels, tiles] = await Promise.all([readPublicSettings(db), readPublicSettings(db)]);
    expect(labels).toEqual({ labels: { titre: "Belfoot" } });
    expect(tiles).toEqual(labels);
    await readPublicSettings(db);
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_001);
    await readPublicSettings(db);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("relit après invalidation et ne conserve pas une erreur", async () => {
    const read = vi.fn().mockResolvedValueOnce({ error: new Error("indisponible") })
      .mockResolvedValueOnce({ data: { data: { tiles: { version: 1 } } } })
      .mockResolvedValueOnce({ data: { data: { tiles: { version: 2 } } } });
    const db = database(read);
    await expect(readPublicSettings(db)).rejects.toThrow("indisponible");
    expect((await readPublicSettings(db)).tiles.version).toBe(1);
    invalidatePublicSettings();
    expect((await readPublicSettings(db)).tiles.version).toBe(2);
    expect(read).toHaveBeenCalledTimes(3);
  });
});
