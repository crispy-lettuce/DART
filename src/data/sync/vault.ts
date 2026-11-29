/**
 * The recovery code is 160 random bits written as 32 letters and digits, shown as
 * eight groups of four. It never leaves the device: the server is sent a key derived
 * from it (a SHA-256 hash), and stores only a hash of that.
 */
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
export const CODE_LENGTH = 32;

export function generateCode(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return out;
}

/** "ABCD-EFGH-…" for showing and copying. */
export function formatCode(code: string): string {
  return (code.match(/.{1,4}/g) ?? []).join('-').toUpperCase();
}

/** Lower-cases and strips spaces and dashes. Returns null if it can't be a recovery code. */
export function normaliseCode(input: string): string | null {
  const c = input.toLowerCase().replace(/[^a-z0-9]/g, '');
  return c.length === CODE_LENGTH && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null;
}

/** The key sent to the server. */
export async function deriveKey(code: string): Promise<string> {
  const data = new TextEncoder().encode(`dart-vault-v1:${code}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
