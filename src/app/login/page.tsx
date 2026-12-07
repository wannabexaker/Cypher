import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { oauthProviders } from "@/auth";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { signInNotice } from "@/lib/oauth-callback";
import { getSafeRedirect } from "@/lib/redirects";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Cypher host workspace.",
};

type LoginPageProps = {
  searchParams: Promise<{
    next?: string | string[];
    error?: string | string[];
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const redirectTo = getSafeRedirect(params.next);
  if (await getCurrentUser()) redirect(redirectTo);

  return (
    <AuthShell
      eyebrow="Back on the mic"
      title={
        <>
          Enter the <span className="text-gradient">control room</span>
        </>
      }
      description="Your host identity is the key to every room you create, moderate, and carry through the bracket."
    >
      <LoginForm
        providers={oauthProviders}
        redirectTo={redirectTo}
        notice={signInNotice(params.error)}
      />
    </AuthShell>
  );
}
