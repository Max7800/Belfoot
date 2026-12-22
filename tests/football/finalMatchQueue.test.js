import { describe, expect, it, vi } from "vitest";
import { drainFinalMatchBatch, drainFinalMatchQueue, finalMatchBatch, finalMatchPilotEnabled, recordFinalMatchPilot } from "@/lib/finalMatchQueue";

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
  it("accepte le palier de 400 tentatives et refuse un crédit hors plafond", async () => {
    const step = (remaining) => mock({ data: { status: "reserved", ticket: "private", remaining } }, { data: { status: "processed", changed: 1 } });
    expect(await drainFinalMatchQueue(step(399).db, enabled())).toEqual({ status: "processed", changed: 1, remaining: 399 });
    const { db, drain } = step(400);
    expect(await drainFinalMatchQueue(db, enabled())).toEqual({ status: "error" });
    expect(drain).not.toHaveBeenCalled();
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
    expect(await drainFinalMatchQueue(failed, enabled())).toEqual({ status: "error", remaining: 3 });
    expect(drain).toHaveBeenCalledTimes(1);
    expect(await drainFinalMatchQueue({ rpc() { throw new Error("private"); } }, enabled())).toEqual({ status: "error" });
  });
});

describe("bilan borné du pilote post-match", () => {
  const sample = (projection, time = NOW, pilotUntil = until) => ({
    until: pilotUntil, projection, checkedAt: new Date(time).toISOString(), elapsedMs: 125,
  });
  const merge = (settings, data) => ({
    ...settings,
    football_match_details_last: { projectionPilot: recordFinalMatchPilot(settings, data) },
  });
  it("cumule uniquement les résultats utiles sans exposer de ticket ni identifiant", () => {
    let settings = merge(active, sample({ status: "processed", remaining: 3, changed: 12, ticket: "privé", match_id: "privé" }));
    settings = merge(settings, sample({ status: "empty" }, NOW + 100));
    settings = merge(settings, sample({ status: "processed", remaining: 2, changed: 4 }, NOW + 200));
    const pilot = settings.football_match_details_last.projectionPilot;
    expect(pilot.outcomes).toEqual([
      { checkedAt: new Date(NOW).toISOString(), status: "processed", elapsedMs: 125, remaining: 3, changed: 12 },
      { checkedAt: new Date(NOW + 200).toISOString(), status: "processed", elapsedMs: 125, remaining: 2, changed: 4 },
    ]);
    expect(recordFinalMatchPilot(settings, sample(null))).toEqual(pilot);
    expect(JSON.stringify(pilot)).not.toContain("privé");
  });
  it("garde l'arrêt et l'historique si deux passages finissent dans le désordre", () => {
    let settings = merge(active, sample({ status: "deferred" }, NOW + 200));
    settings = merge(settings, sample({ status: "processed", remaining: 0, changed: 3 }, NOW + 100));
    expect(settings.football_match_details_last.projectionPilot.status).toBe("deferred");
    expect(settings.football_match_details_last.projectionPilot.outcomes).toHaveLength(1);
    expect(finalMatchPilotEnabled(settings, NOW + 300)).toBe(false);
  });
  it("une nouvelle fenêtre repart à zéro ; un ancien passage ne l'écrase pas", () => {
    const nextUntil = new Date(NOW + 7200000).toISOString();
    let settings = merge(active, sample({ status: "error", remaining: 2 }));
    settings = { ...settings, football_final_match_queue_pilot_until: nextUntil };
    settings = merge(settings, sample({ status: "processed", remaining: 3, changed: 7 }, NOW + 10, nextUntil));
    const latest = settings.football_match_details_last.projectionPilot;
    expect(latest.outcomes).toHaveLength(1);
    expect(latest.until).toBe(nextUntil);
    expect(recordFinalMatchPilot(settings, sample({ status: "error" }))).toEqual(latest);
    expect(finalMatchPilotEnabled(settings, NOW + 20)).toBe(true);
  });
  it("plafonne les traces même si des passages concurrents se chevauchent", () => {
    let settings = active;
    for (let i = 0; i < 20; i++) settings = merge(settings, sample({ status: "error" }, NOW + i));
    expect(settings.football_match_details_last.projectionPilot.outcomes).toHaveLength(12);
    expect(finalMatchPilotEnabled(settings, NOW + 30)).toBe(false);
  });
});

