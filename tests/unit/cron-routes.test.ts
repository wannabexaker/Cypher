import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    channel: { findMany: vi.fn() },
    mediaAsset: { findMany: vi.fn(), deleteMany: vi.fn() },
    auditLog: { create: vi.fn() },
    cronRun: { upsert: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/storage", () => ({
  deleteObject: vi.fn(),
  listStorageObjectsPage: vi.fn(),
}));

vi.mock("@/lib/ops-alerts", () => ({
  emitOpsAlert: vi.fn(async () => {}),
}));

import { prisma } from "@/lib/prisma";
import { deleteObject, listStorageObjectsPage } from "@/lib/storage";
import { emitOpsAlert } from "@/lib/ops-alerts";
import { GET as purgeGet } from "@/app/api/cron/purge/route";
import { GET as maintenanceGet } from "@/app/api/cron/media-maintenance/route";

const CRON_SECRET = "unit-test-cron-secret";

function authorized() {
  return new Request("https://cypher.test/api/cron/purge", {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
  });
}

function unauthorized() {
  return new Request("https://cypher.test/api/cron/purge");
}

const auditCreate = prisma.auditLog.create as unknown as ReturnType<typeof vi.fn>;
const cronRunUpsert = prisma.cronRun.upsert as unknown as ReturnType<typeof vi.fn>;
const channelFindMany = prisma.channel.findMany as unknown as ReturnType<typeof vi.fn>;
const mediaFindMany = prisma.mediaAsset.findMany as unknown as ReturnType<typeof vi.fn>;
const mediaDeleteMany = prisma.mediaAsset.deleteMany as unknown as ReturnType<typeof vi.fn>;
const listPageMock = listStorageObjectsPage as unknown as ReturnType<typeof vi.fn>;
const deleteObjectMock = deleteObject as unknown as ReturnType<typeof vi.fn>;
const emitAlertMock = emitOpsAlert as unknown as ReturnType<typeof vi.fn>;
const transactionMock = prisma.$transaction as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", CRON_SECRET);
  auditCreate.mockReset().mockResolvedValue({});
  channelFindMany.mockReset();
  mediaFindMany.mockReset();
  mediaDeleteMany.mockReset();
  listPageMock.mockReset();
  deleteObjectMock.mockReset();
  emitAlertMock.mockReset().mockResolvedValue(undefined);
  transactionMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/cron/purge", () => {
  it("rejects unauthorized calls with 401", async () => {
    const response = await purgeGet(unauthorized());
    expect(response.status).toBe(401);
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it("writes no audit row on the happy path", async () => {
    channelFindMany.mockResolvedValue([]);

    const response = await purgeGet(authorized());
    expect(response.status).toBe(200);

    // Successful runs are intentionally not persisted — the audit log records
    // only failures, so a daily "ok" row never accumulates as noise.
    expect(auditCreate).not.toHaveBeenCalled();
    expect(emitAlertMock).not.toHaveBeenCalled();

    // ...but the single liveness row is stamped so the run is still provable.
    expect(cronRunUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { job: "purge" },
        update: expect.objectContaining({ lastStatus: "ok" }),
      }),
    );
  });

  it("deletes a room's matchups before the room, then its media", async () => {
    const order: string[] = [];
    channelFindMany.mockResolvedValue([{ id: "c1", code: "ABC123", name: "Room" }]);
    mediaFindMany.mockResolvedValue([{ storageKey: "media/final/a.mp3" }]);
    deleteObjectMock.mockImplementation(async () => {
      order.push("storage");
      return true;
    });
    transactionMock.mockImplementation(async (callback) =>
      callback({
        auditLog: { create: vi.fn(async () => order.push("audit")) },
        matchup: { deleteMany: vi.fn(async () => order.push("matchups")) },
        channel: { delete: vi.fn(async () => order.push("channel")) },
      }),
    );

    const response = await purgeGet(authorized());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ purged: 1 });
    expect(order).toEqual(["audit", "matchups", "channel", "storage"]);
    expect(channelFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { lastActivityAt: "asc" } }),
    );
  });

  it("reports degraded, keeps the media and alerts when a room cannot be deleted", async () => {
    channelFindMany.mockResolvedValue([{ id: "c1", code: "ABC123", name: "Room" }]);
    mediaFindMany.mockResolvedValue([{ storageKey: "media/final/a.mp3" }]);
    transactionMock.mockRejectedValue(new Error("foreign key violation"));

    const response = await purgeGet(authorized());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ purged: 0, failed: 1 });
    expect(deleteObjectMock).not.toHaveBeenCalled();
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "cron.purge.degraded" }),
      }),
    );
    expect(cronRunUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ lastStatus: "degraded" }),
      }),
    );
    expect(emitAlertMock).toHaveBeenCalledWith(
      expect.objectContaining({ job: "cron.purge", status: "degraded" }),
    );
  });

  it("writes cron.purge.failed and returns 500 on unhandled errors", async () => {
    channelFindMany.mockRejectedValue(new Error("db exploded"));

    const response = await purgeGet(authorized());
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toEqual({ error: "Cron purge failed." });

    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "cron.purge.failed",
          entityType: "cron",
          entityId: "purge",
          metadata: expect.objectContaining({ message: "db exploded" }),
        }),
      }),
    );
    expect(emitAlertMock).toHaveBeenCalledWith(
      expect.objectContaining({ job: "cron.purge", status: "failed" }),
    );
  });
});

