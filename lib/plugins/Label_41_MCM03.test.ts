import { MessageDecoder } from '../MessageDecoder';
import { Label_41_MCM03 } from './Label_41_MCM03';
const decode = (text: string) =>
  new Label_41_MCM03(new MessageDecoder()).decode({ label: '41', text });

test('keeps the complete fault text and comma-separated details', () => {
  const r = new MessageDecoder().decode({
    label: '41',
    text: '/FB 0340/AD MDST/N 39.321,W 74.146,JBU837,MCM03,AIR PACK 1 REGUL FAULT,DETAIL,,,,,',
  });
  expect(r.decoder.name).toBe('label-41-mcm03');
  expect(r.raw.position).toEqual({ latitude: 39.321, longitude: -74.146 });
  expect(r.raw.text).toBe('AIR PACK 1 REGUL FAULT,DETAIL,,,,,');
  expect(r.raw.fuel_on_board).toBeUndefined();
  expect(r.raw.arrival_icao).toBeUndefined();
  expect(r.remaining.text).toBe('/FB 0340');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test('supports the distinct degrees/minutes coordinate layout', () => {
  const r = decode('/FB 0340/AD KBOS/N4222.0,W07100.9,MCM03,AIR PACK FAULT');
  expect(r.raw.position?.latitude).toBeCloseTo(42 + 22 / 60, 6);
  expect(r.raw.position?.longitude).toBeCloseTo(-(71 + 0.9 / 60), 6);
});
test.each([
  '/FB 0340/AD MDST/N 99.321,W 74.146,JBU837,MCM03,FAULT',
  '/FB 0340/AD MDST/N 39.321,W 74.146,JBU837,MCM03,,,,',
  '/FB 0164/AD KATL/N4222.0,W07100.9,SOM03,THANKS,HAVE A GOOD NIGHT',
])('rejects bad/incomplete faults and unrelated conversation: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
