/**
 * 🔎 Simple word search for my own data (expenses, loans, chats) — runs in the database, no AI.
 * "ravi kirana" → every word must appear somewhere (any order, any case, part of a word is fine,
 * works for Telugu / Hindi too).
 */
export const escapeRegex = (s: string) =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** the words of a query (max 6, each 1–40 chars) */
export function queryWords(q: string): string[] {
  return q
    .trim()
    .split(/\s+/)
    .map((w) => w.slice(0, 40))
    .filter(Boolean)
    .slice(0, 6);
}

/** the longest word → one regex the database can use to find candidates */
export function anchorRegex(words: string[]): RegExp {
  const longest = [...words].sort((a, b) => b.length - a.length)[0] ?? '';
  return new RegExp(escapeRegex(longest), 'i');
}

/** do ALL words appear in this text? */
export const hasAll = (text: string, words: string[]) => {
  const t = text.toLowerCase();
  return words.every((w) => t.includes(w.toLowerCase()));
};

/** "…we planned the Goa trip for March…" — a short piece around the first match */
export function snippet(text: string, words: string[], size = 160): string {
  const t = text.replace(/\s+/g, ' ');
  const i = Math.max(
    0,
    ...words
      .map((w) => t.toLowerCase().indexOf(w.toLowerCase()))
      .filter((x) => x >= 0)
      .slice(0, 1),
  );
  const start = Math.max(0, i - size / 3);
  return `${start > 0 ? '…' : ''}${t.slice(start, start + size).trim()}${start + size < t.length ? '…' : ''}`;
}
