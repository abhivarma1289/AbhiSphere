/**
 * 🔄 After a new version is deployed, a page opened BEFORE it still asks for the old code files
 * (their names change every build) → "Failed to fetch dynamically imported module".
 * When that happens: reload once to get the new version (never in a loop).
 */
const KEY = "aura.staleReloadAt";

export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 30_000) return false; // just tried → don't loop
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* storage blocked → still reload once */
  }
  window.location.reload();
  return true;
}

export const isStaleChunkError = (e: unknown) =>
  /dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch dynamically/i.test(
    e instanceof Error ? e.message : String(e),
  );

export function watchForNewVersion() {
  // Vite tells us when a lazy file can't be loaded
  window.addEventListener("vite:preloadError", (e) => {
    if (reloadForNewVersion()) e.preventDefault();
  });
  window.addEventListener("unhandledrejection", (e) => {
    if (isStaleChunkError(e.reason)) reloadForNewVersion();
  });
}
