import { expect, test } from "@playwright/test";

import {
  cleanupChannelFixture,
  createConcurrentBattleFixture,
  prisma,
} from "../support/database";

test("a signed-in only room refuses every guest action", async ({ request }) => {
  const fixture = await createConcurrentBattleFixture();
  const code = fixture.channel.code;
  // The fixture's guest joined before the switch: a member, but locked out.
  const cookie = `cypher_guest=${fixture.guest.cookieValue}`;
  const headers = { cookie, "x-forwarded-for": "203.0.113.41" };
  const signInUrl = `/login?next=%2Fc%2F${code}`;

  try {
    await prisma.channel.update({
      where: { id: fixture.channel.id },
      data: { requireSignIn: true },
    });

    const join = await request.post(`/api/channels/${code}/join`, {
      headers: { "x-forwarded-for": "203.0.113.42" },
      data: { displayName: "New Guest", participation: "JUDGE" },
    });
    expect(join.status()).toBe(401);
    await expect(join.json()).resolves.toMatchObject({ signInUrl });

    const battleVote = await request.post(
      `/api/channels/${code}/battles/votes`,
      {
        headers,
        data: {
          matchupId: fixture.olderBattle.matchup.id,
          submissionId: fixture.submissions[0].id,
          choice: "WIN",
          fingerprint: "locked-device",
        },
      },
    );
    expect(battleVote.status()).toBe(401);
    await expect(battleVote.json()).resolves.toMatchObject({ signInUrl });

    const vote = await request.post(`/api/channels/${code}/votes`, {
      headers,
      data: {
        submissionId: fixture.submissions[0].id,
        choice: "WIN",
        fingerprint: "locked-device",
      },
    });
    expect(vote.status()).toBe(401);
    await expect(vote.json()).resolves.toMatchObject({ signInUrl });

    const submission = await request.post(
      `/api/channels/${code}/submissions`,
      {
        headers,
        data: {
          artistName: "Locked Guest",
          trackTitle: "Locked Track",
          sourceType: "EMBED",
          externalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        },
      },
    );
    expect(submission.status()).toBe(401);
    await expect(submission.json()).resolves.toMatchObject({ signInUrl });

    await expect(
      prisma.vote.count({ where: { channelId: fixture.channel.id } }),
    ).resolves.toBe(0);

    // Switching it off restores guest voting for the same member.
    await prisma.channel.update({
      where: { id: fixture.channel.id },
      data: { requireSignIn: false },
    });
    const reopened = await request.post(
      `/api/channels/${code}/battles/votes`,
      {
        headers,
        data: {
          matchupId: fixture.olderBattle.matchup.id,
          submissionId: fixture.submissions[0].id,
          choice: "WIN",
          fingerprint: "locked-device",
        },
      },
    );
    expect(reopened.status()).toBe(201);
  } finally {
    await cleanupChannelFixture(fixture.channel.id, fixture.host.id);
  }
});
