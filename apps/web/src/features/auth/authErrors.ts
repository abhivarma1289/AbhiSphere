/** Firebase error codes → friendly words (never show "auth/invalid-credential" to a person). */
const MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "Email or password is not right. Please try again.",
  "auth/wrong-password": "Email or password is not right. Please try again.",
  "auth/user-not-found": "No account with this email yet — sign up instead?",
  "auth/invalid-email": "That doesn't look like an email address.",
  "auth/email-already-in-use": "An account with this email already exists — log in instead.",
  "auth/weak-password": "Please use a stronger password (at least 6 characters).",
  "auth/too-many-requests": "Too many tries. Please wait a minute and try again.",
  "auth/network-request-failed": "No internet connection. Check your network and try again.",
  "auth/popup-closed-by-user": "The Google window was closed before finishing.",
  "auth/cancelled-popup-request": "The Google window was closed before finishing.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups and try again.",
  "auth/unauthorized-domain": "Google sign-in isn't enabled for this address yet.",
};

export function friendlyAuthError(err: unknown, fallback: string): string {
  const code = typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "";
  return MESSAGES[code] ?? fallback;
}
