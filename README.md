# Cypher

Contest rooms for rap and trap tracks: a host opens a room, artists submit, the crowd votes W or L

Live: <https://cypher.olamov.com> · Status: demo

## Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Installation](#installation)
- [Usage](#usage)
- [Environment](#environment)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project Structure](#project-structure)
- [Notes](#notes)
- [Security](#security)
- [Future Improvements](#future-improvements)
- [License](#license)

## Overview

A registered host creates a room and shares its six-character code. Artists join with a display name and submit one track each, as a YouTube, Spotify or SoundCloud link or an MP3/WAV upload. The host approves tracks and runs contests inside the room: leaderboards ranked by win share, and single-elimination battles. Viewers, typically a livestream chat, vote from their phones without an account. Rooms are reusable venues and are deleted after 15 days without activity.

## Features

- Rooms with a join code, public or unlisted, reusable for any number of contests, several running at once
- Leaderboard contests: one W or L per viewer per track, finalize to a podium, host picks the winner on a tie
- Battle brackets of 2 to 16 tracks: one pick per matchup, standard seeding, named rounds, champion
- Results visibility per room: live, after voting closes, or hidden from the crowd
- Track submission by link or upload; compact track rows that load the player only on play
- Host and moderator tools: approve or reject, disqualify, remove members, transfer the room, audit log, stats
- Optional voting timer per contest, in-app events and web push
- Per-mode standings across a room's completed contests
- Guest voting can be switched off per room, or the whole room made signed-in only
- Optional sign-in with Twitch or Google; the Twitch display name pre-fills the name shown in a room

## Architecture

A Next.js App Router application: server components render the room, contest and dashboard pages, and route handlers under `src/app/api` take every write. PostgreSQL through Prisma holds rooms, members, submissions, contests, matchups and votes. Uploaded audio goes from the browser to private S3-compatible storage with a presigned PUT, is copied server-side to a final key, scanned, and served only through short-lived signed GET URLs.

### Components

| Component | Role |
|---|---|
| `src/lib/cast-wl-vote.ts` | Records a vote: identity, rate limits, Turnstile, per-network cap, unique dedupe key, counters |
| `src/lib/contests.ts`, `src/lib/battles.ts` | Contest lifecycle, leaderboard finalize, bracket state |
| `src/lib/battle-score.ts` | Matchup picks and standard bracket seeding |
| `src/lib/results-visibility.ts` | One rule for who sees counts, order, podium and champion |
| `src/lib/membership.ts`, `src/lib/guest-session.ts` | Account or signed-cookie guest identity per room |
| `src/lib/storage.ts`, `src/lib/malware-scan.ts` | Presigned uploads, staging-to-final promotion, scanner client |
| `src/lib/channel-delete.ts` | Deletes a room, its brackets and then its stored media |
| `deploy/cron` | Scheduled retention purge and orphan-media cleanup |
| `deploy/backup` | Nightly database dump and media copy |
| `deploy/clamav`, `deploy/scanner` | ClamAV and the internal HTTPS scanner wrapper |

## Tech Stack

| Technology | Role |
|---|---|
| Next.js 15, React 19, TypeScript | Application, App Router, standalone build |
| Tailwind CSS 4, shadcn/ui, Framer Motion | UI |
| Prisma 6, PostgreSQL 16 | Data model and database |
| Auth.js 5, Argon2 | Accounts: email and password, optional Twitch and Google login |
| AWS SDK 3, MinIO | Private S3-compatible media storage |
| Upstash Redis REST client | Sliding-window rate limits (self-hosted Redis behind `srh` in production) |
| Cloudflare Turnstile, FingerprintJS | Bot check and abuse signals |
| web-push | Optional VAPID notifications |
| ClamAV | Malware scan of uploaded audio |
| Vitest, Playwright | Unit, API, browser and mobile tests |
| Docker Compose | Local services and production stack |

## Installation

Requires Node 22, pnpm through Corepack, and Docker.

```bash
git clone https://github.com/wannabexaker/Cypher.git
cd Cypher
corepack enable
pnpm install
cp .env.example .env
docker compose up -d
pnpm prisma migrate deploy
```

Replace the placeholder `AUTH_SECRET` in `.env` with a generated one:

```bash
openssl rand -base64 33
```

## Usage

```bash
pnpm dev
```

The app runs at `http://localhost:3000`. MinIO serves on `http://localhost:9000` with its console on `http://localhost:9001`.

| Route | Purpose |
|---|---|
| `/register`, `/login` | Host accounts |
| `/dashboard` | The host's rooms |
| `/dashboard/channels/[id]` | Room management: contests, submissions, settings, people |
| `/join` | Enter a room code |
| `/c/[code]` | The room: join, contests, tracks |
| `/c/[code]/contest/[id]` | A leaderboard or battle |
| `/c/[code]/audit` | Audit log for the room's staff |

## Environment

Local defaults are in `.env.example`. Production settings and what each one breaks when missing are listed in [docs/deploy/PROVISIONING.md](docs/deploy/PROVISIONING.md). Local development may leave Turnstile, the rate-limit backend and the scanner empty; production fails closed without them.

## Testing

```bash
pnpm prisma validate
pnpm typecheck
pnpm lint
pnpm test:unit
pnpm test:playwright
pnpm build
pnpm audit --prod
```

Playwright starts its own dev server and needs the services from `docker compose up -d`; `cp .env.e2e.example .env.e2e` keeps test data apart. GitHub Actions runs these gates on pull requests and on pushes to `main`. Test layers are described in [docs/testing/README.md](docs/testing/README.md).

## Deployment

Production is a Docker Compose stack on a Raspberry Pi behind a Cloudflare Tunnel, on one domain with media served under `/cypher-media/`. `scripts/deploy-pi.sh` pulls `main`, builds, starts the stack and waits for `/api/health`; a failed build leaves the running version in place. Light mode, the default, keeps ClamAV off and refuses file uploads; `--full` adds the scanner.

- Runbook: [docs/deploy/RPI.md](docs/deploy/RPI.md)
- Light mode: [docs/deploy/RPI-LIGHT.md](docs/deploy/RPI-LIGHT.md)
- Settings: [docs/deploy/PROVISIONING.md](docs/deploy/PROVISIONING.md)

Scheduled jobs run inside the stack: the retention purge at 03:00 UTC, orphan-media cleanup at 03:15, and a backup at 03:30 that keeps 7 days.

## Project Structure

```text
Cypher/
├── prisma/               — schema and migrations
├── public/               — static assets and service worker
├── src/
│   ├── app/              — pages and API route handlers
│   ├── components/       — UI and feature components
│   └── lib/              — voting, contests, identity, storage, security
├── tests/
│   ├── unit/             — Vitest
│   ├── api/              — Playwright API tests
│   ├── e2e/              — desktop browser journeys
│   └── mobile/           — mobile browser journeys
├── deploy/               — cron, backup, ClamAV and scanner images
├── scripts/deploy-pi.sh  — production deploy
├── docs/deploy/          — runbooks
├── docs/testing/         — test routines
├── docker-compose.yml    — local Postgres and MinIO
├── docker-compose.prod.yml
└── docker-compose.pi.yml — overrides for a host that already runs cloudflared
```

## Notes

- Hosts need an account; guests join with a display name, remembered in the browser, and a signed httpOnly cookie that is their identity in the room. Guests can submit (when the room allows it) and vote, never host.
- An account is optional for everyone but the host. A host can make a room signed-in only; guests who joined earlier stay listed but cannot vote or submit. Twitch or Google sign-in needs an email the provider has verified. It joins an existing account with the same email only if a provider already confirmed that account; an email-and-password account keeps signing in with its password, because Cypher does not verify emails at sign-up.
- A battle vote is a pick: one per matchup. Votes from before picks existed still count, an L on one side as a pick for the other.
- The per-network vote cap counts viewers, not votes, and applies per contest.
- There is no email verification or password reset.

## Security

Every write is authorized on the server against the room. IP addresses and fingerprints are stored only as HMAC hashes. Rate limits, Turnstile and the malware scan fail closed in production. Media stays private behind signed URLs that expire in minutes. Hidden results are withheld from pages and API responses alike. See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Future Improvements

- Sign-in with Discord
- Explore page for public rooms
- Artist and host profiles
- Admin tools: user and room lookup, bans
- Realtime vote and result updates

## License

MIT, see [LICENSE](LICENSE).
