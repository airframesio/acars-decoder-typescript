import { describe, expect, test } from '@jest/globals';
import * as pako from 'pako';
import { inflateData } from './compression';

// Creates a valid, non-final uncompressed DEFLATE block containing "A"s.
function storedBlock(length: number): Buffer {
  const block = Buffer.alloc(length + 5, 65);

  block[0] = 0; // Non-final stored block
  block.writeUInt16LE(length, 1);
  block.writeUInt16LE(~length & 0xffff, 3);

  return block;
}

describe('inflateData', () => {
  test('rejects corruption discovered after output was emitted', () => {
    const corrupt = Buffer.concat([
      storedBlock(65535),
      storedBlock(10),
      Buffer.from([0x07]), // Invalid DEFLATE block type
    ]);

    // Verify this fixture actually triggers the reported failure scenario.
    const inflator = new pako.Inflate({ raw: true });
    let emittedBytes = 0;

    inflator.onData = (chunk: Uint8Array) => {
      emittedBytes += chunk.length;
    };

    inflator.push(corrupt, 2);

    expect(emittedBytes).toBeGreaterThan(0);
    expect(inflator.err).not.toBe(0);

    // The helper must discard output when decompression reports an error.
    expect(inflateData(corrupt, true)).toBeUndefined();
  });

  test('decodes valid raw DEFLATE data', () => {
    const original = Buffer.from('ACARS compression regression test');
    const compressed = pako.deflateRaw(original);

    const result = inflateData(compressed, true);

    expect(result).toBeDefined();
    expect(Buffer.from(result!)).toEqual(original);
  });

  test('decodes valid zlib-wrapped data', () => {
    const original = Buffer.from('ACARS compression regression test');
    const compressed = pako.deflate(original);

    const result = inflateData(compressed, false);

    expect(result).toBeDefined();
    expect(Buffer.from(result!)).toEqual(original);
  });

  test('preserves recovery from incomplete streams without errors', () => {
    // Neither block marks the end of the stream.
    const incomplete = Buffer.concat([storedBlock(65535), storedBlock(10)]);

    const result = inflateData(incomplete, true);

    expect(result).toBeDefined();
    expect(Buffer.from(result!)).toEqual(Buffer.alloc(65545, 65));
  });
});
