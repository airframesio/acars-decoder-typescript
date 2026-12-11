import { MessageDecoder } from '../MessageDecoder';
import { Label_22_Compact_ETA } from './Label_22_Compact_ETA';
test.each([
  ['EGCC044716680', 'EGCC', 17220, '16680'],
  ['EGLL114320760', 'EGLL', 42180, '20760'],
  ['KIAD231314080', 'KIAD', 83580, '14080'],
  ['EGLL082414320', 'EGLL', 30240, '14320'],
])(
  'decodes destination/ETA without a fabricated date: %s',
  (text, airport, eta, remaining) => {
    const r = new MessageDecoder().decode({ label: '22', text: String(text) });
    expect(r.decoder.name).toBe('label-22-compact-eta');
    expect(r.raw.arrival_icao).toBe(airport);
    expect(r.raw.eta_time).toBe(eta);
    expect(r.raw.departure_icao).toBeUndefined();
    expect(r.raw.message_timestamp).toBeUndefined();
    expect(r.raw.month).toBeUndefined();
    expect(r.remaining.text).toBe(remaining);
    expect(r.decoder.decodeLevel).toBe('partial');
  },
);
test.each([
  'EGLL246014320',
  'EGLL08241432',
  'OFF02\nKTPA,KIND,0000,14.2',
  'N 404630W 735400,-------,042530,9151, ,      , ,M  5,26173  15, 206,',
])('rejects other formats: %s', (text) => {
  expect(
    new Label_22_Compact_ETA(new MessageDecoder()).decode({ label: '22', text })
      .decoded,
  ).toBe(false);
});
