import type { Metadata } from "next";

import {
  ContactEmail,
  LegalList,
  LegalSection,
  LegalShell,
} from "@/components/legal/LegalShell";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What Cypher collects, why, how long it is kept, and the choices you have. No advertising or tracking cookies.",
};

export default async function PrivacyPage() {
  const user = await getCurrentUser();

  return (
    <LegalShell
      user={user ? { username: user.username } : null}
      title="Privacy Policy"
      updated="7 December 2026"
      intro="This Privacy Policy explains what information Cypher, the online rap and trap competition app at cypher.olamov.com, collects, how we use, store, and share it, and how you can have it deleted. We collect only what is needed to run rooms and keep voting honest. We do not sell your data, and we run no advertising or analytics trackers."
    >
      <LegalSection title="Who runs Cypher">
        <p>
          Cypher is operated by Olamov and served from self-hosted infrastructure at{" "}
          <strong className="text-foreground">cypher.olamov.com</strong>. For anything in this
          policy, contact <ContactEmail />.
        </p>
      </LegalSection>

      <LegalSection title="Information we collect">
        <p>
          <strong className="text-foreground">Host accounts.</strong> If you create an account you
          give us an email address, a username, and a password. Passwords are stored only as an
          Argon2id hash — we never keep the plain text and cannot recover it.
        </p>
        <p>
          <strong className="text-foreground">Sign-in with Google or Twitch.</strong> If you
          choose it, the provider sends us your account ID there, your display name, your email
          address and whether it is verified, and a link to your profile picture. We store these,
          together with the sign-in tokens the provider issues, to create your Cypher account,
          recognise you next time, and suggest your name in a room. We never receive your password,
          and we do not read or change anything else in your Google or Twitch account.
        </p>
        <p>
          <strong className="text-foreground">Guests.</strong> You do not need an account to join a
          room and vote. When you enter a room code we issue a random guest token stored in a cookie
          so we can recognise your membership in that room. The display name you type is saved with
          that membership, and also remembered in your browser so you do not have to retype it.
        </p>
        <p>
          <strong className="text-foreground">Submissions.</strong> Track title, artist name, an
          optional description, and either an audio file you upload or a link you paste to YouTube,
          Spotify, or SoundCloud.
        </p>
        <p>
          <strong className="text-foreground">Votes.</strong> Which track you voted on, whether it
          was a win or a loss, when, and which room and contest it belonged to. Alongside each vote
          we store a <strong className="text-foreground">keyed hash (HMAC)</strong> of your IP
          address and of a device signal. We do{" "}
          <strong className="text-foreground">not</strong> store your raw IP address or a raw device
          fingerprint — the hashes exist only so the same person cannot vote twice.
        </p>
        <p>
          <strong className="text-foreground">Browser type.</strong> The user-agent text your
          browser sends is stored with each vote and each notification sign-up.
        </p>
        <p>
          <strong className="text-foreground">Notifications.</strong> If you turn on
          notifications for a room, we store the push address your browser creates for it.
        </p>
        <p>
          <strong className="text-foreground">Room audit log.</strong> Host and moderator actions
          (approving, disqualifying, removing a member, opening or closing voting) are recorded so a
          room has an accountable history.
        </p>
      </LegalSection>

      <LegalSection title="How we use your information">
        <p>We use the information above only to run Cypher:</p>
        <LegalList>
          <li>
            <strong className="text-foreground">Accounts</strong> — your email address, username,
            password hash, and Google or Twitch account ID sign you in and keep your rooms yours.
          </li>
          <li>
            <strong className="text-foreground">Rooms and contests</strong> — display names,
            tracks, and votes are used to show who is in the room, play the submissions, and work out
            the results.
          </li>
          <li>
            <strong className="text-foreground">Fair voting and abuse prevention</strong> — the
            hashed IP address, hashed device signal, browser type, and Turnstile result are used to
            stop double votes, bots, and floods.
          </li>
          <li>
            <strong className="text-foreground">Notifications</strong> — your push address is used
            only to tell you about voting in the room where you turned notifications on.
          </li>
          <li>
            <strong className="text-foreground">Support</strong> — if you write to us, we use your
            email address to answer.
          </li>
        </LegalList>
        <p>
          We do not use your information for advertising, we do not build marketing profiles, and we
          do not use it to train AI models.
        </p>
      </LegalSection>

      <LegalSection title="Google user data">
        <p>
          Signing in with Google is optional. If you use it, this is everything Cypher does with the
          data it receives from your Google Account.
        </p>
        <LegalList>
          <li>
            <strong className="text-foreground">Data we access.</strong> Your Google account ID,
            name, email address, whether that address is verified, and the link to your profile
            picture. We ask only for the basic sign-in permissions (openid, email, profile). We
            cannot see your password, Gmail, Drive, contacts, calendar, or anything else in your
            Google Account.
          </li>
          <li>
            <strong className="text-foreground">How we use it.</strong> The account ID and email
            address create your Cypher account and recognise you when you return. Your name becomes
            your Cypher display name, which other people see in rooms you host or join; you can type
            a different name when you join a room. The picture link is saved with your account. We do
            not use Google user data for advertising, profiling, or training AI models.
          </li>
          <li>
            <strong className="text-foreground">How we store and protect it.</strong> It is kept
            in Cypher&apos;s own database on our self-hosted server, together with the sign-in tokens
            Google issues. The database is not reachable from the internet, only the operator has
            access to it, and all traffic to the site is encrypted with HTTPS.
          </li>
          <li>
            <strong className="text-foreground">Who we share it with.</strong> Nobody, apart from
            the display name other people see in a room. We do not sell, rent, or transfer Google
            user data to third parties. Cloudflare carries the site&apos;s traffic, as described below,
            and we would disclose data only if the law required it.
          </li>
          <li>
            <strong className="text-foreground">How long we keep it, and how to delete it.</strong>{" "}
            We keep it while your Cypher account exists. To delete your account and all Google user
            data with it, write to <ContactEmail /> from the same email address. We delete it within
            30 days; backup copies expire within a further 7 days. You can also remove Cypher&apos;s
            access at any time at{" "}
            <a
              href="https://myaccount.google.com/connections"
              className="text-primary-glow underline underline-offset-4"
            >
              myaccount.google.com/connections
            </a>
            .
          </li>
        </LegalList>
        <p>
          Cypher&apos;s use of information received from Google APIs adheres to the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            className="text-primary-glow underline underline-offset-4"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </LegalSection>

      <LegalSection title="How we share your information">
        <p>
          We do not sell personal data and we do not share it for advertising. The only parties
          involved in delivering the service are:
        </p>
        <LegalList>
          <li>
            <strong className="text-foreground">Cloudflare</strong> — routes traffic to our server
            and provides the Turnstile bot check.
          </li>
          <li>
            <strong className="text-foreground">Google, Twitch</strong> — only when you choose
            to sign in with them. We do not send them your votes, rooms, or submissions, and we do
            not sell or pass on the data they give us, or use it for advertising.
          </li>
          <li>
            <strong className="text-foreground">YouTube, Spotify, SoundCloud</strong> — only when a
            track was added as one of their links and you play it.
          </li>
          <li>
            <strong className="text-foreground">Your browser&apos;s push service</strong> (run by Google,
            Mozilla, Apple, or Microsoft) — delivers room notifications, only if you turn them on.
          </li>
        </LegalList>
        <p>
          Everything else — the database, the uploaded audio, and the malware scanner — runs on our
          own self-hosted infrastructure. We may disclose data if we are legally required to.
        </p>
      </LegalSection>

      <LegalSection title="How we store and protect your information">
        <p>
          Your information is stored in Cypher&apos;s own database on our self-hosted server. The
          database is not reachable from the internet and only the operator has access to it.
        </p>
        <p>
          Traffic is served over HTTPS. Passwords are Argon2id-hashed, IP addresses and device
          signals are stored only as keyed hashes, uploaded media is private and malware-scanned, and
          abuse-prevention controls fail closed — if a protection is unavailable the action is
          refused rather than allowed through. No system is perfect, but we try not to hold data we
          do not need.
        </p>
      </LegalSection>

      <LegalSection title="Data retention and deletion">
        <LegalList>
          <li>
            <strong className="text-foreground">Rooms auto-delete after 15 days without
            activity</strong>, together with their submissions, votes, and uploaded audio. This is
            automatic — please do not treat Cypher as storage for anything you want to keep.
          </li>
          <li>
            Uploads that never get attached to a submission are removed after about 24 hours.
          </li>
          <li>A host can delete their room, and everything in it, at any time from the dashboard.</li>
          <li>
            Account data, including anything received from Google or Twitch, is kept while your
            account exists. To have it deleted, write to <ContactEmail />. We delete it within 30
            days, and backup copies expire within a further 7 days.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Your choices and rights">
        <p>
          You can disconnect Cypher at any time in your Google Account or Twitch settings. That stops
          the sign-in; to also delete the data we already hold, write to us.
        </p>
        <p>
          You can ask us to access, correct, export, or delete your personal data, or object to how
          we use it. Write to <ContactEmail /> and we will
          respond within 30 days. Hosts can delete a whole room themselves at any moment;
          guests can simply stop using a room and their data disappears with it at the retention
          window.
        </p>
      </LegalSection>

      <LegalSection title="Cookies and local storage">
        <p>We use only what the app needs to function. There are no advertising or analytics cookies.</p>
        <LegalList>
          <li>
            <strong className="text-foreground">authjs.session-token</strong> — keeps you signed in
            if you have an account. Essential.
          </li>
          <li>
            <strong className="text-foreground">cypher_guest</strong> — an anonymous random token
            that identifies your membership in a room. Essential for voting to work.
          </li>
          <li>
            <strong className="text-foreground">Your display name</strong> — stored in your
            browser&apos;s local storage as a convenience, never used for tracking.
          </li>
          <li>
            <strong className="text-foreground">Cloudflare Turnstile</strong> may set its own storage
            to run the &ldquo;are you human&rdquo; check.
          </li>
          <li>
            <strong className="text-foreground">Embedded players</strong> (YouTube, Spotify,
            SoundCloud) set their own cookies when you play a track. That is their processing, under
            their policies — not ours.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Keeping voting honest">
        <p>
          Contests only mean something if votes are real, so a few anti-abuse measures run in the
          background:
        </p>
        <LegalList>
          <li>
            <strong className="text-foreground">Cloudflare Turnstile</strong> — a privacy-respecting
            bot check instead of a CAPTCHA.
          </li>
          <li>
            <strong className="text-foreground">A device signal</strong> — computed{" "}
            <em>inside your browser</em> by the open-source FingerprintJS library. Nothing is sent to
            any fingerprinting service; only a hashed value reaches our server.
          </li>
          <li>
            <strong className="text-foreground">Rate limits and per-network vote caps</strong> — so
            one person or script cannot flood a room.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Uploaded audio">
        <p>
          Files you upload are stored in private object storage that is never publicly listable. Each
          upload is scanned for malware before it can be played, and it is served only through
          short-lived signed links (about five minutes) generated for people who are in the room.
          Tracks added as YouTube, Spotify, or SoundCloud links are not stored by us at all — the
          player loads them from that provider.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          Cypher is not intended for children under 13 (or the minimum age in your country). If you
          believe a child has given us personal data, contact us and we will remove it.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          If this policy changes we will update the date at the top of this page. Continuing to use
          Cypher after a change means you accept the updated policy.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
