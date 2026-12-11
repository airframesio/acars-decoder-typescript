import { MessageDecoder } from '../MessageDecoder';
import { Label_2F_Position } from './Label_2F_Position';
const decode = (text: string) =>
  new Label_2F_Position(new MessageDecoder()).decode({ label: '2F', text });

test.each([
  ['0005+4370-7898/19429', 43.7, -78.98],
  ['0006+3610-11514/31830\nKLAX/LFPG/31004/ +43/ -41', 36.1, -115.14],
  ['1942+4954-363/41391', 49.54, -3.63],
])('decodes variable-width signed decimal positions: %s', (text, lat, lon) => {
  const r = new MessageDecoder().decode({ label: '2F', text: String(text) });
  expect(r.decoder.name).toBe('label-2f-position');
  expect(r.raw.position).toEqual({ latitude: lat, longitude: lon });
  expect(r.raw.altitude).toBeUndefined();
  expect(r.remaining.text).toBe(String(text).split('/').slice(1).join('/'));
  expect(r.decoder.decodeLevel).toBe('partial');
});
test.each([
  '2460+4370-7898/19429',
  '0005+9970-7898/19429',
  '0005+4370-18998/19429',
  '0033+4785-121?/19585',
  '0005+4370-7898/',
])('rejects damaged or invalid positions: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
