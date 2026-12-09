import {
  BadRequestException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';

/** Images are read with OCR (AI). We trust the EXTENSION, not the browser's mimetype. */
const IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic', // iPhone photos
  '.heif': 'image/heif',
};

/** Voice recordings: browser mimetype → [file extension, the type we serve it as]. */
const AUDIO_TYPES: Record<string, [string, string]> = {
  'audio/webm': ['.webm', 'audio/webm'], // Chrome / Android
  'audio/mp4': ['.m4a', 'audio/mp4'], // iPhone Safari (and new Chrome)
  'audio/x-m4a': ['.m4a', 'audio/mp4'],
  'audio/aac': ['.m4a', 'audio/mp4'],
  'audio/ogg': ['.ogg', 'audio/ogg'], // Firefox
  'audio/mpeg': ['.mp3', 'audio/mpeg'],
  'audio/wav': ['.wav', 'audio/wav'],
  'audio/x-wav': ['.wav', 'audio/wav'],
};

/** "audio/webm;codecs=opus" → { ext: ".webm", mimeType: "audio/webm" } — or null if not audio we accept. */
export function audioTypeOf(
  mimetype: string,
): { ext: string; mimeType: string } | null {
  const base = mimetype.split(';')[0].trim().toLowerCase();
  const found = AUDIO_TYPES[base];
  return found ? { ext: found[0], mimeType: found[1] } : null;
}

/** What we accept, by file extension. */
export const SUPPORTED_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.txt',
  '.md',
  ...Object.keys(IMAGE_TYPES),
];

/** Scanned PDFs longer than this are refused (OCR is slow + uses AI quota). */
const MAX_OCR_PAGES = 20;

/** Fewer real characters than this per page → the PDF is a scan (just pictures). */
const MIN_CHARS_PER_PAGE = 20;

/** Reads text from a picture/scan (OcrService.readText). Passed in so this file stays AI-free. */
export type OcrFn = (file: {
  buffer: Buffer;
  mimeType: string;
}) => Promise<string>;

export interface ExtractedText {
  text: string;
  ocr: boolean; // true = the text was read from an image by AI
}

/** Max upload size (bytes) — also enforced by multer in the controller. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

/** Max extracted text — protects the embedding quota (~300 chunks of 1000 chars). */
const MAX_TEXT_CHARS = 300_000;

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot).toLowerCase();
}

/**
 * File → plain text. Throws a clear 4xx error for anything we can't read.
 * Cheap first: a PDF's own text layer (free, instant). OCR (AI) only for
 * images and scanned PDFs — one image costs ~13× more tokens than its text.
 */
export async function extractText(
  file: UploadedFileLike,
  ocr: OcrFn,
): Promise<ExtractedText> {
  const ext = extensionOf(file.originalname);
  let text: string;
  let usedOcr = false;

  switch (ext) {
    case '.pdf': {
      let pageCount = 0;
      const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
      try {
        const result = await parser.getText();
        // one block per page, separated by a blank line (keeps pages apart for chunking)
        text = result.pages.map((p) => p.text).join('\n\n');
        pageCount = result.pages.length;
      } catch {
        throw new UnprocessableEntityException(
          'Could not read this PDF (it may be damaged or password-protected).',
        );
      } finally {
        await parser.destroy();
      }
      // no real text layer → it's a scan → OCR the whole PDF
      if (text.replace(/\s/g, '').length < MIN_CHARS_PER_PAGE * pageCount) {
        if (pageCount > MAX_OCR_PAGES) {
          throw new PayloadTooLargeException(
            `This looks like a scanned PDF with ${pageCount} pages. Text recognition supports up to ${MAX_OCR_PAGES} pages — split it into smaller files.`,
          );
        }
        text = await ocr({ buffer: file.buffer, mimeType: 'application/pdf' });
        usedOcr = true;
      }
      break;
    }
    case '.docx': {
      try {
        text = (await mammoth.extractRawText({ buffer: file.buffer })).value;
      } catch {
        throw new UnprocessableEntityException(
          'Could not read this Word file.',
        );
      }
      break;
    }
    case '.txt':
    case '.md':
      text = file.buffer.toString('utf8');
      break;
    default:
      if (IMAGE_TYPES[ext]) {
        text = await ocr({ buffer: file.buffer, mimeType: IMAGE_TYPES[ext] });
        usedOcr = true;
        break;
      }
      throw new BadRequestException(
        `Unsupported file type. Upload one of: ${SUPPORTED_EXTENSIONS.join(', ')}`,
      );
  }

  // collapse 3+ blank lines (Word adds many) into one blank line
  text = text.replace(/\n{3,}/g, '\n\n').trim();

  if (!text) {
    throw new UnprocessableEntityException(
      usedOcr
        ? 'No readable text found in this scan or photo. Try a clearer, well-lit picture.'
        : 'No text found in this file.',
    );
  }
  if (text.length > MAX_TEXT_CHARS) {
    throw new PayloadTooLargeException(
      `This document is too long (${text.length.toLocaleString()} characters, max ${MAX_TEXT_CHARS.toLocaleString()}).`,
    );
  }
  return { text, ocr: usedOcr };
}

/**
 * The Content-Type we SERVE a stored file with — decided by OUR list, never by the
 * browser's upload mimetype (a file claiming "text/html" must not run as a web page).
 */
export function safeContentType(fileName: string): string {
  const ext = extensionOf(fileName);
  if (IMAGE_TYPES[ext]) return IMAGE_TYPES[ext];
  const audio = Object.values(AUDIO_TYPES).find(([e]) => e === ext);
  if (audio) return audio[1];
  switch (ext) {
    case '.pdf':
      return 'application/pdf';
    case '.docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case '.txt':
    case '.md':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream'; // unknown → download only, never rendered
  }
}

/** "Home-Insurance_2026.pdf" → "Home-Insurance_2026" */
export function titleFromFileName(name: string): string {
  const ext = extensionOf(name);
  const base = ext ? name.slice(0, -ext.length) : name;
  return base.trim().slice(0, 160) || 'Untitled document';
}
