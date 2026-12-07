import { getSafeRedirect } from "@/lib/redirects";

const CALLBACK_PATH = /^\/api\/auth\/callback\/[a-z0-9-]+\/?$/;

// Auth.js keeps the page to return to in this cookie (prefixed over HTTPS).
const CALLBACK_URL_COOKIES = [
  "__Secure-authjs.callback-url",
  "authjs.callback-url",
];

/** The path the visitor was heading to, or "" when unknown or unsafe. */
function returnPath(getCookie: (name: string) => string | undefined) {
  for (const name of CALLBACK_URL_COOKIES) {
    const value = getCookie(name);
    if (!value) continue;
    try {
      // Only the path is kept, so this can never lead to another site.
      const url = new URL(value, "http://localhost");
      const path = getSafeRedirect(url.pathname + url.search, "");
      return path === "/login" || path.startsWith("/login?") ? "" : path;
    } catch {
      return "";
    }
  }
  return "";
}

/**
 * Where to send a visitor whose provider (Twitch, Google) came back with an
 * error instead of a code, or null when Auth.js should handle the request.
 *
 * Pressing Cancel is `error=access_denied`. Auth.js cannot be left to it:
 * Google omits the `iss` parameter on errors, which Auth.js rejects first and
 * reports as a server configuration problem. An error response never signs
 * anyone in, so nothing is lost by answering it here.
 */
export function oauthErrorRedirect(
  url: URL,
  getCookie: (name: string) => string | undefined,
): string | null {
  if (!CALLBACK_PATH.test(url.pathname)) return null;
  const error = url.searchParams.get("error");
  if (!error) return null;

  const params = new URLSearchParams({
    error: error === "access_denied" ? "cancelled" : "OAuthCallbackError",
  });
  const next = returnPath(getCookie);
  if (next) params.set("next", next);
  return `/login?${params}`;
}

// Codes that reach /login?error=<code>, from here and from Auth.js.
const SIGN_IN_NOTICES = new Map([
  ["cancelled", "Sign-in cancelled. Try again whenever you're ready."],
  [
    "unverified-email",
    "That account's email is not verified at the provider. Verify it there, or sign in with email and password.",
  ],
  [
    "OAuthAccountNotLinked",
    "This email already belongs to a Cypher account. Sign in the way you did before.",
  ],
  ["AccessDenied", "Sign-in was refused for this account."],
]);

/** The message for a sign-in error code; unknown codes get a general one. */
export function signInNotice(code: string | string[] | undefined) {
  if (typeof code !== "string" || !code) return "";
  return (
    SIGN_IN_NOTICES.get(code) ??
    "We couldn't complete the sign-in. Please try again."
  );
}
