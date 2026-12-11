#!/usr/bin/env bash
# One-time: copy your local database (Docker) into MongoDB Atlas.
# Usage:  ./scripts/copy-db-to-atlas.sh "mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/abhisphere?retryWrites=true&w=majority"
set -uo pipefail
ATLAS_URI="${1:?Pass your Atlas connection string (in quotes) as the first argument}"

if [[ "$ATLAS_URI" == *"YOURPASSWORD"* || "$ATLAS_URI" == *"<db_password>"* ]]; then
  echo "❌ The string still has the placeholder password — put your real Atlas password in it."
  exit 1
fi

echo "1/2 Exporting the local database…"
if ! docker exec abhisphere-mongo sh -c 'rm -rf /tmp/dump && mongodump --uri "mongodb://localhost:27017/abhisphere?directConnection=true" --out /tmp/dump --quiet'; then
  echo "❌ Export failed — is Docker running and the 'abhisphere-mongo' container up? (docker compose up -d)"
  exit 1
fi

echo "2/2 Importing into Atlas…"
# the string ends in /abhisphere → restore that database's folder straight into it
OUT=$(docker exec abhisphere-mongo mongorestore --uri "$ATLAS_URI" --drop /tmp/dump/abhisphere 2>&1)
CODE=$?
echo "$OUT" | grep -E "restored successfully|failed|error|Error" | grep -v -i "password"
RESTORED=$(echo "$OUT" | grep -oE "[0-9]+ document\(s\) restored successfully" | grep -oE "^[0-9]+")

if [[ $CODE -eq 0 && "${RESTORED:-0}" -gt 0 ]]; then
  docker exec abhisphere-mongo rm -rf /tmp/dump
  echo "✅ Copied ${RESTORED} documents. (Search indexes are created by the API on its first start.)"
else
  echo
  echo "❌ Import failed (${RESTORED:-0} documents copied). Most common reasons:"
  echo "   • 'authentication failed'  → wrong username/password in the string"
  echo "   • 'timed out' / 'server selection' → Atlas → Network Access → Allow access from anywhere"
  echo "   • special characters in the password (@ : / ? # %) need encoding — tell Claude"
  exit 1
fi
