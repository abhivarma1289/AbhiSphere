import {
  BadRequestException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';

/** What we accept, by file extension. */
export const SUPPORTED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'] as const;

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
 * (Scanned PDFs have NO text layer → 422 for now; OCR comes later in L3.)
 */
export async function extractText(file: UploadedFileLike): Promise<string> {
  const ext = extensionOf(file.originalname);
  let text: string;

  switch (ext) {
    case '.pdf': {
      const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
      try {
        const result = await parser.getText();
        // one block per page, separated by a blank line (keeps pages apart for chunking)
        text = result.pages.map((p) => p.text).join('\n\n');
      } catch {
        throw new UnprocessableEntityException(
          'Could not read this PDF (it may be damaged or password-protected).',
        );
      } finally {
        await parser.destroy();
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
      throw new BadRequestException(
        `Unsupported file type. Upload one of: ${SUPPORTED_EXTENSIONS.join(', ')}`,
      );
  }

  // collapse 3+ blank lines (Word adds many) into one blank line
  text = text.replace(/\n{3,}/g, '\n\n').trim();

  if (!text) {
    throw new UnprocessableEntityException(
      'No text found in this file. If it is a scanned PDF, text recognition (OCR) is coming soon.',
    );
  }
  if (text.length > MAX_TEXT_CHARS) {
    throw new PayloadTooLargeException(
      `This document is too long (${text.length.toLocaleString()} characters, max ${MAX_TEXT_CHARS.toLocaleString()}).`,
    );
  }
  return text;
}

/** "Home-Insurance_2026.pdf" → "Home-Insurance_2026" */
export function titleFromFileName(name: string): string {
  const ext = extensionOf(name);
  const base = ext ? name.slice(0, -ext.length) : name;
  return base.trim().slice(0, 160) || 'Untitled document';
}
