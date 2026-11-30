import { prisma } from "@/lib/prisma";
import { deleteObject } from "@/lib/storage";

type ChannelRef = { id: string; code: string; name: string };

type DeleteChannelOptions = {
  actorUserId: string | null;
  reason: "host_delete" | "cron_purge";
};

// Deletes a channel and everything in it, then its stored media.
//
// Matchups reference submissions with ON DELETE RESTRICT (a submission must
// not vanish from under a bracket), so the channel cascade alone fails for any
// room that ever ran a battle. They are removed first, in the same transaction.
//
// Storage goes last: objects are deleted only after the rows are gone, so a
// failed delete never leaves a room whose audio has already been destroyed.
// deleteObject swallows S3 errors; a leftover object is reaped by the media
// maintenance job.
export async function deleteChannelWithMedia(
  channel: ChannelRef,
  { actorUserId, reason }: DeleteChannelOptions,
): Promise<{ mediaObjects: number }> {
  const storageKeys = await prisma.mediaAsset
    .findMany({
      where: { submission: { channelId: channel.id } },
      select: { storageKey: true },
    })
    .then((rows) => rows.map((row) => row.storageKey));

  await prisma.$transaction(async (transaction) => {
    // Audit before the delete so the metadata is pinned to the original id.
    await transaction.auditLog.create({
      data: {
        actorUserId,
        action: "channel.delete",
        entityType: "channel",
        entityId: channel.id,
        metadata: {
          code: channel.code,
          name: channel.name,
          mediaObjects: storageKeys.length,
          reason,
        },
      },
    });
    await transaction.matchup.deleteMany({
      where: { round: { channelId: channel.id } },
    });
    await transaction.channel.delete({ where: { id: channel.id } });
  });

  // Sequential to avoid burst-throttling the storage backend.
  for (const key of storageKeys) {
    await deleteObject(key);
  }

  return { mediaObjects: storageKeys.length };
}
