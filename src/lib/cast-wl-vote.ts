import { Prisma, type VoteChoice } from "@prisma/client";
import type { NextRequest } from "next/server";

import type { ChannelIdentity } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { hashHmac } from "@/lib/hash";
import {
  enforceRateLimit,
  hashRateLimitIdentifier,
  RateLimitExceededError,
  RateLimitUnavailableError,
} from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";
import { verifyTurnstile } from "@/lib/turnstile";

const DEFAULT_VOTE_IP_CAP = 40;

export class VoteIpCapError extends Error {}
export class VoteTurnstileError extends Error {}
export class VoteFingerprintError extends Error {}
export class VoteRateLimitError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super("Vote rate limit exceeded.");
  }
}
export class VoteSecurityUnavailableError extends Error {}

function getVoteIpCap() {
  const configured = Number.parseInt(process.env.VOTE_IP_CAP ?? "", 10);
  return Number.isSafeInteger(configured) && configured > 0
    ? configured
    : DEFAULT_VOTE_IP_CAP;
}

type CastWlVoteInput = {
  request: NextRequest;
  identity: ChannelIdentity;
  membershipId: string;
  channelId: string;
  submissionId: string;
  choice: VoteChoice;
  fingerprint?: string;
  turnstileToken?: string;
  dedupeKeyForIdentity: (identityKey: string) => string;
  legacyDedupeKeysForIdentity?: (identityKey: string) => string[];
  // Battle picks: one vote per matchup, whichever track it is for. Any earlier
  // vote by this identity in the vote context locks it.
  lockAcrossSubmissions?: boolean;
  roundId?: string;
  matchupId?: string;
  trackVoteRoundId?: string; // H13: for track round voting
  contestId?: string; // H16a: stamp the owning contest when one is active
  tallyWhere?: Prisma.VoteWhereInput;
  // Runs inside the vote's transaction, only when a new vote was stored. Use
  // atomic increments: concurrent votes commit independently.
  updateAfterVote?: (
    transaction: Prisma.TransactionClient,
    vote: { choice: VoteChoice },
  ) => Promise<void>;
  auditMetadata?: Record<string, unknown>;
};

export type CastWlVoteResult = {
  created: boolean;
  locked: boolean;
  choice: VoteChoice;
  // The track the identity's vote is on (differs from the request when a
  // battle matchup was already picked).
  submissionId: string;
  winCount: number;
  lossCount: number;
  total: number;
};

async function tallyFor(
  submissionId: string,
  tallyWhere: Prisma.VoteWhereInput | undefined,
) {
  const grouped = await prisma.vote.groupBy({
    by: ["choice"],
    where: { submissionId, isValid: true, ...(tallyWhere ?? {}) },
    _count: { _all: true },
  });
  const winCount = grouped.find((group) => group.choice === "WIN")?._count._all ?? 0;
  const lossCount = grouped.find((group) => group.choice === "LOSS")?._count._all ?? 0;
  return { winCount, lossCount, total: winCount + lossCount };
}

