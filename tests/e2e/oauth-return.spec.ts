import { expect, type Page, test } from "@playwright/test";

const PROVIDER_URL = "https://provider.example.test/authorize";
const INCOMPLETE = "Sign-in wasn't completed.";

/** Stands in for Auth.js's answer and for the provider's page. */
async function fakeProvider(page: Page, opens = true) {
  await page.route("**/api/auth/signin/*", (route) =>
    route.fulfill({ json: { url: PROVIDER_URL } }),
  );
  await page.route(`${PROVIDER_URL}*`, (route) =>
    opens
      ? route.fulfill({ contentType: "text/html", body: "<h1>Provider</h1>" })
      : // 204 keeps Cypher on screen, as when a phone hands over to an app.
        route.fulfill({ status: 204 }),
  );
}

async function openLogin(page: Page) {
  await page.goto("/login?next=%2Fjoin");
  await page.waitForLoadState("networkidle");
}

async function expectReleased(page: Page) {
  for (const name of ["Continue with Twitch", "Continue with Google", "Sign in"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeEnabled();
  }
}

for (const provider of ["Twitch", "Google"]) {
  test(`going back from ${provider} without signing in frees the buttons`, async ({
    page,
  }) => {
    await fakeProvider(page);
    await openLogin(page);
    await page.getByRole("button", { name: `Continue with ${provider}` }).click();
    await expect(page.getByRole("heading", { name: "Provider" })).toBeVisible();

    await page.goBack();
    await expect(page.getByText(INCOMPLETE)).toBeVisible();
    await expectReleased(page);
  });
}

test("closing a provider window that opened over the page frees the buttons", async ({
  page,
}) => {
  await fakeProvider(page, false);
  await openLogin(page);
  const requested = page.waitForRequest(`${PROVIDER_URL}*`);
  await page.getByRole("button", { name: "Continue with Twitch" }).click();
  await requested;
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeDisabled();

  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByText(INCOMPLETE)).toBeVisible();
  await expectReleased(page);
});

test("returning after the sign-in went through continues to the destination", async ({
  page,
}) => {
  await fakeProvider(page, false);
  await openLogin(page);
  const requested = page.waitForRequest(`${PROVIDER_URL}*`);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await requested;
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { user: { id: "1" }, expires: "2099-01-01" } }),
  );
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page).toHaveURL(/\/join$/);
});

test("a provider page that never opens times out", async ({ page }) => {
  await fakeProvider(page, false);
  await openLogin(page);
  await page.getByRole("button", { name: "Continue with Twitch" }).click();
  await expect(page.getByText("This is taking too long.")).toBeVisible();
  await expectReleased(page);
});

test("a dead network shows a message instead of endless loading", async ({ page }) => {
  await openLogin(page);
  await page.route("**/api/auth/csrf", (route) => route.abort());
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByText("We couldn't start the sign-in.")).toBeVisible();
  await expectReleased(page);
});
