/**
 * Splits a long text into chunks of at most ~maxChars, keeping meaning together.
 *
 * Same idea as chunkByParagraphs() in playground 11, plus ONE fallback:
 * PDFs often lose their blank lines, so a whole page can look like ONE paragraph.
 * Any "paragraph" longer than maxChars is therefore split into SENTENCES first.
 *
 * Overlap: a new chunk starts with the last piece of the previous one, so a fact
 * sitting on the border is never cut away from its context.
 */
export function chunkText(text: string, maxChars = 1000): string[] {
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  // 1) break any too-long paragraph into sentences (then lines, then hard cuts)
  const pieces: string[] = [];
  for (const p of paragraphs) {
    if (p.length <= maxChars) pieces.push(p);
    else pieces.push(...splitLong(p, maxChars));
  }

  // 2) pack pieces into chunks up to maxChars, carrying the last piece as overlap
  const chunks: string[] = [];
  let current: string[] = [];
  for (const piece of pieces) {
    const candidate = [...current, piece].join('\n\n');
    if (current.length > 0 && candidate.length > maxChars) {
      chunks.push(current.join('\n\n'));
      const last = current[current.length - 1];
      current =
        last.length + piece.length + 2 <= maxChars ? [last, piece] : [piece];
    } else {
      current.push(piece);
    }
  }
  if (current.length > 0) chunks.push(current.join('\n\n'));
  return chunks;
}

/** Too-long text → sentences (or lines) → packed back up to maxChars; hard cut as last resort. */
function splitLong(text: string, maxChars: number): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const out: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if (s.length > maxChars) {
      // one giant "sentence" (tables, no punctuation) → hard cut
      if (buf) out.push(buf);
      buf = '';
      for (let i = 0; i < s.length; i += maxChars)
        out.push(s.slice(i, i + maxChars));
      continue;
    }
    const next = buf ? `${buf} ${s}` : s;
    if (next.length > maxChars) {
      out.push(buf);
      buf = s;
    } else {
      buf = next;
    }
  }
  if (buf) out.push(buf);
  return out;
}
