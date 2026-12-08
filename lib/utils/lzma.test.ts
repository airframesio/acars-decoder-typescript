import { describe, expect, test } from '@jest/globals';
import { lzmaAlone } from './lzma';

const hex = (h: string) =>
  Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16)));
const text = (b: Uint8Array) => new TextDecoder().decode(b);

// made with Python's lzma module (format "alone", size unknown, end marker)
const TEXT =
  '/WD380,ABCDE,230028,380M50./WD340,ABCDE,231030,340M44./WD300,ABCDE,232031,300M36./DD100024006.';
const STREAM =
  '5d00008000ffffffffffffffff001795c4833101e896b6bceae697b2edd2935e265a0522d05af1428e2e5003f9e75bb2b34f9d48687b3505bc38eb37554bb92708839d1fb657da9b1a721815717dfffe615c00';

describe('lzmaAlone', () => {
  test('decodes a whole stream', () => {
    const r = lzmaAlone(hex(STREAM));
    expect(r.complete).toBe(true);
    expect(text(r.data)).toBe(TEXT);
  });

  test('decodes a cut stream as far as it goes', () => {
    const r = lzmaAlone(hex(STREAM.slice(0, -24)));
    expect(r.complete).toBe(false);
    expect(TEXT.startsWith(text(r.data))).toBe(true);
    expect(r.data.length).toBeGreaterThan(40);
  });

  test('throws on data that is not LZMA', () => {
    expect(() => lzmaAlone(hex('ff00'))).toThrow();
    expect(() => lzmaAlone(hex('e1' + '00'.repeat(20)))).toThrow();
  });
});
