import { MessageDecoder } from '../MessageDecoder';
import { Label_SQ } from './Label_SQ';

const decode = (text: string) =>
  new Label_SQ(new MessageDecoder()).decode({ label: 'SQ', text });

// Observed in the 2026-12-04 database corpus: LAS, MEL, MAN and PHL.
test.each([
  [
    '02XALASKLAS13605N11509WV136975/ARINC',
    36 + 5 / 60,
    -(115 + 9 / 60),
    'KLAS1',
  ],
  ['02XSMELYMML03741S14451EV136975/', -(37 + 41 / 60), 144 + 51 / 60, 'YMML0'],
  ['02XSMANEGCC05320N00216WV136975/', 53 + 20 / 60, -(2 + 16 / 60), 'EGCC0'],
  [
    '02XAPHLKPHL23952N07514WV136975/ARINC',
    39 + 52 / 60,
    -(75 + 14 / 60),
    'KPHL2',
  ],
])('decodes station minutes: %s', (text, latitude, longitude, station) => {
  const r = decode(String(text));
  expect(r.decoder.decodeLevel).toBe('full');
  expect(r.raw.groundStation.coordinates.latitude).toBeCloseTo(
    Number(latitude),
    6,
  );
  expect(r.raw.groundStation.coordinates.longitude).toBeCloseTo(
    Number(longitude),
    6,
  );
  expect(r.raw.vdlFrequency).toBe(136.975);
  expect(r.formatted.description).toBe('Ground Station Squitter');
  expect(r.formatted.items.find((i) => i.code === 'GNDSTN')?.value).toBe(
    station,
  );
});

test('keeps the observed B separator without guessing its meaning', () => {
  const r = decode('02XALGWEGKK15109N00012WB136975/ARINC');
  expect(r.raw.groundStation.coordinates.latitude).toBeCloseTo(51.15);
  expect(r.raw.groundStation.coordinates.longitude).toBeCloseTo(-0.2);
  expect(r.remaining.text).toBe('B');
  expect(r.decoder.decodeLevel).toBe('partial');
});

test.each([
  '02XAJFKKJFK34075N07398WV136975/',
  '02XAJFKKJFK39101N07310WV136975/',
  '02XAJFKKJFK34045N18100WV136975/',
  '02XAJFKKJFK34045N07310WV999999/',
  '02XA12AKJFK34045N07310WV136975/',
  '02XAMESSAGE',
  'V2AA01XAJFKKJFK34075N7398WV136975/extra',
])('rejects malformed squitters: %s', (text) => {
  expect(decode(text).decoded).toBe(false);
});

test('dispatches real squitters through MessageDecoder', () => {
  const r = new MessageDecoder().decode({
    label: 'SQ',
    text: '02XSMELYMML03741S14451EV136975/',
  });
  expect(r.decoder.name).toBe('label-sq');
  expect(r.raw.groundStation.coordinates.longitude).toBeCloseTo(144.85);
});

test.each([
  ['01XAPERYPPH1ARINC', 1, 'A'],
  ['00XS', 0, 'S'],
])(
  'preserves legacy header metadata without a false full decode: %s',
  (text, version, network) => {
    const r = decode(String(text));
    expect(r.raw.version).toBe(version);
    expect(r.raw.network).toBe(network);
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBeTruthy();
    expect(r.raw.groundStation).toBeUndefined();
  },
);
