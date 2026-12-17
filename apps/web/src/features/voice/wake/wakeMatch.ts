/**
 * 👂 Did that sentence call the assistant? "Hey Aura, what's due today" → { rest: "what's due today" }.
 * Speech recognition hears names loosely ("hey ora", "hey hora", "hey or a"), so we match by sound-alike:
 * a small spelling distance, and two short words glued together.
 * To avoid waking for a TV in the room: needs "hey / hi / ok / hello" before the name,
 * or the name ALONE (up to 3 words).
 */
const GREET = new Set(["hey", "hi", "hai", "ok", "okay", "hello", "helo", "he", "a"]);

function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return d[b.length];
}

const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** how it SOUNDS, roughly: no "h", vowel groups → "a", doubles → one ("hora"/"ora"/"aura" → "ara", "abby"/"abhi" → "aba") */
const sound = (w: string) =>
  w
    .replace(/h/g, "")
    .replace(/[aeiouy]+/g, "a")
    .replace(/(.)\1+/g, "$1");

/** how many words (1 or 2) at position i sound like the name; 0 = no */
function nameAt(words: string[], i: number, name: string): number {
  const target = sound(name);
  const max = target.length >= 5 ? 2 : target.length >= 3 ? 1 : 0;
  if (GREET.has(words[i])) return 0; // "hey" / "okay" are never part of the name
  // must START with the same sound ("there" ≠ "aura"), then be close
  const d = (w?: string) => (w && sound(w)[0] === target[0] ? distance(sound(w), target) : Infinity);
  const one = d(words[i]);
  const two = words[i + 1] ? d(words[i] + words[i + 1]) : Infinity; // "or a" → "ora"
  if (two <= max && two < one) return 2;
  if (one <= max) return 1;
  return 0;
}

export function wakeMatch(text: string, assistantName: string): { rest: string } | null {
  const name = clean(assistantName).replace(/\s/g, "");
  if (name.length < 2) return null;
  const words = clean(text).split(" ").filter(Boolean);
  // the same words with their original capitals, for the question that follows
  const original = text
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s'?]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const n = nameAt(words, i, name);
    if (!n) continue;
    const greeted = i > 0 && GREET.has(words[i - 1]);
    const alone = i === 0 && words.length <= 3;
    if (greeted || alone) return { rest: (original.length === words.length ? original : words).slice(i + n).join(" ") };
  }
  return null;
}
