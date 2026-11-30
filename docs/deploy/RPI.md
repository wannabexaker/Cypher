# Cypher — Raspberry Pi self-hosted deployment

Runs the whole stack in Docker Compose on a Raspberry Pi (arm64), exposed to the
internet through a **Cloudflare Tunnel** (no port-forwarding, home IP hidden).

**Stack:** `app` (Next.js standalone) · `postgres` · `minio` (private) ·
`redis` + `srh` (Upstash-REST-compatible rate limits) · `clamav` + `scanner`
(malware) · `migrate` (one-shot) · `cron` · `backup` · `cloudflared`.

> **Light mode is the default** of the compose files: same site, ClamAV off,
> file uploads refused, ~450 MB instead of ~3 GB ([RPI-LIGHT.md](RPI-LIGHT.md)).
> This runbook sets up full mode, so its commands add `--profile scanner`.

## 0. Prerequisites

- **Raspberry Pi 4 or 5, ≥4GB RAM** (ClamAV needs ~1–1.5GB). 64-bit OS
  (Raspberry Pi OS 64-bit or Ubuntu Server arm64).
- Docker Engine + Compose plugin:
  ```bash
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker "$USER"   # re-login after this
  ```
- A **domain on Cloudflare** (free plan is fine). One hostname, e.g.
  `cypher.example.com`, serves both the app and the media: `/cypher-media/*`
  goes to MinIO, everything else to the app. Do not use a separate media
  hostname: the Content-Security-Policy only lets the browser upload to the
  site's own origin.
- A **Cloudflare Turnstile** widget (free): Dashboard → Turnstile → Add site
  (add `cypher.example.com`) → copy the **site key** + **secret key**.

## 1. Get the code onto the Pi

```bash
git clone https://github.com/wannabexaker/Cypher.git
cd Cypher
cp .env.production.example .env.production
```

## 2. Create the Cloudflare Tunnel

Cloudflare **Zero Trust** dashboard → Networks → **Tunnels** → Create a tunnel
(type *Cloudflared*) → name it `cypher` → **copy the tunnel token**.

Add two **Public Hostname** routes for the same hostname, the media path first:

| Public hostname | Path | Service |
|---|---|---|
| `cypher.example.com` | `^/cypher-media/.*` | `http://minio:9000` |
| `cypher.example.com` | (empty) | `http://app:3000` |

> Leave “HTTP Host Header” blank so the original host is preserved (MinIO needs
> `Host: cypher.example.com` to match presigned signatures). Do **not** expose
> the scanner or the MinIO console. On a host that already runs `cloudflared`,
> the same two rules go into its config file instead (see the header of
> `docker-compose.pi.yml`).

## 3. Fill `.env.production`

Generate strong secrets:

```bash
openssl rand -base64 33   # AUTH_SECRET
openssl rand -hex 32      # CRON_SECRET
openssl rand -hex 24      # UPSTASH_REDIS_REST_TOKEN (== SRH token)
openssl rand -hex 24      # MALWARE_SCAN_TOKEN
openssl rand -hex 24      # POSTGRES_PASSWORD / S3_SECRET_ACCESS_KEY
```

Edit `.env.production` and set: the domain (`AUTH_URL`, `NEXTAUTH_URL` and
`S3_ENDPOINT` all = `https://cypher.example.com`; keep `S3_BUCKET="cypher-media"`
to match the tunnel path and `S3_FORCE_PATH_STYLE="true"`), the
Postgres/MinIO passwords (keep them consistent inside `DATABASE_URL`), the
Turnstile keys, and `CLOUDFLARE_TUNNEL_TOKEN`. Keep `MALWARE_SCAN_URL`,
`UPSTASH_REDIS_REST_URL`, and the internal service tokens as templated.

> `.env.production` is gitignored — never commit it.

## 4. Generate the scanner's internal TLS cert

The app requires an **https** scanner URL in production; this keeps the scanner
fully internal (never tunneled) with a self-signed cert the app trusts.

```bash
mkdir -p deploy/scanner/certs
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
  -keyout deploy/scanner/certs/scanner.key \
  -out    deploy/scanner/certs/scanner.crt \
  -subj "/CN=scanner" -addext "subjectAltName=DNS:scanner"
```

## 5. Build and start

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml --profile scanner --profile edge"
$C up -d --build
```

- `--profile scanner` starts ClamAV and the scanner (full mode); drop it for
  light mode. `--profile edge` starts the bundled `cloudflared` for a
  single-box setup; on a host that already runs `cloudflared`, drop it and add
  `-f docker-compose.pi.yml` instead (see that file's header).
- The **first build** compiles Next.js on the Pi — several minutes on a Pi 5,
  longer on a Pi 4. (Alternatively cross-build on a laptop:
  `docker buildx build --platform linux/arm64 -t cypher-app --load .`)
- The **first `clamav` start** downloads virus signatures via freshclam
  (~3–5 min). Uploads fail-closed until it is healthy — that is expected.
- `migrate` runs `prisma migrate deploy` (all 14 migrations) before `app` starts.

Watch it come up:

```bash
$C ps
$C logs -f app cloudflared
```

## 6. Verify

- `https://cypher.example.com/api/health` → `{"status":"ok","checks":{"database":true,"storage":true}}`.
- Register a host (Turnstile challenge appears) → dashboard → create + open a room.
- Submit a YouTube/Spotify embed (plays) and, once ClamAV is healthy, a file upload (becomes playable only when `CLEAN`).
- Guest joins + casts a W and an L (fingerprint + Turnstile enforced; a repeat is locked).
- Run a leaderboard + a battle contest end-to-end.
- Cron check: `docker compose ... exec cron sh -c 'curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://app:3000/api/cron/media-maintenance'` → 200; then `$C exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT job, last_status FROM cron_runs;"'` shows `ok` (a success writes this liveness row, not an audit row).

