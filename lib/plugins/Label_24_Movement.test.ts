import { MessageDecoder } from '../MessageDecoder';
import { Label_24_Movement } from './Label_24_Movement';
test('decodes the route without interpreting the label-bearing prefix as a clock', () => {
  const r = new MessageDecoder().decode({
    label: '24',
    text: '030024 KHSV KATL6',
  });
  expect(r.decoder.name).toBe('label-24-route');
  expect(r.decoder.decodeLevel).toBe('partial');
  expect(r.raw.departure_icao).toBe('KHSV');
  expect(r.raw.arrival_icao).toBe('KATL');
  expect(r.raw.message_timestamp).toBeUndefined();
  expect(r.remaining.text).toContain('24');
});
test('preserves status and following lines', () => {
  const r = new Label_24_Movement(new MessageDecoder()).decode({
    label: '24',
    text: '030024 KLAS KJFK7\nTRAILING',
  });
  expect(r.remaining.text).toBe('030024 7\nTRAILING');
});
test.each(['030024 KLAS', '030025 KLAS KJFK6', 'UNRELATED'])(
  'rejects unrelated/truncated reports: %s',
  (text) => {
    expect(
      new Label_24_Movement(new MessageDecoder()).decode({ label: '24', text })
        .decoded,
    ).toBe(false);
  },
);
