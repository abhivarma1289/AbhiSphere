import { useEffect, useSyncExternalStore } from "react";
import { FOLDER_EMOJI, FOLDERS, saveVaultFolders, vaultSummary, type CustomFolder } from "./api";

/**
 * 📁 the folder list (built-in + yours), shared by every vault screen.
 * Filled by the vault summary; saving folders updates every screen at once.
 */
let custom: CustomFolder[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function setCustomFolders(list: CustomFolder[]) {
  custom = list;
  loaded = true;
  emit();
}

export async function saveFolders(list: CustomFolder[]) {
  const r = await saveVaultFolders(list);
  setCustomFolders(r.customFolders);
  return r;
}

export const folderEmoji = (name: string) => FOLDER_EMOJI[name] ?? custom.find((c) => c.name === name)?.emoji ?? "📁";

export function useFolders() {
  const mine = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => custom,
  );
  useEffect(() => {
    if (!loaded)
      vaultSummary()
        .then((s) => setCustomFolders(s.customFolders ?? []))
        .catch(() => {});
  }, []);
  // "Other" stays last
  const all = [...FOLDERS.filter((f) => f !== "Other"), ...mine.map((c) => c.name), "Other"];
  return { all, custom: mine, emojiOf: folderEmoji };
}
