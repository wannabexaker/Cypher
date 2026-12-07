import { expect, test } from "@playwright/test";

// Google's brand check reads this page, so it must work without JavaScript.
test("the privacy policy covers Google user data in the served HTML", async ({
  request,
}) => {
  const response = await request.get("/privacy");
  expect(response.status()).toBe(200);
  const html = (await response.text()).replace(/<script[\s\S]*?<\/script>/g, "");
  for (const text of [
    "Information we collect</h2>",
    "How we use your information</h2>",
    "Google user data</h2>",
    "How we share your information</h2>",
    "How we store and protect your information</h2>",
    "Data retention and deletion</h2>",
    "Data we access.",
    "How we use it.",
    "How we store and protect it.",
    "Who we share it with.",
    "How long we keep it, and how to delete it.",
  ]) {
    expect(html).toContain(text);
  }
  // Without these comments Cloudflare hides the address from crawlers.
  expect(html).toMatch(/<!--email_off--><a href="mailto:[^"]+@[^"]+"/);
});