## 7. Operations

- **Update / redeploy:** `scripts/deploy-pi.sh` (light mode, the default on the shared Pi) or `scripts/deploy-pi.sh --full`. It resets the checkout to `origin/main`, rebuilds, starts the stack, waits for `/api/health` and prints the deployed version. `migrate` applies any new migrations automatically.
- **Logs:** `docker compose --env-file .env.production -f docker-compose.prod.yml logs -f <service>`.
- **Backups:** see [Backups](#backups) below.
- **Timezone:** cron runs in **UTC** (matches the original schedule). Adjust the times in `deploy/cron/entrypoint.sh` if you want local-time runs.
- **Large uploads + ClamAV:** clamd's default `StreamMaxLength` is 25MB. For bigger audio files, raise it (and `MaxScanSize`) in the clamav container's `/etc/clamav/clamd.conf` and restart `clamav`; otherwise large files fail-closed (blocked, never served unscanned).

### Backups

The state lives in two named volumes, `cypher_cypher_pg_data` and
`cypher_cypher_minio_data` (compose prefixes the project name). The `backup`
service (`deploy/backup`) saves both every night at 03:30 UTC, after the purge:

```
~/backups/cypher/daily/cypher-db-YYYY-MM-DD.sql.gz      pg_dump, restorable over the live DB
~/backups/cypher/daily/cypher-media-YYYY-MM-DD.tar.gz   the whole MinIO data directory
~/backups/cypher/monthly/...                           first-of-month copies, off by default
~/backups/cypher/LAST_OK                               UTC time of the last good run
```

The folder sits outside the checkout, so neither git nor the image build sees
it. Optional settings in `.env.production`: `BACKUP_DIR` (another host folder,
e.g. an external drive), `BACKUP_KEEP_DAILY` (7), `BACKUP_KEEP_MONTHLY` (0) and `BACKUP_OWNER`
(`uid:gid` that should own the files; otherwise root, mode 0600). The Privacy
page promises that rooms disappear after 15 days of inactivity, so think about
that page before keeping copies for longer. A backup on the same SD card does
not survive the card; copy the folder off the Pi if that matters.

Run one now, and check the last run:

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml -f docker-compose.pi.yml"
$C exec backup backup.sh
$C exec backup cat /backups/LAST_OK
```

**Restore the database** (the dump drops and recreates every table, so it
replaces what is there):

```bash
$C stop app cron
$C exec -T backup gunzip -c /backups/daily/cypher-db-YYYY-MM-DD.sql.gz | \
  $C exec -T postgres sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
$C start app cron
```

**Restore the media** (replaces the whole volume):

```bash
$C stop minio
docker run --rm -v cypher_cypher_minio_data:/data -v "$HOME/backups/cypher/daily":/b:ro alpine \
  sh -c 'find /data -mindepth 1 -delete && tar -xzf /b/cypher-media-YYYY-MM-DD.tar.gz -C /data'
$C start minio
```

Both restores were tested end to end on a throwaway stack (a changed row came
back, a stored object was readable again and the bucket stayed private).

## 8. Security notes

- Only `cloudflared` faces the internet. Postgres (5432) and the MinIO console (9001) bind to `127.0.0.1` for admin; the MinIO S3 API and scanner are reachable only inside the Docker network + tunnel.
- The MinIO bucket is **private** (`anonymous none`); media is served only through short-lived presigned URLs.
- All rate-limit / Turnstile / fingerprint / scanner controls run **fail-closed** in production — a missing or broken dependency blocks the action (503/403) rather than letting it through.
- Consider a Cloudflare **WAF** rule / rate limit in front of `cypher.example.com`, and Cloudflare **Access** on any admin surface you later expose.

## 9. Troubleshooting

- **Media 403 / signature errors:** ensure the tunnel preserves the Host header and `S3_ENDPOINT` == the site's public origin. If it persists, set `MINIO_SERVER_URL=https://cypher.example.com` on the `minio` service and restart.
- **Uploads blocked in the browser console (CSP `connect-src`):** `S3_ENDPOINT` points at a different origin than the site. Use the single-domain routing above.
- **Uploads always fail:** light mode (the stack was started without `--profile scanner`; that is the intended 503), ClamAV not healthy yet (`docker compose ... ps`), or `MALWARE_SCAN_URL` not `https://scanner:8443`, or the cert CN/SAN isn't `scanner`.
- **Votes return 503:** the SRH/Redis backend is down, or `UPSTASH_REDIS_REST_TOKEN` ≠ the `srh` `SRH_TOKEN` — they must match.
- **Login redirect loops:** `AUTH_URL`/`NEXTAUTH_URL` must be the exact public origin and `AUTH_TRUST_HOST=true`.
