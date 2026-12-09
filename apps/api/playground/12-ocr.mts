import { GoogleGenAI } from "@google/genai";
import { readFile } from "node:fs/promises";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = process.env.AI_CHAT_MODEL ?? "gemini-3.5-flash-lite";

// Which file to read. Default = a made-up café bill (an IMAGE — no text layer at all).
// Try your own later:  node ... playground/12-ocr.mts playground/samples/my-scan.pdf
// 🔒 Only NON-sensitive files (no Aadhaar/PAN/bank/work docs) — this goes to the free tier.
const FILE = process.argv[2] ?? "playground/samples/sample-bill.png";

// ── helper (given) ───────────────────────────────────────────────────
function mimeTypeOf(path: string): string {
  const ext = path.slice(path.lastIndexOf(".")).toLowerCase();
  const types: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
  };
  const type = types[ext];
  if (!type) throw new Error(`Unsupported file: ${ext}`);
  return type;
}

// ── PART 1: the OCR prompt ───────────────────────────────────────────
// Strict rules = a photocopier, not a writer. Each line blocks one bad habit.
const OCR_PROMPT = `Extract ALL the text from this document.
Rules:
- Copy it EXACTLY as written: same words, numbers, spelling and line breaks.
- Do NOT summarize, explain, translate or correct anything.
- Do NOT add any intro like "Here is the text:".
- If a part is unreadable, write [unreadable] — never guess.
- If there is no text at all, reply with exactly: NO_TEXT`;

// ── PART 2: send FILE + PROMPT to Gemini ─────────────────────────────
/**
 * Before: every request was text only →  contents: "hello"
 * Now (multimodal): ONE user message with TWO parts — the file and the text.
 * base64 = the file's bytes written as plain letters, so they fit inside JSON.
 */
async function ocr(path: string): Promise<{ text: string; tokens: number }> {
  const bytes = await readFile(path);
  const res = await ai.models.generateContent({
    model: MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: mimeTypeOf(path), data: bytes.toString("base64") } }, // the "photo"
          { text: OCR_PROMPT }, // the instruction
        ],
      },
    ],
    config: { temperature: 0 }, // no creativity — we want a copy, not a story
  });
  return {
    text: (res.text ?? "").trim(),
    tokens: res.usageMetadata?.promptTokenCount ?? 0,
  };
}

// ── RUN ──────────────────────────────────────────────────────────────
const started = Date.now();
const { text, tokens } = await ocr(FILE);
console.log(`── OCR of ${FILE} (${Date.now() - started} ms, ${text.length} chars, ${tokens} input tokens) ──`);
console.log(text === "NO_TEXT" ? "(no text found in this file)" : text);
