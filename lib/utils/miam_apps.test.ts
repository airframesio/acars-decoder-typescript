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
    expect(dispatchMiamApp(r, pdu('9ZZ', 'FREE TEXT'), '')).toBe(false);
    expect(r.formatted.items.map((i) => i.code)).toEqual(['TEXT']);
    expect(r.remaining.text).toBe('FREE TEXT');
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

  test('reads FMS wind uplinks', () => {
    const r = result();
    const text =
      '/WD380,TELEM,230028,380M50.VASLA,222030,380M49.BVR,211021,380M49.BBB,157022,380M49.EPKOS,136027,380M50.VIKAS,130028,380M50' +
      '/WD400,TELEM,226035,400M56.VASLA,214033,400M55.BVR,201025,400M55.BBB,157024,400M55.EPKOS,134029,400M55.VIKAS,129030,400M55' +
      '/WD430,TELEM,214045,430M62.VASLA,206037,430M63.BVR,197029,430M63.BBB,158025,430M63.EPKOS,130030,430M62.VIKAS,126030,430M62' +
      '/WD320,TELEM,239024,320M34.VASLA,247019,320M34.BVR,230013,320M33.BBB,218007,320M33.EPKOS,097008,320M34.VIKAS,094010,320M34' +
      '/WD340,TELEM,235026,340M40.VASLA,233021,340M39.BVR,225015,340M39.BBB,176010,340M39.EPKOS,122016,340M39.VIKAS,119018,340M39' +
      '/WD360,TELEM,231026,360M45.VASLA,226026,360M44.BVR,221017,360M44.BBB,160018,360M45.EPKOS,135023,360M45.VIKAS,130023,360M45' +
      '/WD240,TELEM,220013,240M14.VASLA,229012,240M13.BVR,239010,240M13.BBB,303011,240M13.EPKOS,025010,240M13.VIKAS,037012,240M13' +
      '/WD270,TELEM,246015,270M20.VASLA,250014,270M20.BVR,260011,270M20.BBB,294005,270M20.EPKOS,050005,270M20.VIKAS,061006,270M20' +
      '/WD300,TELEM,245020,300M28.VASLA,255017,300M28.BVR,245012,300M29.BBB,249009,300M28.EPKOS,055005,300M29.VIKAS,054006,300M29' +
      '/WD200,TELEM,197011,200M6.VASLA,175011,200M6.BVR,218008,200M5.BBB,288013,200M5.EPKOS,006011,200M5.VIKAS,020012,200M5' +
      '/WD100,TELEM,265002,100P10.VASLA,244009,100P10.BVR,224010,100P10.BBB,233006,100P10.EPKOS,020004,100P10.VIKAS,019005,100P10' +
      '/WD150,TELEM,209009,150P2.VASLA,211012,150P2.BVR,223011,150P2.BBB,237007,150P2.EPKOS,041002,150P2.VIKAS,038004,150P2' +
      '/DD100024006.200047014.310074017.350093026.390111031';
    expect(dispatchMiamApp(r, pdu('0PW', text), '')).toBe(true);
    expect(r.formatted.description).toBe('Pilot Weather Information');
    // twelve levels, six waypoints each
    expect(r.raw.wind_data).toHaveLength(72);
    expect(r.raw.wind_data![0]).toEqual({
      waypoint: { name: 'TELEM' },
      flightLevel: 380,
      windDirection: 230,
      windSpeed: 28,
      temperature: { flightLevel: 380, degreesC: -50 },
    });
    expect(r.raw.wind_data![71].temperature).toEqual({
      flightLevel: 150,
      degreesC: 2,
    });
    expect(r.raw.descent_winds).toHaveLength(5);
    expect(r.remaining.text).toBeUndefined();
  });

  test('passes FMS wind text on when a field does not fit', () => {
    const r = result();
    dispatchMiamApp(r, pdu('0PW', '/WD380,TELEM,230028,380M50./XX1'), '');
    expect(r.formatted.items.map((i) => i.code)).toEqual(['TEXT']);
    expect(r.raw.wind_data).toBeUndefined();
  });

  test('reads weather requests by their application', () => {
    const r = result();
    expect(dispatchMiamApp(r, pdu('0AW', 'EGSS,EGNX,EGBB,'), '')).toBe(true);
    expect(r.formatted.description).toBe('Weather Request');
    expect(r.raw.weather_request).toEqual({
      kind: 'METAR',
      stations: ['EGSS', 'EGNX', 'EGBB'],
    });
    const s = result();
    dispatchMiamApp(s, pdu('0SM', 'EDMM,EDGG,,'), '');
    expect(s.formatted.items.map((i) => i.value)).toEqual([
      'SIGMET for EDMM, EDGG',
    ]);
  });

  test('passes a weather report on the same application as text', () => {
    const r = result();
    dispatchMiamApp(r, pdu('0TF', 'EDDF\nFT 0912/1018 27010KT'), '');
    expect(r.formatted.items.map((i) => i.code)).toEqual(['TEXT']);
  });

  test('reads an out/off/on/in report', () => {
    const r = result();
    const text =
      '{"fnr":{"a":"LH","n":906,"d":"2025-12-03Z"},"dep":"EDDF","std":"2025-12-03T11:10:00Z","out":{"t":"2025-12-03T11:19:00Z","f":5200},"off":{"t":"2025-12-03T11:33:00Z"},"on":{"t":"2025-12-03T12:41:00Z"},"in":{"t":"2025-12-03T12:47:00Z","f":2580}}';
    expect(dispatchMiamApp(r, pdu('2OO', text), '')).toBe(true);
    expect(r.formatted.description).toBe('Out/Off/On/In Report');
    expect(r.formatted.items.map((i) => [i.code, i.value])).toEqual([
      ['FLIGHT', 'LH906'],
      ['DEP_DAY', '3'],
      ['ORG', 'EDDF'],
      ['STD', '11:10:00'],
      ['OUT', '11:19:00'],
      ['OFF', '11:33:00'],
      ['ON', '12:41:00'],
      ['IN', '12:47:00'],
      ['FUEL_OUT', '5200'],
      ['FUEL_IN', '2580'],
    ]);
    expect(r.raw.out_fuel).toBe(5200);
    expect(r.remaining.text).toBeUndefined();
  });

  test('keeps what it does not read of an out/off/on/in report', () => {
    const r = result();
    const text =
      '{"fnr":{"a":"GAF","n":5868,"s":"C","d":"2026-03-11Z"},"dep":"DTMB","std":"2026-03-11T13:20:00Z","out":{"t":"2026-03-11T13:09:00Z","f":14000},"off":{"t":"2026-03-11T13:14:00Z"},"on":{"t":"2026-03-11T15:20:00Z"},"in":{"t":"2026-03-11T15:21:00Z","f":8700}}';
    expect(dispatchMiamApp(r, pdu('2OO', text), '')).toBe(false);
    expect(r.raw.flight_number).toBe('GAF5868');
    expect(r.remaining.text).toBe('{"fnr":{"s":"C"}}');
  });

  test('keeps unread fields inside the out/off/on/in events', () => {
    const r = result();
    const text =
      '{"fnr":{"a":"LH","n":906,"d":"2025-12-03Z"},"dep":"EDDF","std":"2025-12-03T11:10:00Z","out":{"t":"2025-12-03T11:19:00Z","f":5200,"x":7},"off":{"t":"2025-12-03T11:33:00Z"},"on":{"t":"2025-12-03T12:41:00Z"},"in":{"t":"2025-12-03T12:47:00Z","f":"2580"}}';
    expect(dispatchMiamApp(r, pdu('2OO', text), '')).toBe(false);
    expect(r.raw.out_fuel).toBe(5200);
    expect(r.raw.in_fuel).toBeUndefined();
    expect(r.remaining.text).toBe('{"out":{"x":7},"in":{"f":"2580"}}');
  });

  test('lists the keys of EFB data with no handler of its own', () => {
    const r = result();
    const text =
      '{"fnr":{"a":"LH","n":232,"d":"2026-02-27Z"},"dep":"EDDF","fuelOrder":{"blockFuel":7200,"uom":"kg","fuelTruckStby":false}}';
    expect(dispatchMiamApp(r, pdu('2FR', text), '')).toBe(false);
    expect(r.formatted.items.map((i) => [i.label, i.value])).toEqual([
      ['fnr.a', 'LH'],
      ['fnr.n', '232'],
      ['fnr.d', '2026-02-27Z'],
      ['dep', 'EDDF'],
      ['fuelOrder.blockFuel', '7200'],
      ['fuelOrder.uom', 'kg'],
      ['fuelOrder.fuelTruckStby', 'false'],
    ]);
    expect(r.raw.miam_data).toEqual(JSON.parse(text));
    const n = result();
    dispatchMiamApp(
      n,
      pdu('2NM', '{"notamSelection":0,"notamItems":["EHLE","ALF"]}'),
      '',
    );
    expect(n.formatted.items[1]).toMatchObject({
      label: 'notamItems',
      value: 'EHLE, ALF',
    });
  });

  test('passes EFB data that is not JSON on as text', () => {
    const r = result();
    dispatchMiamApp(r, pdu('2AC', '{"apt":"EDDB"'), '');
    expect(r.formatted.items.map((i) => i.code)).toEqual(['TEXT']);
  });

  test('keeps a body that did not unpack as received', () => {
    const r = result();
    const p = pdu('0TU', '', false);
    delete p.non_acars!.data;
    delete p.non_acars!.text;
    expect(dispatchMiamApp(r, p, 'PAYLOAD')).toBe(false);
    expect(r.remaining.text).toBe('PAYLOAD/incomplete');
    // a whole, empty body is read in full
    const e = result();
    expect(dispatchMiamApp(e, pdu('0TU', ''), '')).toBe(true);
    expect(e.remaining.text).toBeUndefined();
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
