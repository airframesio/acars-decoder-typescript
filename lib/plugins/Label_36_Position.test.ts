import { MessageDecoder } from '../MessageDecoder';
import { Label_36_Position } from './Label_36_Position';
const decode = (text: string) =>
  new Label_36_Position(new MessageDecoder()).decode({ label: '36', text });

test('decodes the observed 71,M report without scaling unverified fields', () => {
  const r = new MessageDecoder().decode({
    label: '36',
    text: '71,M,0000,5,2,KROC,42.35,-87.51,42.36,-87.47,11,228017,3,69.2,4753,16,10,341,357,5521315',
  });
  expect(r.decoder.name).toBe('label-36-position');
  expect(r.raw.message_timestamp).toBe(0);
  expect(r.raw.position).toEqual({ latitude: 42.35, longitude: -87.51 });
  expect(r.raw.altitude).toBeUndefined();
  expect(r.raw.ground_speed).toBeUndefined();
  expect(r.raw.arrival_icao).toBeUndefined();
  expect(r.remaining.text).toContain('42.36,-87.47,11,228017');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test.each([
  '71,M,0000,5,2,KROC,,-87.51,42.36,-87.47,11,228017,3,69.2,4753,16,10,341,357,5521315',
  '71,M,2460,5,2,KROC,42.35,-87.51,42.36,-87.47,11,228017,3,69.2,4753,16,10,341,357,5521315',
  '71,M,0000,5,2,KROC,99.35,-87.51,42.36,-87.47,11,228017,3,69.2,4753,16,10,341,357,5521315',
])('rejects invalid reports: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
test('does not claim the existing 28,E JBU layout', () =>
  expect(
    decode(
      '28,E,04DEC26,000026,N4158.8,W07041.0,15636,8975,KBOS,KJFK,KJFK,22L/',
    ).decoded,
  ).toBe(false));
