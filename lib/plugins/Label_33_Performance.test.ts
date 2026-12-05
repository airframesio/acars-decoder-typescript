import { MessageDecoder } from '../MessageDecoder';
import { Label_33_Performance } from './Label_33_Performance';
const decode = (text: string) =>
  new Label_33_Performance(new MessageDecoder()).decode({ label: '33', text });

test('decodes the observed route-only performance header without invented units', () => {
  const r = new MessageDecoder().decode({
    label: '33',
    text: '3,D,CYOW,CYWG,18,,,,180,17,69100,,0,0,0,1,0,1,0,14AF',
  });
  expect(r.decoder.name).toBe('label-33-performance');
  expect(r.raw.departure_icao).toBe('CYOW');
  expect(r.raw.arrival_icao).toBe('CYWG');
  expect(r.raw.gross_weight).toBeUndefined();
  expect(r.raw.arrival_runway).toBeUndefined();
  expect(r.remaining.text).toContain('180,17,69100');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test.each(['C', 'E'])(
  'decodes position and route in the 96,%s layout',
  (kind) => {
    const r = decode(
      '96,' + kind + ',36.093,-83.392,28121,*****,KIAD,KHSV,18R,18L,9,1,0',
    );
    expect(r.raw.position).toEqual({ latitude: 36.093, longitude: -83.392 });
    expect(r.raw.altitude).toBeUndefined();
    expect(r.remaining.text).toContain('28121,*****');
  },
);
test.each([
  '96,C,,-83.392,28121,*****,KIAD,KHSV,18R,18L',
  '96,C,96.093,-83.392,28121,*****,KIAD,KHSV,18R,18L',
  '3,D,CYOW',
  '211,D,08,KSAN,KSFO,19L/',
])('rejects damaged or other report layouts: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
