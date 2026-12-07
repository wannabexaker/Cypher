"use client";

import { ArrowRight, LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import { signIn } from "next-auth/react";
import { useState } from "react";

import {
  hasOAuthProvider,
  OAuthButtons,
  type OAuthProviderFlags,
} from "@/components/auth/OAuthButtons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitWith } from "@/lib/form-submit";

type LoginFormProps = {
  providers: OAuthProviderFlags;
  redirectTo?: string;
  notice?: string;
};

const genericError = "We could not sign you in with those details.";

export function LoginForm({
  providers,
  redirectTo = "/dashboard",
  notice = "",
}: LoginFormProps) {
  const [error, setError] = useState("");
  // Why an earlier attempt brought the visitor back here; gone on a new try.
  const [returnNotice, setReturnNotice] = useState(notice);
  const [pendingProvider, setPendingProvider] = useState<
    "credentials" | "oauth" | null
  >(null);

  async function handleCredentials(formData: FormData) {
    setError("");
    setReturnNotice("");
    setPendingProvider("credentials");

    try {
      const result = await signIn("credentials", {
        email: String(formData.get("email") ?? ""),
        password: String(formData.get("password") ?? ""),
        redirect: false,
        redirectTo,
      });

      if (!result.ok || result.error) {
        setError(genericError);
        setPendingProvider(null);
        return;
      }

      window.location.assign(result.url ?? redirectTo);
    } catch {
      setError("We couldn't reach Cypher. Check your connection and try again.");
      setPendingProvider(null);
    }
  }

  return (
    <>
      <div>
        <p className="font-mono text-[0.6875rem] font-bold tracking-[0.18em] text-cyan uppercase">
          Host access
        </p>
        <h2 className="mt-2 text-2xl font-bold text-foreground">Sign in to Cypher</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Return to your host workspace and keep the room ready.
        </p>
      </div>

      {returnNotice && (
        <p
          role="status"
          className="mt-6 rounded-md border border-border bg-elevated/70 px-4 py-3 text-sm leading-6 text-foreground"
        >
          {returnNotice}
        </p>
      )}

      <form onSubmit={submitWith(handleCredentials)} className="mt-7 space-y-5">
        <div>
          <label
            htmlFor="email"
            className="mb-2 block text-sm font-bold text-foreground"
          >
            Email
          </label>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              className="pl-11"
              placeholder="host@cypher.local"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-2 block text-sm font-bold text-foreground"
          >
            Password
          </label>
          <div className="relative">
            <LockKeyhole
              className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              maxLength={128}
              className="pl-11"
              placeholder="At least 8 characters"
            />
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-md border border-magenta/40 bg-magenta/10 px-4 py-3 text-sm text-foreground"
          >
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="gradient"
          size="lg"
          className="w-full"
          disabled={pendingProvider !== null}
        >
          {pendingProvider === "credentials" ? (
            <LoaderCircle className="motion-safe:animate-spin" />
          ) : (
            <ArrowRight />
          )}
          Sign in
        </Button>
      </form>

      {hasOAuthProvider(providers) && (
        <>
          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            OR
            <span className="h-px flex-1 bg-border" />
          </div>
          <OAuthButtons
            providers={providers}
            redirectTo={redirectTo}
            disabled={pendingProvider !== null}
            onStart={() => {
              setError("");
              setReturnNotice("");
              setPendingProvider("oauth");
            }}
            onStop={() => setPendingProvider(null)}
          />
        </>
      )}

      <p className="mt-7 text-center text-sm text-muted-foreground">
        New host?{" "}
        <a
          href={`/register?next=${encodeURIComponent(redirectTo)}`}
          className="inline-flex min-h-11 items-center font-bold text-primary-glow transition-colors hover:text-cyan"
        >
          Create your account
        </a>
      </p>
    </>
  );
}