export async function castWlVote(input: CastWlVoteInput): Promise<CastWlVoteResult> {
  const clientIp = getClientIp(input.request);
  const ipHash = hashHmac(clientIp ?? "unknown");
  const fingerprintHash = input.fingerprint ? hashHmac(input.fingerprint) : null;
  const guestToken = input.identity.guestToken;

  if (!input.identity.user && !guestToken) {
    throw new Error("A verified channel identity is required to vote.");
  }

  // The signed account/guest membership is authoritative. FingerprintJS is a
  // caller-controlled abuse signal and must never create a second identity.
  const voterIdentity = input.identity.user
    ? `u:${input.identity.user.id}`
    : `g:${guestToken}`;

  if (
    process.env.NODE_ENV === "production" &&
    !input.identity.user &&
    !fingerprintHash
  ) {
    throw new VoteFingerprintError();
  }

  try {
    const rateLimitChecks = [
      enforceRateLimit(
        "vote-ip",
        hashRateLimitIdentifier(`${input.channelId}:ip:${ipHash}`),
      ),
      enforceRateLimit(
        "vote-identity",
        hashRateLimitIdentifier(`${input.channelId}:${voterIdentity}`),
      ),
    ];
    if (fingerprintHash) {
      rateLimitChecks.push(
        enforceRateLimit(
          "vote-fingerprint",
          hashRateLimitIdentifier(
            `${input.channelId}:fingerprint:${fingerprintHash}`,
          ),
        ),
      );
    }
    await Promise.all(rateLimitChecks);
  } catch (error) {
    if (error instanceof RateLimitExceededError) {
      throw new VoteRateLimitError(error.retryAfterSeconds);
    }
    if (error instanceof RateLimitUnavailableError) {
      throw new VoteSecurityUnavailableError();
    }
    throw error;
  }

  const dedupeKey = input.dedupeKeyForIdentity(voterIdentity);
  const acceptedDedupeKeys = [
    dedupeKey,
    ...(input.legacyDedupeKeysForIdentity?.(voterIdentity) ?? []),
  ];
  const voteContextWhere: Prisma.VoteWhereInput = input.matchupId
    ? { matchupId: input.matchupId }
    : input.trackVoteRoundId
      ? { trackVoteRoundId: input.trackVoteRoundId }
      : input.contestId
        ? {
            contestId: input.contestId,
            matchupId: null,
            trackVoteRoundId: null,
          }
        : {};
  const submissionScope: Prisma.VoteWhereInput = input.lockAcrossSubmissions
    ? {}
    : { submissionId: input.submissionId };
  const existingVoteWhere: Prisma.VoteWhereInput = {
    OR: [
      { dedupeKey: { in: acceptedDedupeKeys }, ...submissionScope },
      {
        channelId: input.channelId,
        ...submissionScope,
        ...voteContextWhere,
        ...(input.identity.user
          ? { voterUserId: input.identity.user.id }
          : { cookieToken: guestToken }),
      },
    ],
  };

  const lockedResult = async (existing: {
    choice: VoteChoice;
    submissionId: string;
  }): Promise<CastWlVoteResult> => ({
    created: false,
    locked: true,
    choice: existing.choice,
    submissionId: existing.submissionId,
    ...(await tallyFor(existing.submissionId, input.tallyWhere)),
  });

  // Votes are immutable: a repeat returns the stored vote, without Turnstile.
  const priorVote = await prisma.vote.findFirst({
    where: existingVoteWhere,
    select: { choice: true, submissionId: true },
  });
  if (priorVote) return lockedResult(priorVote);

  if (
    !(await verifyTurnstile({
      token: input.turnstileToken,
      remoteIp: clientIp ?? undefined,
    }))
  ) {
    throw new VoteTurnstileError();
  }

  const userAgent = input.request.headers.get("user-agent")?.slice(0, 512) ?? null;
  const voteIpCap = getVoteIpCap();
  // The per-network cap (distinct voters) applies to one contest (or, for
  // legacy votes without one, the room): a reusable room must not lock out
  // regulars or households after a few events.
  const ipScope: Prisma.VoteWhereInput = input.contestId
    ? { contestId: input.contestId }
    : { channelId: input.channelId };
  const ipLockKey = `vote-ip:${input.contestId ?? input.channelId}:${ipHash}`;

  // READ COMMITTED: the unique dedupeKey is the final guard against double
  // votes, counters move by atomic increments, and an advisory lock keyed on
  // (contest, network) serializes only votes from the same network so the
  // cap cannot be raced. Votes from different viewers never conflict.
  try {
    await prisma.$transaction(async (transaction) => {
      // $executeRaw: the lock function returns void, which $queryRaw cannot read.
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ipLockKey}))`;

      // VOTE_IP_CAP counts people, not votes: a viewer casts one vote per
      // track (or per matchup), so counting votes would lock out a household
      // after a handful of viewers in a big contest.
      const votersFromIp = await transaction.vote.findMany({
        where: { ...ipScope, ipHash, isValid: true },
        distinct: ["voterUserId", "cookieToken"],
        select: { voterUserId: true, cookieToken: true },
      });
      const alreadyCounted = votersFromIp.some((voter) =>
        input.identity.user
          ? voter.voterUserId === input.identity.user.id
          : voter.cookieToken === guestToken,
      );
      if (!alreadyCounted && votersFromIp.length >= voteIpCap) {
        throw new VoteIpCapError();
      }

      await transaction.vote.create({
        data: {
          channelId: input.channelId,
          submissionId: input.submissionId,
          roundId: input.roundId,
          matchupId: input.matchupId,
          trackVoteRoundId: input.trackVoteRoundId,
          contestId: input.contestId,
          voterUserId: input.identity.user?.id ?? null,
          ipHash,
          fingerprintHash,
          cookieToken: input.identity.guestToken,
          userAgent,
          dedupeKey,
          choice: input.choice,
          isValid: true,
        },
      });

      if (input.updateAfterVote) {
        await input.updateAfterVote(transaction, { choice: input.choice });
      }

      await transaction.auditLog.create({
        data: {
          actorUserId: input.identity.user?.id ?? null,
          action: "vote.cast",
          entityType: "submission",
          entityId: input.submissionId,
          ipHash,
          metadata: {
            channelId: input.channelId,
            submissionId: input.submissionId,
            memberId: input.membershipId,
            choice: input.choice,
            ...(input.roundId ? { roundId: input.roundId } : {}),
            ...(input.matchupId ? { matchupId: input.matchupId } : {}),
            ...(input.trackVoteRoundId ? { trackVoteRoundId: input.trackVoteRoundId } : {}),
            ...(input.auditMetadata ?? {}),
          },
        },
      });
    });
  } catch (error) {
    // A concurrent request from the same identity won the unique dedupeKey:
    // report the vote that was stored.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const stored = await prisma.vote.findFirst({
        where: existingVoteWhere,
        select: { choice: true, submissionId: true },
      });
      if (stored) return lockedResult(stored);
    }
    throw error;
  }

  return {
    created: true,
    locked: false,
    choice: input.choice,
    submissionId: input.submissionId,
    ...(await tallyFor(input.submissionId, input.tallyWhere)),
  };
}
