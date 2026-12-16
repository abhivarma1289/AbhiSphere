#!/usr/bin/env bash
# Build the web app and publish it on Firebase Hosting.
# apps/web/.env.production must contain:  VITE_API_URL=https://<your Cloud Run address>
set -euo pipefail
cd "$(dirname "$0")/.."

if ! grep -q '^VITE_API_URL=https://' apps/web/.env.production 2>/dev/null; then
  echo "❌ Put the API address in apps/web/.env.production first:"
  echo "   VITE_API_URL=https://auraorbit-api-xxxxx.asia-south1.run.app"
  exit 1
fi

pnpm --filter web build
npx --yes firebase-tools@14 deploy --only hosting --project abhisphere-1289
echo "✅ Live at https://abhisphere-1289.web.app"
