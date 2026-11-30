import { NextResponse } from "next/server";

import { deleteChannelWithMedia } from "@/lib/channel-delete";
import { isCronAuthorized } from "@/lib/cron";
import { recordCronRun } from "@/lib/cron-runs";
import { emitOpsAlert } from "@/lib/ops-alerts";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const CRON_JOB = "purge";
const AUDIT_ENTITY_TYPE = "cron";

// H14 + H16a: retention sweep. The cron container (deploy/cron) hits this
// daily with `Authorization: Bearer <CRON_SECRET>`. Channels with no activity for 15+
// days (lastActivityAt < now - 15d) get their MinIO objects wiped first,
// then the row cascade-deletes the rest. No always-on worker — purely
// scheduled.
// H13.1: the scheduler invokes the path with a GET request (not POST), so
// the handler must be exported as GET or the daily sweep would 405.
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  }

  try {
    const now = new Date();
    // H16a: 15-day inactivity rule replaces the old purge_after stamp. Channels
    // are "alive" until no submission / vote / round activity for 15 days.
    const cutoff = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
    const due = await prisma.channel.findMany({
      where: { lastActivityAt: { lt: cutoff } },
      select: { id: true, code: true, name: true },
      // Oldest first. Failures are reported as degraded every night, and the
      // window is wide so a few rooms that keep failing cannot starve the rest.
      orderBy: { lastActivityAt: "asc" },
      take: 200, // cap per run; daily cadence + 50/run is plenty for now
    });

    const results: Array<{ id: string; code: string; mediaObjects: number }> =
      [];

    const failed: string[] = [];

    for (const channel of due) {
      try {
        const { mediaObjects } = await deleteChannelWithMedia(channel, {
          actorUserId: null,
          reason: "cron_purge",
        });
        results.push({ id: channel.id, code: channel.code, mediaObjects });
      } catch (error) {
        console.error("Cron purge failed for channel", channel.id, error);
        failed.push(channel.id);
      }
    }

    const summary = { purged: results.length, channels: results };

    // Successful runs are deliberately NOT written to the audit log: a daily
    // "ok" row is pure noise in a table meant for accountable actions. Instead
    // the run stamps the single cron_runs liveness row (updated in place), so
    // "when did purge last succeed?" is answerable without the log growing.
    // Only the channel COUNT is kept — not the names/codes of deleted rooms.
    if (failed.length > 0) {
      // A room that cannot be deleted breaks the published 15-day retention
      // promise: say so instead of reporting a clean run.
      const message = `${failed.length} channel(s) could not be purged`;
      await prisma.auditLog
        .create({
          data: {
            actorUserId: null,
            action: "cron.purge.degraded",
            entityType: AUDIT_ENTITY_TYPE,
            entityId: CRON_JOB,
            metadata: { message, failed },
          },
        })
        .catch((auditError) => {
          console.error("Failed to write cron.purge.degraded audit row", auditError);
        });
      await recordCronRun({
        job: CRON_JOB,
        status: "degraded",
        message,
        summary: { purged: results.length, failed: failed.length },
      });
      await emitOpsAlert({
        job: "cron.purge",
        status: "degraded",
        detail: { message, failed },
      });
      return NextResponse.json({ ...summary, failed: failed.length });
    }

    await recordCronRun({
      job: CRON_JOB,
      status: "ok",
      summary: { purged: results.length },
    });

    return NextResponse.json(summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error("Cron purge failed", error);

    await prisma.auditLog
      .create({
        data: {
          actorUserId: null,
          action: "cron.purge.failed",
          entityType: AUDIT_ENTITY_TYPE,
          entityId: CRON_JOB,
          metadata: { message },
        },
      })
      .catch((auditError) => {
        console.error(
          "Failed to write cron.purge.failed audit row",
          auditError,
        );
      });

    await recordCronRun({ job: CRON_JOB, status: "failed", message });

    await emitOpsAlert({
      job: "cron.purge",
      status: "failed",
      detail: { message },
    });

    return NextResponse.json(
      { error: "Cron purge failed." },
      { status: 500 },
    );
  }
}
