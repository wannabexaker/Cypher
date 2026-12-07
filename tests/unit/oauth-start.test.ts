import { afterEach, describe, expect, it, vi } from "vitest";

import { getProviderUrl, hasSession } from "@/lib/oauth-start";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function stubFetch(...responses: (Response | Error)[]) {
  const mock = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next || next instanceof Error) throw next ?? new Error("unexpected fetch");
    return next;
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => vi.unstubAllGlobals());

describe("getProviderUrl", () => {
  const signal = new AbortController().signal;

  it("returns the provider's page and passes where to go afterwards", async () => {
    const mock = stubFetch(
      json({ csrfToken: "t" }),
      json({ url: "https://id.twitch.tv/oauth2/authorize?client_id=x" }),
    );
    await expect(getProviderUrl("twitch", "/c/ABC234", signal)).resolves.toBe(
      "https://id.twitch.tv/oauth2/authorize?client_id=x",
    );
    expect(mock.mock.calls[1]?.[0]).toBe("/api/auth/signin/twitch");
    expect(String(mock.mock.calls[1]?.[1]?.body)).toBe(
      "csrfToken=t&callbackUrl=%2Fc%2FABC234",
    );
  });

  it("fails on a dead network, a server error, or an Auth.js error page", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    await expect(getProviderUrl("google", "/", signal)).rejects.toThrow();
    stubFetch(json({ csrfToken: "t" }), json({}, 500));
    await expect(getProviderUrl("google", "/", signal)).rejects.toThrow();
    stubFetch(
      json({ csrfToken: "t" }),
      json({ url: "https://cypher.example/login?error=Configuration" }),
    );
    await expect(getProviderUrl("google", "/", signal)).rejects.toThrow();
  });
});

describe("hasSession", () => {
  it("is true only for a real session", async () => {
    stubFetch(json({ user: { id: "1" } }));
    await expect(hasSession()).resolves.toBe(true);
    stubFetch(json(null));
    await expect(hasSession()).resolves.toBe(false);
    stubFetch(json({}, 500));
    await expect(hasSession()).resolves.toBe(false);
    stubFetch(new TypeError("Failed to fetch"));
    await expect(hasSession()).resolves.toBe(false);
  });
});
