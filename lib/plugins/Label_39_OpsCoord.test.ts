import { MessageDecoder } from '../MessageDecoder';
import { Label_39_OpsCoord } from './Label_39_OpsCoord';
test('decodes the route without interpreting the label-bearing prefix as a clock', () => {
  const r = new MessageDecoder().decode({
    label: '39',
    text: '19 2139   RDU   JFK 3\n2215 N\n01',
  });
  expect(r.decoder.name).toBe('label-39-route');
  expect(r.decoder.decodeLevel).toBe('partial');
  expect(r.raw.departure_iata).toBe('RDU');
  expect(r.raw.arrival_iata).toBe('JFK');
  expect(r.raw.message_timestamp).toBeUndefined();
  expect(r.remaining.text).toContain('39');
});
test('preserves status and following lines', () => {
  const r = new Label_39_OpsCoord(new MessageDecoder()).decode({
    label: '39',
    text: '030039 KLAS KJFK7\nTRAILING',
  });
  expect(r.remaining.text).toBe('030039 7\nTRAILING');
});
test.each(['030039 KLAS', '030025 KLAS KJFK6', 'UNRELATED'])(
  'rejects unrelated/truncated reports: %s',
  (text) => {
    expect(
      new Label_39_OpsCoord(new MessageDecoder()).decode({ label: '39', text })
        .decoded,
    ).toBe(false);
  },
);
