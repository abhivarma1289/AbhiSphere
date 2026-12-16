import { createContext, useContext, useEffect } from "react";
import type { ReactNode } from "react";

/**
 * Lets a page put its own title and icons into the app's TOP BAR
 * (e.g. AI Chat: "New chat" title + chats list + new chat buttons).
 */
export type HeaderConfig = { title?: string; actions?: ReactNode };

export const HeaderContext = createContext<(config: HeaderConfig) => void>(() => {});

/** Call from a page; cleared automatically when the page unmounts. Pass `deps` like useEffect. */
export function usePageHeader(config: HeaderConfig, deps: unknown[]) {
  const set = useContext(HeaderContext);
  useEffect(() => {
    set(config);
    return () => set({});
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
