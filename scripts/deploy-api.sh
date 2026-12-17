#!/usr/bin/env bash
# Deploy the AuraOrbit API to Google Cloud Run (builds the Dockerfile in the repo root).
# Secrets (MONGO_URI, GEMINI_API_KEY) come from Secret Manager — never from this file.
set -euo pipefail

PROJECT="abhisphere-1289"
REGION="asia-south1"             # Mumbai — closest to you
SERVICE="auraorbit-api"
WEB_ORIGINS="https://abhisphere-1289.web.app,https://abhisphere-1289.firebaseapp.com"

cd "$(dirname "$0")/.."

# ⏰ Wave 5 push reminders — only once ./scripts/setup-push.sh has created the keys
EXTRA_ENV=""
EXTRA_SECRETS=""
if gcloud secrets describe vapid-private-key --project "$PROJECT" >/dev/null 2>&1; then
  VAPID_PUBLIC_KEY="$(grep '^VITE_VAPID_PUBLIC_KEY=' apps/web/.env.production | cut -d= -f2-)"
  EXTRA_ENV=";VAPID_PUBLIC_KEY=${VAPID_PUBLIC_KEY};VAPID_SUBJECT=https://abhisphere-1289.web.app"
  EXTRA_SECRETS=",VAPID_PRIVATE_KEY=vapid-private-key:latest,CRON_SECRET=cron-secret:latest"
fi
# 📞 phone-call reminders — only once ./scripts/setup-twilio.sh has stored the Twilio keys
if gcloud secrets describe twilio-auth-token --project "$PROJECT" >/dev/null 2>&1; then
  EXTRA_ENV="${EXTRA_ENV};PUBLIC_API_URL=https://auraorbit-api-erhhtixlia-el.a.run.app"
  EXTRA_SECRETS="${EXTRA_SECRETS},TWILIO_ACCOUNT_SID=twilio-account-sid:latest,TWILIO_AUTH_TOKEN=twilio-auth-token:latest,TWILIO_FROM=twilio-from:latest"
fi
# 🗂️ Wave 7 vault — only once ./scripts/setup-vault.sh has created the master key
if gcloud secrets describe vault-master-key --project "$PROJECT" >/dev/null 2>&1; then
  EXTRA_SECRETS="${EXTRA_SECRETS},VAULT_MASTER_KEY=vault-master-key:latest"
fi

gcloud run deploy "$SERVICE" \
  --project "$PROJECT" \
  --region "$REGION" \
  --source . \
  --allow-unauthenticated \
  --min-instances 0 --max-instances 2 \
  --memory 512Mi --cpu 1 --timeout 300 --concurrency 40 \
  `# "^;^" = use ; between settings, because CORS_ORIGIN itself contains a comma` \
  --set-env-vars "^;^NODE_ENV=production;CORS_ORIGIN=${WEB_ORIGINS};AI_CHAT_PROVIDER=gemini;AI_CHAT_MODEL=gemini-3.5-flash-lite;AI_EMBEDDINGS_PROVIDER=gemini;AI_EMBEDDINGS_MODEL=gemini-embedding-2;AI_EMBEDDINGS_DIMENSIONS=768${EXTRA_ENV}" \
  --set-secrets "MONGO_URI=mongo-uri:latest,GEMINI_API_KEY=gemini-api-key:latest${EXTRA_SECRETS}"

echo
echo "✅ API deployed. Its address:"
gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format 'value(status.url)'
