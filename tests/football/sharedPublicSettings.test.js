import { afterEach, describe, expect, it, vi } from "vitest";
import { invalidatePublicSettings, readPublicSettings, SITE_TEXT_KEYS } from "@/lib/sharedPublicSettings";

const database = (read, select = vi.fn()) => ({ from: vi.fn(() => ({ select: (columns) => (select(columns), { eq: () => ({ maybeSingle: read }) }) })) });
afterEach(() => { invalidatePublicSettings(); vi.useRealTimers(); });

describe("lectures publiques des réglages", () => {
  it("partage la requête simultanée et réutilise le résultat pendant un court délai", async () => {
    vi.useFakeTimers();
    const read = vi.fn(async () => ({ data: { labels: { titre: "Belfoot" }, tiles: null }, error: null }));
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
      .mockResolvedValueOnce({ data: { tiles: { version: 1 } } })
      .mockResolvedValueOnce({ data: { tiles: { version: 2 } } });
    const db = database(read);
    await expect(readPublicSettings(db)).rejects.toThrow("indisponible");
    expect((await readPublicSettings(db)).tiles.version).toBe(1);
    invalidatePublicSettings();
    expect((await readPublicSettings(db)).tiles.version).toBe(2);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("ne demande que les clés utiles, une requête par groupe", async () => {
    const select = vi.fn();
    const read = vi.fn(async () => ({ data: { rankings: { fifa: [] }, football_fifa_rankings_enabled: false } }));
    const db = database(read, select);
    const [first, second] = await Promise.all([readPublicSettings(db, ["rankings", "football_fifa_rankings_enabled"]), readPublicSettings(db, ["football_fifa_rankings_enabled", "rankings"])]);
    expect(first).toEqual({ rankings: { fifa: [] }, football_fifa_rankings_enabled: false });
    expect(second).toBe(first);
    await readPublicSettings(db);
    expect(select.mock.calls.map(([columns]) => columns)).toEqual([
      "football_fifa_rankings_enabled:data->football_fifa_rankings_enabled,rankings:data->rankings",
      [...SITE_TEXT_KEYS].sort().map((key) => `${key}:data->${key}`).join(","),
    ]);
  });
});
