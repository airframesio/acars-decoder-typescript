import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_5U_WXRQ } from './Label_5U_WXRQ';

describe('Label 5U weather request', () => {
  let plugin: Label_5U_WXRQ;

  beforeEach(() => {
    plugin = new Label_5U_WXRQ(new MessageDecoder());
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-5u-wxrq');
    expect(plugin.qualifiers()).toEqual({ labels: ['5U'] });
  });

  test('decodes the WXRQ form', () => {
    const result = plugin.decode({
      label: '5U',
      text: '  01 WXRQ   1015/30 KTTN/KPIE .N827NV\r\n/TYP 1/STA KPIE/STA     /STA     ',
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.raw.flight_number).toBe('1015');
    expect(result.raw.day).toBe(30);
    expect(result.raw.departure_icao).toBe('KTTN');
    expect(result.raw.arrival_icao).toBe('KPIE');
    expect(result.raw.tail).toBe('N827NV');
    expect(result.raw.weather_request).toEqual({
      kind: 'TYP 1',
      stations: ['KPIE'],
    });
  });

  test('decodes several WXRQ stations', () => {
    const result = plugin.decode({
      label: '5U',
      text: '  01 WXRQ   0918/30 OTHH/VOBL .VT-NTA\r\n/TYP 1/STA OOMS/STA VOGA/STA VOKN/STA VAHS',
    });
    expect(result.raw.weather_request).toEqual({
      kind: 'TYP 1',
      stations: ['OOMS', 'VOGA', 'VOKN', 'VAHS'],
    });
  });

  test('decodes stations followed by the report kind', () => {
    let result = plugin.decode({ label: '5U', text: 'EGSH EHAM EDDH EDDC-SA' });
    expect(result.decoded).toBe(true);
    expect(result.raw.weather_request).toEqual({
      kind: 'SA',
      stations: ['EGSH', 'EHAM', 'EDDH', 'EDDC'],
    });

    result = plugin.decode({ label: '5U', text: ' SRQ  PBT-SA' });
    expect(result.raw.weather_request).toEqual({
      kind: 'SA',
      stations: ['SRQ', 'PBT'],
    });
  });

  test('decodes the report kind followed by stations', () => {
    const result = plugin.decode({
      label: '5U',
      text: 'SA/ESGG EKCH ESKN ESGJ',
    });
    expect(result.raw.weather_request).toEqual({
      kind: 'SA',
      stations: ['ESGG', 'EKCH', 'ESKN', 'ESGJ'],
    });
  });

  test('does not decode <invalid>', () => {
    const result = plugin.decode({ label: '5U', text: 'OS KCLT /FTM' });
    expect(result.decoded).toBe(false);
    expect(result.decoder.decodeLevel).toBe('none');
  });
  test('rejects a day out of range and unknown kinds', () => {
    for (const text of [
      '  01 WXRQ   1015/99 KTTN/KPIE .N827NV\r\n/TYP 1/STA KPIE',
      'XX/KJFK',
      'KJFK KLGA-ZZ',
    ]) {
      expect(plugin.decode({ label: '5U', text }).decoded).toBe(false);
    }
  });
});

test.each(['OS KHRL/WXRKHRL,', 'OS KHRL/WXRKHRL,KDFW'])(
  'handles operations weather station lists: %s',
  (text) => {
    const r = new MessageDecoder().decode({ label: '5U', text });
    expect(r.decoder.name).toBe('label-5u-wxrq');
    expect(r.raw.weather_request?.stations).toContain('KHRL');
    expect(r.raw.departure_icao).toBeUndefined();
    expect(r.raw.arrival_icao).toBeUndefined();
    expect(r.raw.ops_station).toBe('KHRL');
  },
);
test('preserves the unresolved 3LFRB product code', () => {
  const r = new MessageDecoder().decode({
    label: '5U',
    text: '3LFRB/EINN/BIKF',
  });
  expect(r.raw.weather_request?.stations).toEqual(['EINN', 'BIKF']);
  expect(r.raw.departure_icao).toBeUndefined();
  expect(r.decoder.decodeLevel).toBe('partial');
  expect(r.remaining.text).toBe('3LFRB');
});
test.each(['OS KHRL/WXR', '3LFRB/EINN/', 'OS KHRL/WXRKHRL,BOGUS'])(
  'rejects incomplete/invalid station lists: %s',
  (text) => {
    expect(
      new Label_5U_WXRQ(new MessageDecoder()).decode({ label: '5U', text })
        .decoded,
    ).toBe(false);
  },
);

test.each([
  ['OS PHKO/WXRKOA \n,', 'KOA'],
  ['OS EGLL /WXREGLL', 'EGLL'],
])('accepts archived request padding: %s', (text, station) => {
  const r = new MessageDecoder().decode({ label: '5U', text });
  expect(r.raw.weather_request?.stations).toEqual([station]);
  expect(r.raw.arrival_icao).toBeUndefined();
});

test('retains an unrecognized request for direct callers', () => {
  const text = 'UNRECOGNIZED 5U PAYLOAD';
  const r = new Label_5U_WXRQ(new MessageDecoder()).decode({
    label: '5U',
    text,
  });
  expect(r.decoded).toBe(false);
  expect(r.remaining.text).toBe(text);
});
