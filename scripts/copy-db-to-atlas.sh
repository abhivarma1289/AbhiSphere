#!/usr/bin/env bash
# One-time: copy your local database (Docker) into MongoDB Atlas.
# Usage:  ./scripts/copy-db-to-atlas.sh "mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/abhisphere"
set -euo pipefail
ATLAS_URI="${1:?Pass your Atlas connection string (in quotes) as the first argument}"

echo "1/2 Exporting the local database…"
docker exec abhisphere-mongo sh -c 'rm -rf /tmp/dump && mongodump --uri "mongodb://localhost:27017/abhisphere?directConnection=true" --out /tmp/dump --quiet'
echo "2/2 Importing into Atlas…"
docker exec abhisphere-mongo mongorestore --uri "$ATLAS_URI" --nsInclude 'abhisphere.*' /tmp/dump --quiet
docker exec abhisphere-mongo rm -rf /tmp/dump
echo "✅ Copied. (Search indexes are created by the API on its first start.)"
