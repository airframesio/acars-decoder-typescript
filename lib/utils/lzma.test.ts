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

  test('is not whole when the end comes before the size given', () => {
    const sized = (n: string) =>
      hex(STREAM.replace('ffffffffffffffff', n + '00000000000000'));
    expect(lzmaAlone(sized('5e')).complete).toBe(true); // 94 bytes
    const r = lzmaAlone(sized('5f')); // 95 declared, the stream ends at 94
    expect(r.complete).toBe(false);
    expect(text(r.data)).toBe(TEXT);
  });

  test('throws on a stream that unpacks past the output limit', () => {
    // 385 bytes that unpack to 2 MiB of zeros, size not given
    const bomb =
      '5d00008000ffffffffffffffff00006ffdffffa3b7ff473e481572396151b89228e6a38607f9eee41e82d32fc53a3c014bb17ec98a8a4d2fa30dd97fa6e38c231153e05918c5758ae277f8b6947f0c6ac0de744964e2e95c53b204d8f7440cab5f0d6d46e9e5c37688b79657acb64de1691d6ffb4b88106c42cb883f5c008fd04eaf262894711f3d8f24e1709ea7235fec28cb85d195988a7e2a91f22775f719c006984d98fdd8afd5900fc42553f8f591363105a5b0ee6fc1704d470cd19111aaad601dbaceb127185c5986e9665258bee976ac59e4e55b0508f9c7daadfcfb522b74cd1e5b2042f9dd533df82964093b80cb2a6cdfb53bf0c4bd2e5faa0f3e4b664290130eff1093f8717859f80bcdff9528460fa9fc7cdefb9a302e56c08f85f38381c065c42553f8f591363105a5b0ee6fc1704d470cd19111aaad601dbaceb127185c5986e9665258bee976ac59e4e55b0508f9c7daadfcfb522b74cd1e5b2042f9dd533df82964093b80cb2a6cdfb53bf0c4bc640d25d258ffff9a080000';
    expect(() => lzmaAlone(hex(bomb))).toThrow('output too large');
    expect(() => lzmaAlone(hex(STREAM), 50)).toThrow('output too large');
    expect(lzmaAlone(hex(STREAM), 94).data.length).toBe(94);
  });

  test('throws on data that is not LZMA', () => {
    expect(() => lzmaAlone(hex('ff00'))).toThrow();
    expect(() => lzmaAlone(hex('e1' + '00'.repeat(20)))).toThrow();
  });
});
