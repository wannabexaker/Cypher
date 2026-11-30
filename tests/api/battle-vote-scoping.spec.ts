import { expect, test } from "@playwright/test";

import {
  cleanupChannelFixture,
  createConcurrentBattleFixture,
  prisma,
} from "../support/database";

test("battle picks are one per matchup and scoped to their contest", async ({
  request,
}) => {
  const fixture = await createConcurrentBattleFixture();
  const cookie = `cypher_guest=${fixture.guest.cookieValue}`;
  const voteUrl = `/api/channels/${fixture.channel.code}/battles/votes`;

  try {
    const winResponse = await request.post(voteUrl, {
      headers: {
        cookie,
        "x-forwarded-for": "203.0.113.31",
      },
      data: {
        matchupId: fixture.olderBattle.matchup.id,
        submissionId: fixture.submissions[0].id,
        choice: "WIN",
        fingerprint: "battle-device-a",
      },
    });
    expect(winResponse.status()).toBe(201);
    await expect(winResponse.json()).resolves.toMatchObject({
      yourChoice: "WIN",
      locked: false,
    });

    // One pick per matchup: picking the other track returns the stored pick.
    const otherPick = await request.post(voteUrl, {
      headers: {
        cookie,
        "x-forwarded-for": "203.0.113.31",
      },
      data: {
        matchupId: fixture.olderBattle.matchup.id,
        submissionId: fixture.submissions[1].id,
        choice: "WIN",
        fingerprint: "battle-device-b",
      },
    });
    expect(otherPick.status()).toBe(200);
    await expect(otherPick.json()).resolves.toMatchObject({
      submissionId: fixture.submissions[0].id,
      yourChoice: "WIN",
      locked: true,
    });

    // A battle vote is a pick: LOSS is refused.
    const lossResponse = await request.post(voteUrl, {
      headers: {
        cookie,
        "x-forwarded-for": "203.0.113.31",
      },
      data: {
        matchupId: fixture.newerBattle.matchup.id,
        submissionId: fixture.submissions[1].id,
        choice: "LOSS",
        fingerprint: "battle-device-a",
      },
    });
    expect(lossResponse.status()).toBe(400);

    // The newer battle is a separate contest: a pick there is accepted.
    const newerPick = await request.post(voteUrl, {
      headers: {
        cookie,
        "x-forwarded-for": "203.0.113.31",
      },
      data: {
        matchupId: fixture.newerBattle.matchup.id,
        submissionId: fixture.submissions[1].id,
        choice: "WIN",
        fingerprint: "battle-device-a",
      },
    });
    expect(newerPick.status()).toBe(201);

    const votes = await prisma.vote.findMany({
      where: {
        matchupId: fixture.olderBattle.matchup.id,
        cookieToken: fixture.guest.guestToken,
      },
    });
    expect(votes).toHaveLength(1);
    expect(votes[0].contestId).toBe(fixture.olderBattle.contest.id);
    expect(votes[0].submissionId).toBe(fixture.submissions[0].id);
  } finally {
    await cleanupChannelFixture(fixture.channel.id, fixture.host.id);
  }
});
