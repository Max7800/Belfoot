import { describe, expect, it, vi } from "vitest";
import { drainFinalMatchQueue } from "@/lib/finalMatchQueue";

describe("consommateur borné des projections post-match", () => {
  const mock = (outcome) => {
    const abortSignal = vi.fn(async () => outcome);
    const db = { rpc: vi.fn(() => ({ abortSignal })) };
    return { db, abortSignal };
  };
  it("désactivé ou temps insuffisant : aucun RPC", async () => {
    const { db } = mock({ data: { status: "processed", changed: 1 } });
    expect(await drainFinalMatchQueue(db)).toBeNull();
    expect(await drainFinalMatchQueue(db, { enabled: true, deadline: Date.now() + 2000 })).toEqual({ status: "deferred" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("un seul RPC, signal d'expiration, résultat limité aux données techniques", async () => {
    const { db, abortSignal } = mock({ data: { status: "processed", changed: 15, match_id: "private" } });
    expect(await drainFinalMatchQueue(db, { enabled: true, deadline: Date.now() + 10000 })).toEqual({ status: "processed", changed: 15 });
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith("drain_final_match_season_queue");
    expect(abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
  });
  it.each(["empty","busy","retry"])("ne boucle pas sur l'état %s", async (status) => {
    const { db } = mock({ data: { status, error: "private" } });
    expect(await drainFinalMatchQueue(db, { enabled: true, deadline: Date.now() + 10000 })).toEqual({ status });
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("erreur réseau ou SQL isolée sans remonter de données confidentielles", async () => {
    const { db } = mock({ error: { message: "private" } });
    const options = { enabled: true, deadline: Date.now() + 10000 };
    expect(await drainFinalMatchQueue(db, options)).toEqual({ status: "error" });
    expect(await drainFinalMatchQueue({ rpc() { throw new Error("private"); } }, options)).toEqual({ status: "error" });
  });
});
