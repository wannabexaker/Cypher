/**
 * An OAuth profile's `email_verified` claim, read strictly. OIDC says boolean,
 * a few providers send the string "true"; anything else (missing, false, a
 * typo) counts as unverified.
 */
export function isVerifiedEmail(claim: unknown) {
  return claim === true || claim === "true";
}

/**
 * Whether an OAuth sign-in (Twitch, Google) may go ahead. `true` lets Auth.js
 * sign in, create the account, or link it by email; a string is the page to
 * send the visitor to instead; `false` is a plain refusal.
 *
 * - The provider must vouch for the email, or anyone could add an unverified
 *   address at the provider and take over the matching Cypher account.
 * - Cypher does not verify emails at sign-up, so a password account with this
 *   address may belong to someone else. Linking is allowed only to accounts
 *   whose email an OAuth provider already confirmed (`emailVerified`).
 */
export function oauthSignInDecision(input: {
  emailVerifiedClaim: unknown;
  existingUser: { isBanned: boolean; emailVerified: Date | null } | null;
  alreadyLinked: boolean;
}): true | false | string {
  if (!isVerifiedEmail(input.emailVerifiedClaim)) {
    return "/login?error=unverified-email";
  }
  const { existingUser } = input;
  if (!existingUser) return true;
  if (existingUser.isBanned) return false;
  if (input.alreadyLinked) return true;
  if (!existingUser.emailVerified) return "/login?error=OAuthAccountNotLinked";
  return true;
}

/**
 * Whether an OAuth sign-in proves the signed-in account's email. Only when
 * the provider verified its email AND that email is the account's own.
 * Auth.js links a provider to whoever is signed in at the time, so the
 * account's address may be one its holder never proved (Cypher does not
 * verify emails at sign-up); marking it verified would later let the real
 * owner's OAuth sign-in be linked into that account.
 */
export function shouldMarkEmailVerified(input: {
  accountEmail: string | null | undefined;
  profileEmail: unknown;
  emailVerifiedClaim: unknown;
}) {
  if (!isVerifiedEmail(input.emailVerifiedClaim)) return false;
  if (typeof input.profileEmail !== "string" || !input.accountEmail) {
    return false;
  }
  return (
    input.profileEmail.trim().toLowerCase() ===
    input.accountEmail.trim().toLowerCase()
  );
}
