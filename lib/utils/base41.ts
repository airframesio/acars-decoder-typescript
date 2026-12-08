/**
 * Base-41 text as some MIAM single transfers carry it (instead of ascii85):
 * every three characters are one big-endian 16-bit word,
 * c1 * 1681 + c2 * 41 + c3, over the alphabet below.
 */
export const BASE41_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ:()*+';

const INDEX: Record<string, number> = Object.fromEntries(
  [...BASE41_ALPHABET].map((c, i) => [c, i]),
);

/**
 * Decodes the whole words of a base-41 run. Characters after the last whole
 * word are ignored. Returns null when a character is outside the alphabet or
 * a word is larger than 16 bits.
 */
export function base41Decode(input: string): Uint8Array | null {
  const words = Math.floor(input.length / 3);
  const out = new Uint8Array(words * 2);
  for (let i = 0; i < words; i++) {
    const a = INDEX[input[3 * i]];
    const b = INDEX[input[3 * i + 1]];
    const c = INDEX[input[3 * i + 2]];
    if (a === undefined || b === undefined || c === undefined) return null;
    const v = a * 1681 + b * 41 + c;
    if (v > 0xffff) return null;
    out[2 * i] = v >> 8;
    out[2 * i + 1] = v & 0xff;
  }
  return out;
}
