import { useCallback, useEffect, useState } from "react";
import { getExpenseSettings, saveExpenseSettings } from "./api";
import { CATEGORY_EMOJI, CREDIT_CATEGORIES, DEBIT_CATEGORIES, type ExpenseSettings, type ExpenseType } from "./types";

/**
 * ⚙️ My custom categories + bank accounts, with helpers:
 *   categoriesFor("debit") → built-in spending categories + my own
 *   emojiFor("Pets")       → "🐶"
 */
export function useExpenseSettings() {
  const [settings, setSettings] = useState<ExpenseSettings>({ categories: [], accounts: [] });

  const reload = useCallback(() => {
    getExpenseSettings()
      .then(setSettings)
      .catch(() => {
        /* the built-in ones still work */
      });
  }, []);
  useEffect(reload, [reload]);

  async function save(patch: Partial<ExpenseSettings>) {
    setSettings(await saveExpenseSettings(patch));
  }

  const categoriesFor = (type: ExpenseType) => {
    const builtIn = type === "debit" ? DEBIT_CATEGORIES : CREDIT_CATEGORIES;
    const mine = settings.categories.filter((c) => c.type === type || c.type === "both").map((c) => c.name);
    // my own go just before "Other"
    return [...builtIn.filter((c) => c !== "Other"), ...mine.filter((m) => !builtIn.includes(m)), "Other"];
  };

  const emojiFor = (name: string) => settings.categories.find((c) => c.name === name)?.emoji ?? CATEGORY_EMOJI[name] ?? "💸";

  return { settings, save, reload, categoriesFor, emojiFor };
}
