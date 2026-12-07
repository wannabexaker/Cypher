import { Role } from "@prisma/client";
import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import Twitch from "next-auth/providers/twitch";

import { CypherPrismaAdapter } from "@/lib/auth-adapter";
import {
  oauthSignInDecision,
  shouldMarkEmailVerified,
} from "@/lib/oauth-email";
import {
  DUMMY_PASSWORD_HASH,
  verifyPassword,
} from "@/lib/password";
import { prisma } from "@/lib/prisma";
import {
  enforceRateLimit,
  enforceRequestRateLimit,
  hashRateLimitIdentifier,
} from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation/auth";

export const googleAuthEnabled = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
);

export const twitchAuthEnabled = Boolean(
  process.env.AUTH_TWITCH_ID && process.env.AUTH_TWITCH_SECRET,
);

/** Which "Continue with ..." buttons the UI may show. */
export const oauthProviders = {
  twitch: twitchAuthEnabled,
  google: googleAuthEnabled,
};

const providers: NextAuthConfig["providers"] = [
  Credentials({
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials, request) {
      const parsed = loginSchema.safeParse(credentials);
      if (!parsed.success) return null;

      try {
        await Promise.all([
          enforceRequestRateLimit("login-ip", request),
          enforceRateLimit(
            "login-account",
            hashRateLimitIdentifier(parsed.data.email),
          ),
        ]);
      } catch {
        // Credentials auth intentionally returns one generic failure for bad
        // credentials, throttled attempts, and unavailable security controls.
        return null;
      }

      const user = await prisma.user.findUnique({
        where: { email: parsed.data.email },
      });

      if (!user?.passwordHash) {
        await verifyPassword(DUMMY_PASSWORD_HASH, parsed.data.password);
        return null;
      }

      const passwordMatches = await verifyPassword(
        user.passwordHash,
        parsed.data.password,
      );

      if (!passwordMatches || user.isBanned) return null;

      return {
        id: user.id,
        email: user.email,
        name: user.displayName ?? user.username,
        image: user.avatarUrl,
        username: user.username,
        role: user.role,
      };
    },
  }),
];

if (twitchAuthEnabled) {
  providers.push(
    Twitch({
      clientId: process.env.AUTH_TWITCH_ID!,
      clientSecret: process.env.AUTH_TWITCH_SECRET!,
      // Safe only because the signIn callback refuses any OAuth profile whose
      // email the provider has not verified.
      allowDangerousEmailAccountLinking: true,
      authorization: {
        params: {
          scope: "openid user:read:email",
          claims: {
            id_token: {
              email: null,
              email_verified: null,
              picture: null,
              preferred_username: null,
            },
          },
        },
      },
      // preferred_username is the Twitch display name (case as the streamer
      // writes it); it becomes the account's display name.
      profile(profile) {
        return {
          id: profile.sub,
          name: profile.preferred_username ?? null,
          email: profile.email ?? null,
          image: profile.picture ?? null,
          // Placeholders for the augmented User type: the adapter picks a
          // unique username and the jwt callback reads both from the database.
          username: profile.preferred_username ?? "",
          role: Role.USER,
        };
      },
    }),
  );
}

if (googleAuthEnabled) {
  providers.push(
    Google({
      clientId: process.env.AUTH_GOOGLE_ID!,
      clientSecret: process.env.AUTH_GOOGLE_SECRET!,
      allowDangerousEmailAccountLinking: true,
    }),
  );
}

export const { auth, handlers, signIn, signOut } = NextAuth({
  adapter: CypherPrismaAdapter(),
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
    // Every other failure lands here too, as /login?error=<code>, instead of
    // Auth.js's own "Server error" page.
    error: "/login",
  },
  providers,
  events: {
    // Record that a provider confirmed this account's email, but only when
    // the provider's own verified email IS the account's email: a link made
    // while signed in attaches to the session user, whose address may be
    // someone else's (no verification at sign-up). This event runs after
    // every OAuth sign-in or link, with the raw provider claims and the user
    // who ended up signed in, so older OAuth accounts get verified on their
    // next login too. (events.linkAccount only sees the mapped profile.)
    async signIn({ user, account, profile }) {
      if (account?.type !== "oidc" && account?.type !== "oauth") return;
      if (!user.id) return;
      if (
        !shouldMarkEmailVerified({
          accountEmail: user.email,
          profileEmail: profile?.email,
          emailVerifiedClaim: profile?.email_verified,
        })
      ) {
        return;
      }
      await prisma.user.updateMany({
        where: { id: user.id, emailVerified: null },
        data: { emailVerified: new Date() },
      });
    },
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!user.email) return false;

      if (account?.provider === "credentials") {
        return true;
      }

      const existingUser = await prisma.user.findUnique({
        where: { email: user.email.toLowerCase() },
        select: { isBanned: true, emailVerified: true },
      });
      const alreadyLinked =
        existingUser && account
          ? Boolean(
              await prisma.account.findUnique({
                where: {
                  provider_providerAccountId: {
                    provider: account.provider,
                    providerAccountId: account.providerAccountId,
                  },
                },
                select: { id: true },
              }),
            )
          : false;

      return oauthSignInDecision({
        emailVerifiedClaim: profile?.email_verified,
        existingUser,
        alreadyLinked,
      });
    },
    async jwt({ token, user }) {
      if (user) {
        const databaseUser = await prisma.user.findFirst({
          where: {
            OR: [
              ...(user.id ? [{ id: user.id }] : []),
              ...(user.email ? [{ email: user.email.toLowerCase() }] : []),
            ],
          },
          select: {
            id: true,
            username: true,
            role: true,
          },
        });

        token.id = databaseUser?.id ?? user.id;
        token.username = databaseUser?.username ?? user.username;
        token.role = databaseUser?.role ?? user.role ?? Role.USER;
      }

      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id =
          typeof token.id === "string" ? token.id : (token.sub ?? "");
        session.user.username =
          typeof token.username === "string"
            ? token.username
            : (session.user.name ?? "");
        session.user.role =
          token.role === Role.ADMIN ? Role.ADMIN : Role.USER;
      }
      return session;
    },
  },
});