describe("GET /api/cron/media-maintenance", () => {
  function authMaint() {
    return new Request("https://cypher.test/api/cron/media-maintenance", {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    });
  }

  it("rejects unauthorized calls with 401", async () => {
    const response = await maintenanceGet(
      new Request("https://cypher.test/api/cron/media-maintenance"),
    );
    expect(response.status).toBe(401);
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it("writes no audit row when the run has no failures", async () => {
    mediaFindMany.mockResolvedValue([]);
    listPageMock.mockResolvedValue({
      objects: [],
      nextContinuationToken: undefined,
    });

    const response = await maintenanceGet(authMaint());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.degraded).toBeUndefined();
    expect(body.deletionFailures).toBe(0);
    expect(body.inventoryComplete).toBe(true);

    // Clean runs are intentionally not persisted — only degraded runs and
    // failures reach the audit log.
    expect(auditCreate).not.toHaveBeenCalled();
    expect(emitAlertMock).not.toHaveBeenCalled();

    // ...but the single liveness row is stamped so the run is still provable.
    expect(cronRunUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { job: "media-maintenance" },
        update: expect.objectContaining({ lastStatus: "ok" }),
      }),
    );
  });

  it("returns 200 degraded and writes an audit row when inventory fails", async () => {
    mediaFindMany.mockResolvedValue([]);
    listPageMock.mockRejectedValue(new Error("bucket down"));

    const response = await maintenanceGet(authMaint());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.degraded).toBe(true);
    expect(body.inventoryComplete).toBe(false);

    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "cron.media_maintenance.degraded",
          entityType: "cron",
          entityId: "media-maintenance",
        }),
      }),
    );
    expect(emitAlertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        job: "cron.media_maintenance",
        status: "degraded",
      }),
    );
  });

  it("writes cron.media_maintenance.failed and returns 500 on unhandled errors", async () => {
    mediaFindMany.mockRejectedValue(new Error("db offline"));

    const response = await maintenanceGet(authMaint());
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toEqual({ error: "Cron media-maintenance failed." });

    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "cron.media_maintenance.failed",
          entityType: "cron",
          entityId: "media-maintenance",
          metadata: expect.objectContaining({ message: "db offline" }),
        }),
      }),
    );
    expect(emitAlertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        job: "cron.media_maintenance",
        status: "failed",
      }),
    );
  });
});
