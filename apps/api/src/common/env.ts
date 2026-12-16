/**
 * Fail FAST with a clear message if a setting is missing — instead of crashing later
 * on the first request ("Cannot read properties of undefined…").
 */
export function validateEnv() {
  const env = process.env;
  const missing: string[] = [];
  for (const key of ['MONGO_URI', 'GEMINI_API_KEY'])
    if (!env[key]) missing.push(key);

  const production = env.NODE_ENV === 'production';
  if (production && !env.CORS_ORIGIN)
    missing.push(
      'CORS_ORIGIN (your web app address, e.g. https://xyz.web.app)',
    );

  // Firebase Admin: a service-account key in env, OR Google's built-in identity (Cloud Run)
  const hasKey =
    env.FIREBASE_ADMIN_PROJECT_ID &&
    env.FIREBASE_ADMIN_CLIENT_EMAIL &&
    env.FIREBASE_ADMIN_PRIVATE_KEY;
  const onGoogleCloud = !!env.K_SERVICE; // Cloud Run sets K_SERVICE
  if (!hasKey && !onGoogleCloud && !env.GOOGLE_APPLICATION_CREDENTIALS) {
    missing.push(
      'FIREBASE_ADMIN_* (or run on Cloud Run, which logs in to Firebase by itself)',
    );
  }

  if (missing.length) {
    throw new Error(
      `Missing settings — the API can't start:\n  - ${missing.join('\n  - ')}`,
    );
  }
}
