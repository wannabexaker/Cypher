import { describe, expect, it } from "vitest";

import { oauthErrorRedirect, signInNotice } from "@/lib/oauth-callback";

const at = (path: string) => new URL(path, "https://cypher.example");
const noCookie = () => undefined;
const returnTo = (value: string) => (name: string) =>
  name === "__Secure-authjs.callback-url" ? value : undefined;

describe("OAuth error callback", () => {
  it.each(["twitch", "google"])("treats Cancel at %s as cancelled", (provider) => {
    expect(
      oauthErrorRedirect(
        at(`/api/auth/callback/${provider}?error=access_denied&state=x`),
        noCookie,
      ),
    ).toBe("/login?error=cancelled");
  });

  it("gives any other provider error the general code, never its own text", () => {
    expect(
      oauthErrorRedirect(
        at("/api/auth/callback/google?error=server_error&error_description=secret"),
        noCookie,
      ),
    ).toBe("/login?error=OAuthCallbackError");
  });

  it("leaves successful callbacks and other auth routes to Auth.js", () => {
    for (const path of [
      "/api/auth/callback/google?code=abc&state=x",
      "/api/auth/session?error=access_denied",
      "/api/auth/signin?error=access_denied",
    ]) {
      expect(oauthErrorRedirect(at(path), noCookie)).toBeNull();
    }
  });

  it("keeps the room the visitor came from, as a local path only", () => {
    const cancel = at("/api/auth/callback/twitch?error=access_denied");
    expect(
      oauthErrorRedirect(cancel, returnTo("https://cypher.example/c/ABC234")),
    ).toBe("/login?error=cancelled&next=%2Fc%2FABC234");
    expect(
      oauthErrorRedirect(cancel, returnTo("https://evil.example/c/ABC234")),
    ).toBe("/login?error=cancelled&next=%2Fc%2FABC234");
    for (const unsafe of [
      "https://cypher.example//evil.example",
      "https://cypher.example/login?error=cancelled",
      "http://[",
    ]) {
      expect(oauthErrorRedirect(cancel, returnTo(unsafe))).toBe(
        "/login?error=cancelled",
      );
    }
  });
});

describe("sign-in notice", () => {
  it("is calm on cancel, general for unknown codes, and absent without one", () => {
    expect(signInNotice("cancelled")).toMatch(/^Sign-in cancelled/);
    const general = signInNotice("Configuration");
    expect(general).toBe("We couldn't complete the sign-in. Please try again.");
    for (const code of ["OAuthCallbackError", "CallbackRouteError", "toString"]) {
      expect(signInNotice(code)).toBe(general);
    }
    expect(signInNotice(undefined)).toBe("");
    expect(signInNotice(["a", "b"])).toBe("");
  });
});
