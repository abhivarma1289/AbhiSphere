import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = "gemini-embedding-2";
const DIMENSIONS = 768;

// A pretend "uploaded document" (made-up policy — 5 different topics in one file)
const DOC = `HOME INSURANCE POLICY — SUMMARY

What is covered: Your home and its contents are covered against fire, theft, lightning and burst water pipes. Jewellery is covered up to Rs 50,000 in total. Electronics like laptops and phones are covered only when they are inside the home.

What is NOT covered: Damage caused by floods, earthquakes or landslides is not covered under this policy. Normal wear and tear, pest damage and anything left outside the house overnight are also excluded.

How to make a claim: Report the loss within 7 days by calling the helpline or using the mobile app. Keep the original bills and take photos of the damage before cleaning up. For theft, a police FIR copy is mandatory.

Payment and renewal: The yearly premium is Rs 6,200 and is due every April 1st. If you renew without any claim in the past year, you get a 10% no-claim discount. A grace period of 15 days is given after the due date.

Contact: Helpline 1800-000-0000 (24x7). Email claims@example-insurance.test. Branch office: 2nd floor, MG Road, Hyderabad.`;

// ── helpers (given) ──────────────────────────────────────────────────
async function embed(texts: string[]): Promise<number[][]> {
  const res = await ai.models.embedContent({
    model: MODEL,
    contents: texts.map((t) => ({ parts: [{ text: t }] })),
    config: { outputDimensionality: DIMENSIONS },
  });
  return (res.embeddings ?? []).map((e) => e.values ?? []);
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

// ── PART 1: the simplest chunker — cut every N characters ────────────
/**
 * Cuts `text` into pieces of `size` characters.
 * Each new piece starts `size - overlap` characters after the previous one,
 * so neighbours SHARE `overlap` characters.
 *
 *   size 10, overlap 3:  "abcdefghijklmnop" → "abcdefghij", "hijklmnop"
 *                                              (start 0)     (start 7)
 */
function chunkByChars(text: string, size: number, overlap: number): string[] {
  // TODO 1:
  //   const chunks: string[] = [];
  //   const step = size - overlap;

  const chunks: string[] = [];
  const step = size - overlap;
  for (let start = 0; start < text.length; start += step) {
    chunks.push(text.slice(start, start + size));
    if (start + size >= text.length) break;
  }
  return chunks;
}

// ── PART 2: a smarter chunker (given — READ it, compare with yours) ──
/**
 * Keeps whole paragraphs together: adds paragraphs to the current chunk
 * until the next one would make it too big, then starts a new chunk.
 * Overlap = the new chunk starts with the LAST paragraph of the previous one.
 */
function chunkByParagraphs(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current: string[] = [];
  for (const p of paragraphs) {
    const candidate = [...current, p].join("\n\n");
    if (current.length > 0 && candidate.length > maxChars) {
      chunks.push(current.join("\n\n"));
      current = [current[current.length - 1], p]; // overlap: carry the last paragraph
      if (current.join("\n\n").length > maxChars) current = [p];
    } else {
      current.push(p);
    }
  }
  if (current.length > 0) chunks.push(current.join("\n\n"));
  return chunks;
}

// ── RUN ──────────────────────────────────────────────────────────────
// TODO 2: print the char-chunks:  chunkByChars(DOC, 200, 40)
//   for each: console.log(`--- chunk ${i + 1} ---\n${chunk}`)
//   👀 LOOK at where the pieces start and end. What's ugly about them?

console.log("\n══════ paragraph chunks (maxChars 400) ══════");
const paraChunks = chunkByParagraphs(DOC, 400);
paraChunks.forEach((c, i) => console.log(`--- chunk ${i + 1} (${c.length} chars) ---\n${c}\n`));

console.log("\n══════ char chunks (size 200, overlap 40) ══════");
const charChunks = chunkByChars(DOC, 200, 40);
charChunks.forEach((c, i) => console.log(`--- chunk ${i + 1} (${c.length} chars) ---\n${c}\n`));
const chunks = paraChunks; // the paragraph chunks are the ones we embed below

// TODO 3: ONE blurry card vs MANY sharp cards
//   const questions = ["Is flood damage covered?", "How many days do I have to report a claim?"];
//   a) const [docVector] = await embed([DOC]);                 ← the whole document, ONE vector
//   b) const chunkVectors = await embed(chunks);               ← one vector PER chunk (one request)
//   c) for each question:
//        const [q] = await embed([question]);
//        print: whole-document score  = cosine(q, docVector).toFixed(3)
//        find the chunk with the HIGHEST cosine(q, chunkVectors[i]) → print its score + its first 80 chars
//   👀 Which score is higher — whole doc or best chunk? And is the best chunk the RIGHT paragraph?

const questions = ["Is flood damage covered?", "How many days do I have to report a claim?"];
{
  const [docVector] = await embed([DOC]);
  const chunkVectors = await embed(chunks);

  for (const question of questions) {
    const [q] = await embed([question]);
    const docScore = cosine(q, docVector);
    let bestChunkIndex = 0;
    let bestChunkScore = -Infinity;
    for (let i = 0; i < chunkVectors.length; i++) {
      const score = cosine(q, chunkVectors[i]);
      if (score > bestChunkScore) {
        bestChunkScore = score;
        bestChunkIndex = i;
      }
    }
    console.log(`\nQuestion: ${question}`);
    console.log(`Whole-document score: ${docScore.toFixed(3)}`);
    console.log(`Best chunk score: ${bestChunkScore.toFixed(3)} (chunk ${bestChunkIndex + 1})`);
    console.log(`Best chunk preview: ${chunks[bestChunkIndex].slice(0, 80)}...`);
  }
}

// ── THINK (answer in chat) ───────────────────────────────────────────
//   1. What's wrong with the char chunks from TODO 2? How does chunkByParagraphs avoid it?
//   2. If a chunk contains only "It is not covered.", why would RAG answer badly with it?
