/**
 * Markdown → plain text that sounds right when read aloud.
 * "**Objective:** do X" → "Objective: do X"
 */
export function toSpeakableText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " (code block) ") // don't read code character by character
    .replace(/`([^`]*)`/g, "$1") // `inline code` → inline code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images → nothing
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // [link text](url) → link text
    .replace(/^#{1,6}\s+/gm, "") // # Heading → Heading
    .replace(/^\s*[-*+]\s+/gm, "") // "* item" / "- item" → item
    .replace(/^\s*\d+\.\s+/gm, "") // "1. item" → item
    .replace(/(\*\*|__)(.*?)\1/g, "$2") // **bold** → bold
    .replace(/(\*|_)(.*?)\1/g, "$2") // *italic* → italic
    .replace(/\n{2,}/g, ". ") // paragraph break → pause
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Split into sentences so each one becomes its own utterance
 * (Chrome tends to stop a single long utterance after ~15s).
 * Also splits on "।" (Hindi/Devanagari full stop).
 */
export function splitIntoSentences(text: string): string[] {
  const parts = text.match(/[^.!?।]+[.!?।]*/g) ?? [];
  return parts.map((s) => s.trim()).filter(Boolean);
}
