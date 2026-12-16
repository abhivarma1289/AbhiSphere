import { randomBytes } from 'crypto';
import { open, openText, seal, sealText } from './vault-crypto';

describe('vault crypto', () => {
  const master = randomBytes(32);

  it('a file comes back exactly, and the stored bytes are not the file', () => {
    const file = Buffer.from('%PDF-1.7 my passport scan …'.repeat(100));
    const s = seal(master, file);
    expect(s.data.equals(file)).toBe(false);
    expect(s.data.includes(Buffer.from('passport'))).toBe(false);
    expect(open(master, s).equals(file)).toBe(true);
  });

  it('the same file encrypts differently every time (own key + nonce)', () => {
    const f = Buffer.from('same');
    expect(seal(master, f).data.equals(seal(master, f).data)).toBe(false);
  });

  it('a wrong master key cannot open it', () => {
    const s = seal(master, Buffer.from('secret'));
    expect(() => open(randomBytes(32), s)).toThrow();
  });

  it('a changed byte is detected (tampering)', () => {
    const s = seal(master, Buffer.from('aadhaar 1234 5678 9012'));
    s.data[0] ^= 1;
    expect(() => open(master, s)).toThrow();
  });

  it('text secrets round-trip and are unreadable when stored', () => {
    const packed = sealText(master, 'ABCDE1234F');
    expect(packed).not.toContain('ABCDE1234F');
    expect(openText(master, packed)).toBe('ABCDE1234F');
  });
});
