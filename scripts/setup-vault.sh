#!/usr/bin/env bash
# 🗂️ Wave 7 — ONE-TIME setup for the encrypted Documents vault. Run it yourself, once:
#     ./scripts/setup-vault.sh
#
# Makes a random 256-bit MASTER KEY and stores it in Google Secret Manager (vault-master-key).
# Every vault file is encrypted with its own key, and those keys are locked with this master key.
#   ⚠️  Never delete or replace this secret once documents exist — without it they can't be opened.
# It also writes the key into apps/api/.env (git-ignored) for local development. Nothing is printed.
set -euo pipefail

PROJECT="abhisphere-1289"
cd "$(dirname "$0")/.."

if gcloud secrets describe vault-master-key --project "$PROJECT" >/dev/null 2>&1; then
  echo "Already set up (secret vault-master-key exists). Nothing changed."
  exit 0
fi

umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
openssl rand -base64 32 | tr -d '\n' > "$TMP/key"

gcloud secrets create vault-master-key --project "$PROJECT" --data-file="$TMP/key"
SA="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')-compute@developer.gserviceaccount.com"
gcloud secrets add-iam-policy-binding vault-master-key --project "$PROJECT" \
  --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor >/dev/null

touch apps/api/.env
grep -v '^VAULT_MASTER_KEY=' apps/api/.env > apps/api/.env.tmp || true
printf 'VAULT_MASTER_KEY=%s\n' "$(cat "$TMP/key")" >> apps/api/.env.tmp
mv apps/api/.env.tmp apps/api/.env

echo
echo "✅ Vault master key is set up (Secret Manager: vault-master-key)."
echo "   Next: ask Claude to deploy."
