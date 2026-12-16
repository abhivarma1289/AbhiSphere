import { useCallback } from "react";
import { useLocation, useNavigate, type NavigateOptions } from "react-router-dom";

/** "/dashboard/notes/123" → 3 levels deep (query/hash ignored) */
const depth = (path: string) => path.split(/[?#]/)[0].split("/").filter(Boolean).length;

/**
 * Like useNavigate(), but every page change is a smooth View Transition (CSS in index.css).
 * 📱 On phones the direction matters, like native apps:
 *   deeper  (Notes → a note)   → "forward": the new screen slides in from the right
 *   shallower (a note → Notes) → "back":    the screen slides away to the right
 *   same level (tab → tab)     → a soft cross-fade
 */
export function useSmoothNavigate() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return useCallback(
    (to: string, { direction, ...options }: NavigateOptions & { direction?: "forward" | "back" } = {}) => {
      const from = depth(pathname);
      const next = depth(to);
      const root = document.documentElement;
      // swiping between tabs passes its own direction (→ the pages slide sideways)
      root.dataset.nav = direction ?? (next > from ? "forward" : next < from ? "back" : "fade");
      navigate(to, { viewTransition: true, ...options });
      // links elsewhere (tabs, sidebar) should cross-fade, so reset after this transition
      window.setTimeout(() => delete root.dataset.nav, 800);
    },
    [navigate, pathname],
  );
}
