#!/usr/bin/env bash
# 📞 ONE-TIME setup for phone-call reminders (Twilio). Run it yourself:
#     ./scripts/setup-twilio.sh
#
# Asks for your Twilio Account SID, Auth Token (hidden while you type) and your Twilio phone number,
# and stores them in Google Secret Manager. Nothing is printed, nothing is saved in the repo.
# Run it again any time to change them (it adds a new version).
set -euo pipefail

PROJECT="abhisphere-1289"
cd "$(dirname "$0")/.."

echo "Find these at console.twilio.com → Account Info (home page)."
read -r -p "Account SID (starts with AC): " SID
read -r -s -p "Auth Token (hidden): " TOKEN; echo
read -r -p "Your Twilio phone number, e.g. +12025550123: " FROM

[[ "$SID" =~ ^AC[0-9a-fA-F]{32}$ ]] || { echo "❌ That doesn't look like an Account SID (AC + 32 characters)."; exit 1; }
[[ ${#TOKEN} -ge 32 ]] || { echo "❌ The Auth Token looks too short."; exit 1; }
[[ "$FROM" =~ ^\+[1-9][0-9]{7,14}$ ]] || { echo "❌ The phone number must look like +12025550123."; exit 1; }

SA="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')-compute@developer.gserviceaccount.com"
put() { # name value
  if gcloud secrets describe "$1" --project "$PROJECT" >/dev/null 2>&1; then
    printf '%s' "$2" | gcloud secrets versions add "$1" --project "$PROJECT" --data-file=- >/dev/null
  else
    printf '%s' "$2" | gcloud secrets create "$1" --project "$PROJECT" --data-file=- >/dev/null
    gcloud secrets add-iam-policy-binding "$1" --project "$PROJECT" \
      --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor >/dev/null
  fi
}
put twilio-account-sid "$SID"
put twilio-auth-token "$TOKEN"
put twilio-from "$FROM"
unset TOKEN

echo
echo "✅ Twilio is set up (Secret Manager: twilio-account-sid, twilio-auth-token, twilio-from)."
echo "   Next: ask Claude to deploy, then add YOUR mobile number in the app (Profile → Phone-call reminders)."
