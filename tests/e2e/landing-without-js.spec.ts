import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

test("the home page says what Cypher is without JavaScript", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByText("Cypher is an online rap and trap competition app."),
  ).toBeVisible();
  // Served hidden for the entrance animation; must not stay hidden.
  const animated = page.locator('[style*="opacity:0"]');
  expect(await animated.count()).toBeGreaterThan(0);
  for (const element of await animated.all()) {
    await expect(element).toHaveCSS("opacity", "1");
  }
});
