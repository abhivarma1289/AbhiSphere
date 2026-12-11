#!/usr/bin/env bash
# Deploy the AuraOrbit API to Google Cloud Run (builds the Dockerfile in the repo root).
# Secrets (MONGO_URI, GEMINI_API_KEY) come from Secret Manager — never from this file.
set -euo pipefail

PROJECT="abhisphere-1289"
REGION="asia-south1"             # Mumbai — closest to you
SERVICE="auraorbit-api"
WEB_ORIGINS="https://abhisphere-1289.web.app,https://abhisphere-1289.firebaseapp.com"

cd "$(dirname "$0")/.."
gcloud run deploy "$SERVICE" \
  --project "$PROJECT" \
  --region "$REGION" \
  --source . \
  --allow-unauthenticated \
  --min-instances 0 --max-instances 2 \
  --memory 512Mi --cpu 1 --timeout 300 --concurrency 40 \
  `# "^;^" = use ; between settings, because CORS_ORIGIN itself contains a comma` \
  --set-env-vars "^;^NODE_ENV=production;CORS_ORIGIN=${WEB_ORIGINS};AI_CHAT_PROVIDER=gemini;AI_CHAT_MODEL=gemini-3.5-flash-lite;AI_EMBEDDINGS_PROVIDER=gemini;AI_EMBEDDINGS_MODEL=gemini-embedding-2;AI_EMBEDDINGS_DIMENSIONS=768" \
  --set-secrets "MONGO_URI=mongo-uri:latest,GEMINI_API_KEY=gemini-api-key:latest"

echo
echo "✅ API deployed. Its address:"
gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format 'value(status.url)'
