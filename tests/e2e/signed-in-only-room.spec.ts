import { expect, test } from "@playwright/test";

import {
  cleanupChannelFixture,
  cleanupRegisteredHost,
  createLeaderboardFixture,
  createPasswordUser,
  E2E_PASSWORD,
  prisma,
} from "../support/database";

test("a signed-in only room asks guests to sign in, then joins with an editable name", async ({
  page,
}) => {
  const fixture = await createLeaderboardFixture();
  const viewer = await createPasswordUser();
  await prisma.channel.update({
    where: { id: fixture.channel.id },
    data: { requireSignIn: true },
  });

  try {
    await page.goto(`/c/${fixture.channel.code}`);
    await expect(
      page.getByRole("heading", { name: "This room is for signed-in users" }),
    ).toBeVisible();
    // No OAuth keys in the test env: only the email path shows.
    await expect(page.getByRole("button", { name: /Continue with/ })).toHaveCount(0);
    await expect(page.getByLabel("Display name")).toHaveCount(0);

    await page.getByRole("link", { name: "Sign in with email" }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fc%2F/);
    // Let the client form hydrate, or a cold dev compile submits it natively.
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Email", { exact: true }).fill(viewer.email);
    await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/c/${fixture.channel.code}$`));

    await page.waitForLoadState("networkidle");
    const name = page.getByLabel("Display name");
    await expect(name).toHaveValue(viewer.displayName ?? "");
    await name.fill("Night Shift");
    await page.getByRole("button", { name: /Judge/ }).click();
    await page.getByRole("button", { name: "Join channel" }).click();
    await expect(page.getByText("You're in", { exact: false })).toBeVisible();

    await expect(
      prisma.channelMember.findFirst({
        where: { channelId: fixture.channel.id, userId: viewer.id },
        select: { displayName: true, participation: true },
      }),
    ).resolves.toEqual({ displayName: "Night Shift", participation: "JUDGE" });
  } finally {
    await cleanupChannelFixture(fixture.channel.id, fixture.host.id);
    await cleanupRegisteredHost(viewer.email);
  }
});
