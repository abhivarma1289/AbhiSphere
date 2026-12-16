import { useEffect, useRef } from "react";

/**
 * 📱 Makes the phone's BACK gesture/button close the top-most open sheet/dialog
 * (like a real app) instead of leaving the page.
 *
 * How: opening adds a history entry; Back removes it → we close the sheet.
 * Closing with ✕/Save removes that entry ourselves, so history stays clean.
 * Only the TOP sheet closes (e.g. file viewer on top of the note editor).
 */
type Entry = { id: number; close: () => void };
const stack: Entry[] = [];
let nextId = 1;
let ignorePops = 0; // pops WE caused with history.back() — not the user's Back
let listening = false;

function onPopState() {
  if (ignorePops > 0) {
    ignorePops--;
    return;
  }
  const top = stack.pop();
  top?.close();
}

export function useBackButton(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    if (!listening) {
      window.addEventListener("popstate", onPopState);
      listening = true;
    }
    const entry: Entry = { id: nextId++, close: () => closeRef.current() };
    stack.push(entry);
    window.history.pushState({ ...window.history.state, sheet: entry.id }, "");

    return () => {
      const i = stack.indexOf(entry);
      if (i === -1) return; // already closed by Back — its history entry is gone
      stack.splice(i, 1); // closed by ✕ / Save → remove our history entry too
      ignorePops++;
      window.history.back();
    };
  }, [open]);
}
