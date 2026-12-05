import { MessageDecoder } from '../MessageDecoder';
import { Label_18_POX } from './Label_18_POX';
const decode = (text: string) =>
  new Label_18_POX(new MessageDecoder()).decode({ label: '18', text });

test('decodes the observed POX header without dropping its tail', () => {
  const text =
    'POX,CSG2514   ,04DEC26,000259,KLAX,ZSPD,N062.30,E-152.78,319,708,830,-77.2,';
  const r = new MessageDecoder().decode({ label: '18', text });
  expect(r.decoder.name).toBe('label-18-pox');
  expect(r.raw.flight_number).toBe('CSG2514');
  expect(r.raw.message_timestamp).toBe(Date.UTC(2026, 11, 4, 0, 2, 59) / 1000);
  expect(r.raw.departure_icao).toBe('KLAX');
  expect(r.raw.arrival_icao).toBe('ZSPD');
  expect(r.raw.position).toBeUndefined();
  expect(r.remaining.text).toBe('N062.30,E-152.78,319,708,830,-77.2,');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test.each([
  'POX,CSN433,31APR26,120000,PANC,KORD,X',
  'POX,CSN433,29FEB25,120000,PANC,KORD,X',
  'POX,CSN433,20APR26,246000,PANC,KORD,X',
  'POX,CSN433,20APR26',
])('rejects invalid date/time/truncation: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
test('accepts leap day and midnight', () =>
  expect(
    decode('POX,CSN433,29FEB24,000000,PANC,KORD,X').raw.message_timestamp,
  ).toBe(Date.UTC(2024, 1, 29) / 1000));
