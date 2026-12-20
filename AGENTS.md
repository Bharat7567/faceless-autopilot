# Project Notes

## Run
- Dev server: `npm run dev` (Next.js App Router). Dashboard at `/dashboard/accounts` and `/dashboard/queue`.
- Prisma is non-interactive here: use `npx prisma db push --accept-data-loss` (NOT `prisma migrate dev`, which hangs). Run `npx prisma generate` after schema edits.

## Python render pipeline (`scripts/render_video.py`)
- Requires `ffmpeg` and `edge-tts` (installed via `apk add ffmpeg python3 py3-pip` + `python3 -m pip install --break-system-packages edge-tts`).
- Pollinations free image API is heavily rate-limited (1 img / 45s / IP; returns 402/503). The script retries with backoff and falls back to a `picsum.photos` placeholder so rendering always completes.
- Instagram publishing via Meta Graph API requires a **public** `video_url` (local MP4s can't be uploaded to IG directly). YouTube and Facebook Pages accept direct file upload.

## Cron
- Autopilot: `GET /api/cron/run` with header `X-Cron-Secret: <CRON_SECRET>` (e.g. cron-job.org / GitHub Actions every 6h).

## OAuth
- Local redirect URIs: YouTube `http://localhost:3000/api/auth/youtube/callback`, Meta `http://localhost:3000/api/auth/meta/callback`. Override via `GOOGLE_REDIRECT_URI` / `META_REDIRECT_URI`.
