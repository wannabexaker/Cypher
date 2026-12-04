import { describe, expect, it } from "vitest";

import {
  guestCanJoin,
  guestCanSubmit,
  guestCanVote,
  signInUrlFor,
} from "@/lib/channel-access";
import {
  isVerifiedEmail,
  oauthSignInDecision,
  shouldMarkEmailVerified,
} from "@/lib/oauth-email";

const open = {
  requireSignIn: false,
  allowGuestVotes: true,
  allowGuestUploads: true,
  requireLoginToVote: false,
};

describe("guest access", () => {
  it("lets guests in by default, as rooms work today", () => {
    expect(guestCanJoin(open)).toBe(true);
    expect(guestCanVote(open)).toBe(true);
    expect(guestCanSubmit(open)).toBe(true);
  });

  it("signed-in only overrides every guest flag", () => {
    const locked = { ...open, requireSignIn: true };
    expect(guestCanJoin(locked)).toBe(false);
    expect(guestCanVote(locked)).toBe(false);
    expect(guestCanSubmit(locked)).toBe(false);
  });

  it("keeps the existing per-action guest switches", () => {
    expect(guestCanVote({ ...open, allowGuestVotes: false })).toBe(false);
    expect(guestCanVote({ ...open, requireLoginToVote: true })).toBe(false);
    expect(guestCanSubmit({ ...open, allowGuestUploads: false })).toBe(false);
    expect(
      guestCanJoin({ ...open, allowGuestVotes: false, allowGuestUploads: false }),
    ).toBe(false);
    expect(guestCanJoin({ ...open, allowGuestVotes: false })).toBe(true);
  });

  it("sends sign-in back to the room", () => {
    expect(signInUrlFor("ABC234")).toBe("/login?next=%2Fc%2FABC234");
  });
});

describe("OAuth email verification", () => {
  it("accepts only an explicit verified claim", () => {
    expect(isVerifiedEmail(true)).toBe(true);
    expect(isVerifiedEmail("true")).toBe(true);
    for (const claim of [false, "false", undefined, null, 1, "yes"]) {
      expect(isVerifiedEmail(claim)).toBe(false);
    }
  });
});

describe("OAuth sign-in decision", () => {
  const verified = new Date("2026-12-01T00:00:00Z");

  it("refuses an unverified provider email before anything else", () => {
    expect(
      oauthSignInDecision({
        emailVerifiedClaim: false,
        existingUser: null,
        alreadyLinked: false,
      }),
    ).toBe("/login?error=unverified-email");
  });

  it("creates a new account for a verified email", () => {
    expect(
      oauthSignInDecision({
        emailVerifiedClaim: true,
        existingUser: null,
        alreadyLinked: false,
      }),
    ).toBe(true);
  });

  it("never links to a password account whose email nobody confirmed", () => {
    expect(
      oauthSignInDecision({
        emailVerifiedClaim: true,
        existingUser: { isBanned: false, emailVerified: null },
        alreadyLinked: false,
      }),
    ).toBe("/login?error=OAuthAccountNotLinked");
  });

  it("links to an account an OAuth provider already confirmed", () => {
    expect(
      oauthSignInDecision({
        emailVerifiedClaim: true,
        existingUser: { isBanned: false, emailVerified: verified },
        alreadyLinked: false,
      }),
    ).toBe(true);
  });

  it("lets a returning provider account in, and keeps bans", () => {
    expect(
      oauthSignInDecision({
        emailVerifiedClaim: true,
        existingUser: { isBanned: false, emailVerified: null },
        alreadyLinked: true,
      }),
    ).toBe(true);
    expect(
      oauthSignInDecision({
        emailVerifiedClaim: true,
        existingUser: { isBanned: true, emailVerified: verified },
        alreadyLinked: true,
      }),
    ).toBe(false);
  });
});

describe("pre-registered email takeover chain", () => {
  // 1. The attacker registers a password account with the victim's email
  //    (no verification at sign-up). 2. Signed in, they link their own
  //    Twitch, whose verified email is theirs. 3. Later the victim signs in
  //    with Google/Twitch using the victim's address.
  const victimEmail = "victim@example.test";

  it("does not mark the squatted address verified when another email is linked", () => {
    expect(
      shouldMarkEmailVerified({
        accountEmail: victimEmail,
        profileEmail: "attacker@example.test",
        emailVerifiedClaim: true,
      }),
    ).toBe(false);
  });

  it("so the victim's OAuth sign-in is not linked into the attacker's account", () => {
    expect(
      oauthSignInDecision({
        emailVerifiedClaim: true,
        existingUser: { isBanned: false, emailVerified: null },
        alreadyLinked: false,
      }),
    ).toBe("/login?error=OAuthAccountNotLinked");
  });

  it("marks verified only for the provider's own verified, matching email", () => {
    expect(
      shouldMarkEmailVerified({
        accountEmail: victimEmail,
        profileEmail: "Victim@Example.test",
        emailVerifiedClaim: true,
      }),
    ).toBe(true);
    expect(
      shouldMarkEmailVerified({
        accountEmail: victimEmail,
        profileEmail: victimEmail,
        emailVerifiedClaim: false,
      }),
    ).toBe(false);
    expect(
      shouldMarkEmailVerified({
        accountEmail: victimEmail,
        profileEmail: undefined,
        emailVerifiedClaim: true,
      }),
    ).toBe(false);
  });
});
