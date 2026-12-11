import { describe, expect, it } from "vitest";
import { createFakeSupabase } from "../helpers/fakeSupabase";
import { removeReportedPost, resolveReport } from "@/lib/adminReports";

const report = { id: "r1", status: "open", target_type: "forum_post", target_id: "p1" };
const seed = () => createFakeSupabase({ reports: [report], forum_posts: [{ id: "p1", deleted_at: null }] });

describe("traitement des signalements", () => {
  it("ne clôture le signalement qu'après suppression confirmée", async () => {
    const db = seed();
    await removeReportedPost(db, report, new Date("2026-12-11T12:00:00Z"));
    expect(db.rows("forum_posts")[0].deleted_at).toBe("2026-12-11T12:00:00.000Z");
    expect(db.rows("reports")[0].status).toBe("resolved");
  });
  it("garde le signalement ouvert si le message n'a pas été modifié", async () => {
    const db = seed(); db.rows("forum_posts").length = 0;
    await expect(removeReportedPost(db, report)).rejects.toThrow(/Aucune ligne modifiée/);
    expect(db.rows("reports")[0].status).toBe("open");
  });
  it("signale clairement une clôture échouée après suppression effective", async () => {
    const db = seed(); db.rows("reports")[0].status = "dismissed";
    await expect(removeReportedPost(db, report)).rejects.toThrow(/message a été supprimé.*signalement n'a pas été clôturé/);
    expect(db.rows("forum_posts")[0].deleted_at).toBeTruthy();
    expect(db.rows("reports")[0].status).toBe("dismissed");
  });
  it("refuse les actions inconnues et les signalements déjà traités", async () => {
    const db = seed();
    await expect(resolveReport(db, report, "unexpected")).rejects.toThrow(/invalide/);
    await resolveReport(db, report, "dismissed");
    await expect(resolveReport(db, report, "resolved")).rejects.toThrow(/Aucune ligne modifiée/);
    expect(db.rows("reports")[0].status).toBe("dismissed");
  });
});
