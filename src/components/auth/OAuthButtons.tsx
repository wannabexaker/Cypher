"use client";

import { LoaderCircle } from "lucide-react";

import { useOAuthSignIn } from "@/components/auth/useOAuthSignIn";
import { Button } from "@/components/ui/button";

export type OAuthProviderFlags = {
  twitch: boolean;
  google: boolean;
};

type Provider = keyof OAuthProviderFlags;

export function hasOAuthProvider(providers: OAuthProviderFlags) {
  return providers.twitch || providers.google;
}

function TwitchMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path
        fill="currentColor"
        d="M4.3 3 3 6.4v13.1h4.5V22h2.6l2.5-2.5h3.6l4.9-4.9V3H4.3Zm15 10.8-2.8 2.8h-4.5l-2.4 2.4v-2.4H5.8V4.7h13.5v9.1Zm-2.8-5.7v4.9h-1.7V8.1h1.7Zm-4.5 0v4.9h-1.7V8.1H12Z"
      />
    </svg>
  );
}

function GoogleMark() {
  return (
    <span
      className="flex size-5 items-center justify-center rounded-full border border-border font-mono text-xs font-bold"
      aria-hidden="true"
    >
      G
    </span>
  );
}

/**
 * "Continue with Twitch / Google". Each button renders only when the server
 * has that provider's keys, so a missing AUTH_TWITCH_ID just hides Twitch.
 */
export function OAuthButtons({
  providers,
  redirectTo,
  disabled = false,
  onStart,
  onStop,
}: {
  providers: OAuthProviderFlags;
  redirectTo: string;
  disabled?: boolean;
  onStart?: () => void;
  /** The sign-in ended without leaving the page for good. */
  onStop?: () => void;
}) {
  const { pending, message, start } = useOAuthSignIn<Provider>({
    redirectTo,
    onStart,
    onStop,
  });

  const busy = disabled || pending !== null;

  return (
    <div className="flex flex-col gap-3">
      {message && (
        <p
          role="status"
          className="rounded-md border border-border bg-elevated/70 px-4 py-3 text-sm leading-6 text-foreground"
        >
          {message}
        </p>
      )}
      {providers.twitch && (
        <Button
          type="button"
          size="lg"
          className="w-full bg-[#9146FF] text-white hover:bg-[#7c3aed]"
          disabled={busy}
          onClick={() => void start("twitch")}
        >
          {pending === "twitch" ? (
            <LoaderCircle className="motion-safe:animate-spin" />
          ) : (
            <TwitchMark />
          )}
          Continue with Twitch
        </Button>
      )}
      {providers.google && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={() => void start("google")}
        >
          {pending === "google" ? (
            <LoaderCircle className="motion-safe:animate-spin" />
          ) : (
            <GoogleMark />
          )}
          Continue with Google
        </Button>
      )}
    </div>
  );
}
