#!/usr/bin/env node
/**
 * Copies Firebase Admin credentials from a downloaded service-account JSON
 * into apps/api/.env — without the key ever being printed, copied or pasted.
 *
 * Usage:
 *   node scripts/set-firebase-admin-env.mjs ~/Downloads/<project>-firebase-adminsdk-xxxx.json
 *   (then delete the JSON file)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const jsonPath = process.argv[2];
if (!jsonPath) {
  console.error('Usage: node scripts/set-firebase-admin-env.mjs <service-account.json>');
  process.exit(1);
}

const sa = JSON.parse(readFileSync(jsonPath, 'utf8'));
for (const k of ['project_id', 'client_email', 'private_key']) {
  if (!sa[k]) {
    console.error(`JSON is missing "${k}" — is this a service-account key file?`);
    process.exit(1);
  }
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = resolve(root, 'apps/api/.env');
const examplePath = resolve(root, 'apps/api/.env.example');
let env = readFileSync(existsSync(envPath) ? envPath : examplePath, 'utf8');

// .env stores the key on one line with literal "\n"; firebase.service.ts turns them back into newlines.
const values = {
  FIREBASE_ADMIN_PROJECT_ID: sa.project_id,
  FIREBASE_ADMIN_CLIENT_EMAIL: sa.client_email,
  FIREBASE_ADMIN_PRIVATE_KEY: `"${sa.private_key.replace(/\n/g, '\\n')}"`,
};

for (const [key, value] of Object.entries(values)) {
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, 'm');
  // function replacer so "$" characters in the value are never treated specially
  env = re.test(env) ? env.replace(re, () => line) : `${env.trimEnd()}\n${line}\n`;
}

writeFileSync(envPath, env, { mode: 0o600 }); // readable only by you
console.log(`✅ Updated apps/api/.env for project "${sa.project_id}"`);
console.log(`   client_email:   ${sa.client_email}`);
console.log(`   private_key_id: ${sa.private_key_id ?? '(unknown)'}  (key itself not shown)`);
console.log('👉 Now delete the JSON file.');
