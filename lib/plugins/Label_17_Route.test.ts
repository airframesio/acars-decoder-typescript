import { MessageDecoder } from '../MessageDecoder';
import { Label_17_Route } from './Label_17_Route';
test('decodes the route without interpreting the label-bearing prefix as a clock', () => {
  const r = new MessageDecoder().decode({
    label: '17',
    text: '030017 KLAS KJFK7\n/FN 0795\nDORET   00013500044-53274 910012278',
  });
  expect(r.decoder.name).toBe('label-17-route');
  expect(r.decoder.decodeLevel).toBe('partial');
  expect(r.raw.departure_icao).toBe('KLAS');
  expect(r.raw.arrival_icao).toBe('KJFK');
  expect(r.raw.message_timestamp).toBeUndefined();
  expect(r.remaining.text).toContain('17');
});
test('preserves status and following lines', () => {
  const r = new Label_17_Route(new MessageDecoder()).decode({
    label: '17',
    text: '030017 KLAS KJFK7\nTRAILING',
  });
  expect(r.remaining.text).toBe('030017 7\nTRAILING');
});
test.each(['030017 KLAS', '030025 KLAS KJFK6', 'UNRELATED'])(
  'rejects unrelated/truncated reports: %s',
  (text) => {
    expect(
      new Label_17_Route(new MessageDecoder()).decode({ label: '17', text })
        .decoded,
    ).toBe(false);
  },
);
test('decodes the documented Spirit ETA form without consuming its unknown flag', () => {
  const r = new MessageDecoder().decode({
    label: '17',
    text: '0,KFLLKAUS2108',
  });
  expect(r.raw.eta_time).toBe(76080);
  expect(r.remaining.text).toBe('0');
});
