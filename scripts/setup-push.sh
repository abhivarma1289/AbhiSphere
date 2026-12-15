#!/usr/bin/env bash
# ⏰ Wave 5 — ONE-TIME setup for reminder notifications. Run it yourself, once:
#     ./scripts/setup-push.sh
#
# What it does (nothing is printed except the PUBLIC key):
#   1. makes a Web Push key pair (VAPID) + a random secret for the scheduler
#   2. saves the private ones in Google Secret Manager (vapid-private-key, cron-secret)
#      and lets the Cloud Run API read them
#   3. writes the keys into your LOCAL .env files (git-ignored) for development
#   4. turns on Cloud Scheduler and creates a job that calls the API every minute
#      (free: 3 jobs per billing account are free)
# Running it again is refused if the secrets already exist (new keys would cut off phones already subscribed).
set -euo pipefail

PROJECT="abhisphere-1289"
REGION="asia-south1"
SERVICE="auraorbit-api"
cd "$(dirname "$0")/.."

if gcloud secrets describe vapid-private-key --project "$PROJECT" >/dev/null 2>&1; then
  echo "Already set up (secret vapid-private-key exists). Nothing changed."
  exit 0
fi

umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# 1. keys (web-push is installed in apps/api)
(cd apps/api && node -e '
  const wp = require("web-push"), fs = require("fs"), crypto = require("crypto");
  const k = wp.generateVAPIDKeys(), d = process.argv[1];
  fs.writeFileSync(d + "/pub", k.publicKey);
  fs.writeFileSync(d + "/priv", k.privateKey);
  fs.writeFileSync(d + "/cron", crypto.randomBytes(32).toString("base64url"));
' "$TMP")
PUB="$(cat "$TMP/pub")"

# 2. Secret Manager + read access for the API
gcloud secrets create vapid-private-key --project "$PROJECT" --data-file="$TMP/priv"
gcloud secrets create cron-secret --project "$PROJECT" --data-file="$TMP/cron"
SA="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')-compute@developer.gserviceaccount.com"
for s in vapid-private-key cron-secret; do
  gcloud secrets add-iam-policy-binding "$s" --project "$PROJECT" \
    --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor >/dev/null
done

# 3. local env files (replace old lines if any)
setenv() { # file key value
  touch "$1"
  grep -v "^$2=" "$1" > "$1.tmp" || true
  printf '%s=%s\n' "$2" "$3" >> "$1.tmp"
  mv "$1.tmp" "$1"
}
setenv apps/web/.env VITE_VAPID_PUBLIC_KEY "$PUB"
setenv apps/web/.env.production VITE_VAPID_PUBLIC_KEY "$PUB"
setenv apps/api/.env VAPID_PUBLIC_KEY "$PUB"
setenv apps/api/.env VAPID_PRIVATE_KEY "$(cat "$TMP/priv")"
setenv apps/api/.env CRON_SECRET "$(cat "$TMP/cron")"

# 4. the clock: every minute → POST /reminders/tick (with the secret header)
gcloud services enable cloudscheduler.googleapis.com --project "$PROJECT"
URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format 'value(status.url)')"
gcloud scheduler jobs create http auraorbit-reminders \
  --project "$PROJECT" --location "$REGION" \
  --schedule "* * * * *" --time-zone "Asia/Kolkata" \
  --uri "$URL/reminders/tick" --http-method POST \
  --headers "X-Cron-Secret=$(cat "$TMP/cron")" \
  --attempt-deadline 60s

echo
echo "✅ Push reminders are set up."
echo "   Public key (not secret): $PUB"
echo "   Next: ask Claude to deploy (or run ./scripts/deploy-api.sh and ./scripts/deploy-web.sh)."
