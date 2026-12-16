import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

/**
 * 🔐 Envelope encryption for the Documents vault (Wave 7).
 *
 *   every file / secret text → its OWN random key (DEK, AES-256-GCM)
 *   that DEK → locked ("wrapped") with the MASTER key, which lives only in Secret Manager
 *
 * The database never holds anything readable: a copy of the database alone is useless without the
 * master key. GCM also detects tampering (a changed byte → decrypt fails instead of returning garbage).
 */
export interface Sealed {
  data: Buffer; // the encrypted bytes
  iv: string; // base64 — per-file nonce
  tag: string; // base64 — GCM authentication tag
  key: string; // base64 — the file's DEK, wrapped with the master key (iv | tag | ciphertext)
}

const ALG = 'aes-256-gcm';

export function masterKeyFrom(b64: string | undefined): Buffer | null {
  if (!b64) return null;
  const k = Buffer.from(b64, 'base64');
  return k.length === 32 ? k : null;
}

function gcmEncrypt(key: Buffer, plain: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv(ALG, key, iv);
  const data = Buffer.concat([c.update(plain), c.final()]);
  return { iv, tag: c.getAuthTag(), data };
}

function gcmDecrypt(key: Buffer, iv: Buffer, tag: Buffer, data: Buffer) {
  const d = createDecipheriv(ALG, key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}

export function seal(master: Buffer, plain: Buffer): Sealed {
  const dek = randomBytes(32);
  const file = gcmEncrypt(dek, plain);
  const wrapped = gcmEncrypt(master, dek);
  dek.fill(0); // don't leave the key lying around in memory
  return {
    data: file.data,
    iv: file.iv.toString('base64'),
    tag: file.tag.toString('base64'),
    key: Buffer.concat([wrapped.iv, wrapped.tag, wrapped.data]).toString(
      'base64',
    ),
  };
}

export function open(master: Buffer, s: Sealed): Buffer {
  const w = Buffer.from(s.key, 'base64');
  const dek = gcmDecrypt(
    master,
    w.subarray(0, 12),
    w.subarray(12, 28),
    w.subarray(28),
  );
  try {
    return gcmDecrypt(
      dek,
      Buffer.from(s.iv, 'base64'),
      Buffer.from(s.tag, 'base64'),
      s.data,
    );
  } finally {
    dek.fill(0);
  }
}

/** small secrets (document number, notes) → one base64 string "key.iv.tag.data" for the database */
export function sealText(master: Buffer, text: string): string {
  const s = seal(master, Buffer.from(text, 'utf8'));
  return [s.key, s.iv, s.tag, s.data.toString('base64')].join('.');
}

export function openText(master: Buffer, packed: string): string {
  const [key, iv, tag, data] = packed.split('.');
  return open(master, {
    key,
    iv,
    tag,
    data: Buffer.from(data, 'base64'),
  }).toString('utf8');
}
