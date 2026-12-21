import { describe, expect, it, vi } from "vitest";
import { drainFinalMatchQueue, finalMatchPilotEnabled } from "@/lib/finalMatchQueue";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const until = new Date(NOW + 3600000).toISOString();
const active = { football_final_match_queue_enabled: true, football_final_match_queue_pilot_until: until };
const previous = (status, remaining, ago = 0) => ({ ...active, football_match_details_last: { projectionPilot: { until, status, remaining, checkedAt: new Date(NOW - ago).toISOString() } } });

describe("politique du pilote post-match", () => {
  it("fermé par défaut et à l'expiration", () => {
    expect(finalMatchPilotEnabled({}, NOW)).toBe(false);
    expect(finalMatchPilotEnabled({ football_final_match_queue_enabled: true }, NOW)).toBe(false);
    expect(finalMatchPilotEnabled(active, NOW)).toBe(true);
    expect(finalMatchPilotEnabled(active, NOW + 3600000)).toBe(false);
  });
  it.each(["error", "retry", "paused"])("arrête le pilote après %s", status => {
    expect(finalMatchPilotEnabled(previous(status, 2), NOW)).toBe(false);
  });
  it("ne recommence ni après le dernier crédit ni immédiatement si la file est vide", () => {
    expect(finalMatchPilotEnabled(previous("processed", 0), NOW)).toBe(false);
    expect(finalMatchPilotEnabled(previous("processed", 1), NOW)).toBe(true);
    expect(finalMatchPilotEnabled(previous("empty", undefined, 1800000), NOW)).toBe(false);
    expect(finalMatchPilotEnabled(previous("empty", undefined, 3600000), NOW)).toBe(true);
    expect(finalMatchPilotEnabled({ ...previous("error"), football_final_match_queue_pilot_until: new Date(NOW + 7200000).toISOString() }, NOW)).toBe(true);
  });
});

describe("consommateur borné des projections post-match", () => {
  const mock = (reservation, outcome) => {
    const reserve = vi.fn(async () => reservation);
    const drain = vi.fn(async () => outcome);
    const db = { rpc: vi.fn(name => ({ abortSignal: name === "reserve_final_match_season_pilot" ? reserve : drain })) };
    return { db, reserve, drain };
  };
  const enabled = () => ({ enabled: true, deadline: Date.now() + 20000 });
  const ticket = { data: { status: "reserved", ticket: "private", remaining: 3 } };
  it("désactivé ou temps insuffisant : aucun RPC", async () => {
    const { db } = mock(ticket);
    expect(await drainFinalMatchQueue(db)).toBeNull();
    expect(await drainFinalMatchQueue(db, { enabled: true, deadline: Date.now() + 2000 })).toEqual({ status: "deferred" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("réserve un crédit puis recalcule une seule fois, sans exposer de ticket ou identifiant", async () => {
    const { db, reserve, drain } = mock(ticket, { data: { status: "processed", changed: 15, match_id: "private" } });
    expect(await drainFinalMatchQueue(db, enabled())).toEqual({ status: "processed", changed: 15, remaining: 3 });
    expect(db.rpc.mock.calls).toEqual([["reserve_final_match_season_pilot"], ["drain_final_match_season_pilot", { ticket: "private" }]]);
    expect(reserve).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(drain).toHaveBeenCalledWith(expect.any(AbortSignal));
  });
  it.each(["empty","busy","paused"])("aucune seconde RPC sur l'état %s", async (status) => {
    const { db } = mock({ data: { status } });
    expect(await drainFinalMatchQueue(db, enabled())).toEqual({ status });
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("jamais de rejeu sur échec SQL ou réseau", async () => {
    const { db } = mock(ticket, { data: { status: "retry", error: "private" } });
    expect(await drainFinalMatchQueue(db, enabled())).toEqual({ status: "retry", remaining: 3 });
    expect(db.rpc).toHaveBeenCalledTimes(2);
    const { db: failed, drain } = mock(ticket, { error: { message: "private" } });
    expect(await drainFinalMatchQueue(failed, enabled())).toEqual({ status: "error" });
    expect(drain).toHaveBeenCalledTimes(1);
    expect(await drainFinalMatchQueue({ rpc() { throw new Error("private"); } }, enabled())).toEqual({ status: "error" });
  });
});