describe("recalcul permanent", () => {
  const permanent = { football_final_match_queue_enabled: true, football_final_match_queue_pilot_until: "permanent" };
  const after = (status, ago) => ({ ...permanent, football_match_details_last: { projectionPilot: { until: "permanent", status, remaining: 0, checkedAt: new Date(NOW - ago).toISOString() } } });
  const queue = (...outcomes) => {
    let step = 0;
    return { rpc: vi.fn((name) => ({ abortSignal: async () => {
      if (name === "queue_missed_final_match_floors") throw new Error("délai dépassé");
      if (name === "reserve_final_match_season_pilot") return { data: outcomes[step] ? { status: "reserved", ticket: "t" + step, remaining: 200 - step } : { status: "empty" } };
      return { data: outcomes[step++] };
    } })) };
  };
  const options = () => ({ enabled: true, batch: 3, deadline: Date.now() + 40000 });
  it("n'expire pas, survit à un échec et ne fait une pause que d'une heure", () => {
    expect(finalMatchPilotEnabled(permanent, NOW)).toBe(true);
    expect(finalMatchPilotEnabled({ ...permanent, football_final_match_queue_enabled: false }, NOW)).toBe(false);
    for (const status of ["processed", "retry", "empty", "busy"]) expect(finalMatchPilotEnabled(after(status, 1000), NOW)).toBe(true);
    for (const status of ["paused", "error"]) {
      expect(finalMatchPilotEnabled(after(status, 1800000), NOW)).toBe(false);
      expect(finalMatchPilotEnabled(after(status, 3600000), NOW)).toBe(true);
    }
    // Un arrêt de l'ancien pilote ne bloque pas le mode permanent.
    expect(finalMatchPilotEnabled({ ...previous("error"), football_final_match_queue_pilot_until: "permanent" }, NOW)).toBe(true);
    expect([finalMatchBatch(permanent), finalMatchBatch(active), finalMatchBatch({})]).toEqual([3, 1, 1]);
  });
  it("trois matchs au plus par passage, arrêt au premier échec, file vide sans effacer le bilan", async () => {
    const ok = { status: "processed", changed: 10 };
    expect(await drainFinalMatchBatch(queue(ok, ok, ok, ok), options())).toEqual({ status: "processed", changed: 30, matches: 3, remaining: 198 });
    expect(await drainFinalMatchBatch(queue(ok), options())).toEqual({ status: "processed", changed: 10, matches: 1, remaining: 200 });
    expect(await drainFinalMatchBatch(queue(ok, { status: "retry" }, ok), options())).toEqual({ status: "retry", changed: 10, matches: 1, remaining: 199 });
    // File vide : vérification des oublis, dont l'échec ne change pas le bilan.
    const idle = queue();
    expect(await drainFinalMatchBatch(idle, options())).toEqual({ status: "empty" });
    expect(idle.rpc.mock.calls.map(([name]) => name)).toEqual(["reserve_final_match_season_pilot", "queue_missed_final_match_floors", "verify_final_projections"]);
    expect(await drainFinalMatchBatch(queue(ok), { batch: 3 })).toBeNull();
  });
  it("s'arrête si le temps restant ne suffit plus", async () => {
    const db = queue({ status: "processed", changed: 1 });
    expect(await drainFinalMatchBatch(db, { enabled: true, batch: 3, deadline: Date.now() + 1000 })).toEqual({ status: "deferred" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
