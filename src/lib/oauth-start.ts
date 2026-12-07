/** How long a sign-in may take to reach the provider's page. */
export const OAUTH_START_TIMEOUT_MS = 15_000;

const SESSION_CHECK_TIMEOUT_MS = 5_000;

export const OAUTH_MESSAGES = {
  incomplete: "Sign-in wasn't completed. Try again whenever you're ready.",
  timeout: "This is taking too long. Please try again.",
  failed: "We couldn't start the sign-in. Check your connection and try again.",
} as const;

/**
 * Asks Auth.js for the provider's sign-in URL. Used instead of next-auth's
 * `signIn`, which cannot be aborted and, when the network is down, sends the
 * browser to a dead page instead of reporting the failure.
 */
export async function getProviderUrl(
  provider: string,
  redirectTo: string,
  signal: AbortSignal,
): Promise<string> {
  const csrf = await fetch("/api/auth/csrf", { signal });
  if (!csrf.ok) throw new Error(`CSRF request failed: ${csrf.status}`);
  const { csrfToken } = (await csrf.json()) as { csrfToken: string };

  const response = await fetch(`/api/auth/signin/${provider}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Auth-Return-Redirect": "1",
    },
    body: new URLSearchParams({ csrfToken, callbackUrl: redirectTo }),
    signal,
  });
  if (!response.ok) throw new Error(`Sign-in request failed: ${response.status}`);

  const { url } = (await response.json()) as { url?: string };
  // On failure Auth.js answers 200 with its own error page as the URL.
  if (!url || new URL(url, "http://localhost").searchParams.has("error")) {
    throw new Error("Auth.js could not start the sign-in");
  }
  return url;
}

/** Whether the visitor has a session now; any failure counts as no. */
export async function hasSession(): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/session", {
      cache: "no-store",
      signal: AbortSignal.timeout(SESSION_CHECK_TIMEOUT_MS),
    });
    if (!response.ok) return false;
    const session = (await response.json()) as { user?: unknown } | null;
    return Boolean(session?.user);
  } catch {
    return false;
  }
}
