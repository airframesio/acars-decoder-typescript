import { MessageDecoder } from '../MessageDecoder';
import { Label_10_INI } from './Label_10_INI';
test.each([
  [
    ':INI1204KLAXEGLL0939HUTNA      SLOEJ  MOVDM',
    'KLAX',
    'EGLL',
    '1204 0939HUTNA      SLOEJ  MOVDM',
  ],
  [
    ':INI1220EGLLEIDW0101SUTXS      HOLYR',
    'EGLL',
    'EIDW',
    '1220 0101SUTXS      HOLYR',
  ],
])('preserves opaque INI data: %s', (text, origin, destination, remaining) => {
  const r = new MessageDecoder().decode({ label: '10', text });
  expect(r.decoder.name).toBe('label-10-ini');
  expect(r.decoder.decodeLevel).toBe('partial');
  expect(r.raw.departure_icao).toBe(origin);
  expect(r.raw.arrival_icao).toBe(destination);
  expect(r.raw.message_timestamp).toBeUndefined();
  expect(r.raw.sequence_1).toBeUndefined();
  expect(r.remaining.text).toBe(remaining);
});
test.each([':INI1204KLAXEGLL', 'NOT INI', ':INI1204KLAXEGLLabcd'])(
  'rejects incomplete headers: %s',
  (text) => {
    expect(
      new Label_10_INI(new MessageDecoder()).decode({ label: '10', text })
        .decoded,
    ).toBe(false);
  },
);
