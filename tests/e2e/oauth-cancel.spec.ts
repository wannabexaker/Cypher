import { expect, test } from "@playwright/test";

for (const provider of ["twitch", "google"]) {
  test(`cancelling at ${provider} returns to sign-in with a calm message`, async ({
    page,
    context,
    baseURL,
  }) => {
    await context.addCookies([
      {
        name: "authjs.callback-url",
        value: encodeURIComponent(`${baseURL}/c/ABC234`),
        url: baseURL!,
      },
    ]);
    await page.goto(
      `/api/auth/callback/${provider}?error=access_denied&state=unused`,
    );
    await expect(page).toHaveURL(/\/login\?error=cancelled&next=%2Fc%2FABC234$/);
    await expect(page.getByText("Sign-in cancelled.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  });
}

test("an Auth.js failure lands on sign-in, not on a server error page", async ({
  page,
}) => {
  // A code with no sign-in in progress (or no such provider) makes Auth.js fail.
  await page.goto("/api/auth/callback/google?code=bogus&state=bogus");
  await expect(page).toHaveURL(/\/login\?error=/);
  await expect(page.getByText("We couldn't complete the sign-in.")).toBeVisible();
  await expect(page.getByText("Server error")).toHaveCount(0);
});
