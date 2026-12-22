import { MessageDecoder } from '../MessageDecoder';
import { Label_26_ETA } from './Label_26_ETA';
const decode = (text: string) =>
  new Label_26_ETA(new MessageDecoder()).decode({ label: '26', text });

test('decodes the observed AF report with canonical clocks and runway', () => {
  const r = new MessageDecoder().decode({
    label: '26',
    text: '0057LFPGAF0024/03\n0112KLAX24R ',
  });
  expect(r.decoder.name).toBe('label-26-eta');
  expect(r.raw.message_timestamp).toBe(3420);
  expect(r.raw.eta_time).toBe(4320);
  expect(r.raw.departure_icao).toBe('LFPG');
  expect(r.raw.arrival_icao).toBe('KLAX');
  expect(r.raw.flight_day).toBe(3);
  expect(r.raw.arrival_runway).toBe('24R');
});
test('retains extra lines and invalid runway identifiers', () => {
  const r = decode('0000LFPGAF0024/03\n0112KLAX37R\nEXTRA');
  expect(r.raw.message_timestamp).toBe(0);
  expect(r.raw.arrival_runway).toBeUndefined();
  expect(r.remaining.text).toBe('37R\nEXTRA');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test.each([
  '2457LFPGAF0024/03\n0112KLAX24R',
  '0057LFPGAF0024/00\n0112KLAX24R',
  '0057LFPGAF0024/03',
  '0057LFPGAF0024/03\n9960KLAX24R',
])('rejects incomplete or invalid headers: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
