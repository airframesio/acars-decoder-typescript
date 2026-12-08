import { describe, expect, test } from '@jest/globals';
import { DecodeResult } from '../DecoderPluginInterface';
import { Pdu } from './miam';
import { dispatchMiamApp, encryptedLength, isText } from './miam_apps';

const result = (): DecodeResult => ({
  decoded: true,
  decoder: { name: 'test', type: 'pattern-match', decodeLevel: 'partial' },
  formatted: { description: 'MIAM Message', items: [] },
  raw: {},
  remaining: {},
});

const pdu = (appId: string, text: string, whole = true): Pdu => ({
  version: 2,
  crc: 0,
  crcOk: whole,
  complete: whole,
  compression: 0,
  encoding: 0,
  msgNum: 0,
  ackOptions: 0,
  non_acars: { appId, data: new TextEncoder().encode(text), text },
});

describe('dispatchMiamApp', () => {
  test('passes the text of an application it has no handler for', () => {
    const r = result();
    expect(dispatchMiamApp(r, pdu('2AC', '{"apt":"EDDM"}'), '')).toBe(false);
    expect(r.formatted.items.map((i) => i.code)).toEqual(['TEXT']);
    expect(r.remaining.text).toBe('{"apt":"EDDM"}');
  });

  test('passes the text when the handler does not recognise the body', () => {
    const r = result();
    const text = '04EP24ENGMEDDMN58473E010180175';
    dispatchMiamApp(r, pdu('0TU', text), '');
    expect(r.formatted.description).toBe('MIAM Message');
    expect(r.formatted.items.map((i) => i.code)).toEqual(['TEXT']);
    expect(r.raw.weather_observations).toBeUndefined();
  });

  test('reads a weather observation whatever its last fields hold', () => {
    const r = result();
    dispatchMiamApp(
      r,
      pdu('0TU', '04EP07EDDFLSZHN47280E00833417010137P180315006GXXXX214AZOF;J'),
      '',
    );
    expect(r.raw.weather_observations).toEqual([
      {
        latitude: 47.46667,
        longitude: 8.55667,
        day: 7,
        time: 17 * 3600 + 60,
        altitude: 1370,
        temperature: 18,
        windDirection: 315,
        windSpeed: 6,
      },
    ]);
    expect(r.remaining.text).toBe('04EP/G XXXX 21 4A ZOF;J');
  });

  test('routes only whole bodies', () => {
    const r = result();
    const text = '04EP24ENGMEDDMN58473E01018017503341M540259083GXXXX2500B03QR';
    dispatchMiamApp(r, pdu('0TU', text, false), 'PAYLOAD');
    expect(r.formatted.items).toEqual([]);
    expect(r.remaining.text).toBe(text + '/incomplete');
  });
});

describe('encryptedLength', () => {
  const envelope = (ct: number, trailer = true) => {
    const inner = [0x0a, 16, ...new Array(16).fill(7), 0x10, 1, 0x1a, 1, 0x41];
    const out = [
      0x0a,
      inner.length,
      ...inner,
      0x12,
      ct,
      ...new Array(ct).fill(9),
    ];
    if (trailer) out.push(0x1a, 2, 1, 2);
    return Uint8Array.from(out);
  };

  test('reads the ciphertext size of an envelope', () => {
    expect(encryptedLength(envelope(32))).toBe(32);
    expect(encryptedLength(envelope(16, false))).toBe(16);
  });

  test('rejects anything else', () => {
    expect(encryptedLength(envelope(30))).toBeUndefined(); // not whole blocks
    expect(
      encryptedLength(new TextEncoder().encode('04EP24ENGM')),
    ).toBeUndefined();
    expect(encryptedLength(envelope(32).subarray(0, 40))).toBeUndefined();
  });
});

describe('isText', () => {
  test('accepts text with line breaks and rejects control bytes', () => {
    expect(isText('04EP24\r\nN5847')).toBe(true);
    expect(isText('\u0001\u0002')).toBe(false);
    expect(isText('ab\ufffd')).toBe(false);
  });
});
