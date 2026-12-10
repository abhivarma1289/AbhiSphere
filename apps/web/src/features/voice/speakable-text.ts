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
    .replace(/\s?\[\d+\]/g, "") // [1] citation markers → silent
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

/**
 * Which voice to use for this text: the SCRIPT decides (a Hindi note gets a Hindi
 * voice even if "I speak" is English); plain Latin text → English in the user's accent.
 */
export function langForText(text: string, preferred: string): string {
  if (/[\u0C00-\u0C7F]/.test(text)) return "te-IN"; // Telugu script
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta-IN"; // Tamil script
  if (/[\u0900-\u097F]/.test(text)) return "hi-IN"; // Devanagari (Hindi)
  return preferred.startsWith("en") ? preferred : "en-IN";
}
