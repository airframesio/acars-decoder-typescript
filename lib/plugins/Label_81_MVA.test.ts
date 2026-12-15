import { MessageDecoder } from '../MessageDecoder';
import { Label_81_MVA } from './Label_81_MVA';
const decode = (text: string) =>
  new Label_81_MVA(new MessageDecoder()).decode({ label: '81', text });

test('decodes the observed Jetstar arrival with canonical on/in times', () => {
  const r = new MessageDecoder().decode({
    label: '81',
    text: '\nMVA\nJST0166/03.VHVGJ.SYD\nAA0003/0016\nSI FB  34',
  });
  expect(r.decoder.name).toBe('label-81-mva');
  expect(r.raw.arrival_iata).toBe('SYD');
  expect(r.raw.arrival_icao).toBeUndefined();
  expect(r.raw.on_time).toBe(180);
  expect(r.raw.in_time).toBe(960);
  expect(r.remaining.text).toBe('03\nSI FB  34');
  expect(r.raw.fuel_on_board).toBeUndefined();
  expect(r.decoder.decodeLevel).toBe('partial');
});
test('decodes AD as off-block then takeoff, with a four-letter movement airport', () => {
  const r = decode('MVA\nEIN1GA/04DEC26.EI-DAA.KBOS\nAD0000/0012');
  expect(r.raw.departure_icao).toBe('KBOS');
  expect(r.raw.out_time).toBe(0);
  expect(r.raw.off_time).toBe(720);
  expect(r.raw.on_time).toBeUndefined();
});
test.each([
  'MVA\nJST0166/03.VHVGJ.SYD\nAA2460/0016',
  'MVA\nJST0166/00.VHVGJ.SYD\nAA0003/0016',
  'MVA\nJST0166/03.VHVGJ.SYD',
  'OTHER',
])('rejects malformed movement reports: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
