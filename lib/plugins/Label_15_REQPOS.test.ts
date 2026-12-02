import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

describe('Label_15_REQPOS', () => {
  let decoder: MessageDecoder;

  beforeEach(() => {
    decoder = new MessageDecoder();
  });

  test('decodes a position request', () => {
    const decodeResult = decoder.decode({ label: '15', text: 'REQPOS' });
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.name).toBe('label-15-reqpos');
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Request');
  });

  test('does not decode anything else', () => {
    const decodeResult = decoder.decode({ label: '15', text: 'REQPOS 123' });
    expect(decodeResult.decoder.name).not.toBe('label-15-reqpos');
  });
});
