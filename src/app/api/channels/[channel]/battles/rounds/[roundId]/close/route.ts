import {
  ContestStatus,
  MatchupStatus,
  Prisma,
  RoundStatus,
} from "@prisma/client";
import { type NextRequest, NextResponse } from "next/server";

import { matchupScores } from "@/lib/battle-score";
import { canManageChannel, resolveChannelByParam } from "@/lib/channels";
import { bumpChannelActivity } from "@/lib/contests";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { closeBattleRoundSchema } from "@/lib/validation/battle";

export const runtime = "nodejs";

class RoundAlreadyClosedError extends Error {}

type RouteContext = {
  params: Promise<{ channel: string; roundId: string }>;
};

type Counts = {
  winCount: number;
  lossCount: number;
};

function key(matchupId: string, submissionId: string) {
  return `${matchupId}:${submissionId}`;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to close this battle round." },
      { status: 401 },
    );
  }

  const { channel: channelId, roundId } = await context.params;

  let body: unknown = {};
  try {
    const text = await request.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: "Invalid round close details." }, { status: 400 });
  }

  const parsed = closeBattleRoundSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid round close details." }, { status: 400 });
  }

  const channel = await resolveChannelByParam(prisma, channelId, {
    id: true,
    hostId: true,
    status: true,
  });
  if (!channel) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }
  if (!canManageChannel(user, channel)) {
    return NextResponse.json(
      { error: "Only the host can close a battle round." },
      { status: 403 },
    );
  }
  // H20a: channel.status no longer gates battle round closes — the channel
  // stays OPEN, "battle-ness" lives on the Contest/BattleRound. We still
  // enforce that the *round* is open below.

  const round = await prisma.battleRound.findUnique({
    where: { id: roundId },
    select: {
      id: true,
      channelId: true,
      roundNumber: true,
      status: true,
      contestId: true,
      matchups: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          status: true,
          position: true,
          submissionAId: true,
          submissionBId: true,
        },
      },
    },
  });
  if (!round || round.channelId !== channel.id) {
    return NextResponse.json({ error: "Battle round not found." }, { status: 404 });
  }
  if (round.status !== RoundStatus.VOTING_OPEN) {
    return NextResponse.json(
      { error: "Only the open battle round can be closed." },
      { status: 409 },
    );
  }

  const matchupIds = round.matchups.map((matchup) => matchup.id);
  const grouped = matchupIds.length
    ? await prisma.vote.groupBy({
        by: ["matchupId", "submissionId", "choice"],
        where: {
          channelId: channel.id,
          roundId: round.id,
          isValid: true,
          matchupId: { in: matchupIds },
        },
        _count: { _all: true },
      })
    : [];

  const countsMap = new Map<string, Counts>();
  for (const row of grouped) {
    if (!row.matchupId) continue;
    const bucket = countsMap.get(key(row.matchupId, row.submissionId)) ?? {
      winCount: 0,
      lossCount: 0,
    };
    if (row.choice === "WIN") {
      bucket.winCount = row._count._all;
    } else {
      bucket.lossCount = row._count._all;
    }
    countsMap.set(key(row.matchupId, row.submissionId), bucket);
  }

  const picks = new Map<string, string>();
  for (const winner of parsed.data.winners ?? []) {
    if (!picks.has(winner.matchupId)) {
      picks.set(winner.matchupId, winner.submissionId);
    }
  }

  const tiedMatchupIds: string[] = [];
  const decided: Array<{
    matchupId: string;
    winnerSubmissionId: string;
    loserSubmissionId: string;
  }> = [];

  for (const matchup of round.matchups) {
    if (
      matchup.status !== MatchupStatus.VOTING_OPEN ||
      !matchup.submissionBId
    ) {
      return NextResponse.json(
        { error: "Only open head-to-head matchups can be closed." },
        { status: 409 },
      );
    }

    const sideA = countsMap.get(key(matchup.id, matchup.submissionAId)) ?? {
      winCount: 0,
      lossCount: 0,
    };
    const sideB = countsMap.get(key(matchup.id, matchup.submissionBId)) ?? {
      winCount: 0,
      lossCount: 0,
    };

    const scores = matchupScores(sideA, sideB);
    const loserOf = (winnerId: string) =>
      winnerId === matchup.submissionAId
        ? (matchup.submissionBId as string)
        : matchup.submissionAId;

    if (scores.a === scores.b) {
      const picked = picks.get(matchup.id);
      if (!picked) {
        tiedMatchupIds.push(matchup.id);
        continue;
      }
      if (picked !== matchup.submissionAId && picked !== matchup.submissionBId) {
        return NextResponse.json(
          { error: "Tie winner must belong to its matchup." },
          { status: 400 },
        );
      }
      decided.push({
        matchupId: matchup.id,
        winnerSubmissionId: picked,
        loserSubmissionId: loserOf(picked),
      });
      continue;
    }

    const winnerSubmissionId =
      scores.a > scores.b ? matchup.submissionAId : matchup.submissionBId;
    decided.push({
      matchupId: matchup.id,
      winnerSubmissionId,
      loserSubmissionId: loserOf(winnerSubmissionId),
    });
  }

  if (tiedMatchupIds.length > 0) {
    return NextResponse.json(
      {
        error: "Round has tied matchups that require host picks.",
        tiedMatchupIds,
      },
      { status: 409 },
    );
  }

  const now = new Date();

  try {
    const result = await prisma.$transaction(
      async (transaction) => {
        // Claim the round: only the request that flips it from open to closed
        // goes on. A double click (or a second tab) gets a 409, never a second
        // next round or doubled standings.
        const claimed = await transaction.battleRound.updateMany({
          where: { id: round.id, status: RoundStatus.VOTING_OPEN },
          data: { status: RoundStatus.CLOSED },
        });
        if (claimed.count === 0) throw new RoundAlreadyClosedError();

        await Promise.all(
          decided.map((item) =>
            transaction.matchup.update({
              where: { id: item.matchupId },
              data: {
                winnerSubmissionId: item.winnerSubmissionId,
                status: MatchupStatus.DECIDED,
              },
            }),
          ),
        );

        // Per-mode battle standings: a matchup won or lost counts once, and a
        // loser is out in this round. The final also fixes ranks 1 and 2.
        if (round.contestId) {
          const isFinal = decided.length === 1;
          for (const item of decided) {
            await transaction.contestParticipant.updateMany({
              where: { contestId: round.contestId, submissionId: item.winnerSubmissionId },
              data: { wins: { increment: 1 }, ...(isFinal ? { rank: 1 } : {}) },
            });
            await transaction.contestParticipant.updateMany({
              where: { contestId: round.contestId, submissionId: item.loserSubmissionId },
              data: {
                losses: { increment: 1 },
                eliminatedRound: round.roundNumber,
                ...(isFinal ? { rank: 2 } : {}),
              },
            });
          }
        }

        let championSubmissionId: string | null = null;
        let completed = false;
        let nextRoundId: string | null = null;

        const winners = decided.map((item) => item.winnerSubmissionId);
        if (winners.length === 1) {
          championSubmissionId = winners[0];
          completed = true;
          // H20a: channel stays OPEN forever — no more channel.status flips
          // on bracket completion (or on contest create). The bracket's
          // outcome lives entirely on the Contest row. We still bump the
          // activity clock so the cron purge knows the room is alive.
          await transaction.channel.update({
            where: { id: channel.id },
            data: { lastActivityAt: now },
          });
          // H16a: the battle contest is over — mark it COMPLETED and stamp
          // the champion so contest reads carry the final state.
          if (round.contestId) {
            await transaction.contest.update({
              where: { id: round.contestId },
              data: {
                status: ContestStatus.COMPLETED,
                completedAt: now,
                championSubmissionId,
              },
            });
          }
        } else {
          const next = await transaction.battleRound.create({
            data: {
              channelId: channel.id,
              roundNumber: round.roundNumber + 1,
              status: RoundStatus.VOTING_OPEN,
              contestId: round.contestId,
            },
            select: { id: true },
          });
          nextRoundId = next.id;

          const nextPairs = Array.from(
            { length: winners.length / 2 },
            (_, index) => ({
              roundId: next.id,
              position: index,
              submissionAId: winners[index * 2],
              submissionBId: winners[index * 2 + 1],
              status: MatchupStatus.VOTING_OPEN,
            }),
          );
          await transaction.matchup.createMany({ data: nextPairs });
        }

        await transaction.auditLog.create({
          data: {
            actorUserId: user.id,
            action: "battle.round_close",
            entityType: "battle_round",
            entityId: round.id,
            metadata: {
              roundNumber: round.roundNumber,
              channelId: channel.id,
              winners: decided.map(({ matchupId, winnerSubmissionId }) => ({
                matchupId,
                winnerSubmissionId,
              })),
              completed,
              championSubmissionId,
              nextRoundId,
            },
          },
        });

        return {
          roundId: round.id,
          completed,
          championSubmissionId,
          nextRoundId,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    // H16a: closing a battle round (success or progression) means the room
    // is alive — bump activity outside the transaction.
    await bumpChannelActivity(prisma, channel.id);

    return NextResponse.json(result);
  } catch (error) {
    if (
      error instanceof RoundAlreadyClosedError ||
      (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034")
    ) {
      return NextResponse.json(
        { error: "This round was already closed." },
        { status: 409 },
      );
    }
    console.error("Battle round close failed", error);
    return NextResponse.json(
      { error: "Unable to close this battle round right now." },
      { status: 500 },
    );
  }
}