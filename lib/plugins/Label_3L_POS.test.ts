import { MessageDecoder } from '../MessageDecoder';
import { Label_3L_POS } from './Label_3L_POS';
const decode = (text: string) =>
  new Label_3L_POS(new MessageDecoder()).decode({ label: '3L', text });

test.each([
  ['S 36.942/E173.870 /UTC 0001', -36.942, 173.87, 60],
  ['S 21.940 / E 147.806  / UTC 2146', -21.94, 147.806, 78360],
  ['N 12.345 / W 123.456 / UTC 0000', 12.345, -123.456, 0],
])('accepts position separators: %s', (text, lat, lon, time) => {
  const r = decode(String(text));
  expect(r.raw.position).toEqual({ latitude: lat, longitude: lon });
  expect(r.raw.message_timestamp).toBe(time);
  expect(r.decoder.decodeLevel).toBe('full');
  expect(r.formatted.items.filter((i) => i.code === 'POS')).toHaveLength(1);
  expect(
    new MessageDecoder().decode({ label: '3L', text: String(text) }).decoder
      .name,
  ).toBe('label-3l-pos');
});
test.each([
  'N 99.999/E123.456 /UTC 1430',
  'N12.345/E181.000 /UTC 1430',
  'N12.345/E123.456 /UTC 2460',
  'N12.345/E123.456 /UTC 1430 TRAILING',
  '51900001415/0000,386/     OS805',
])('rejects invalid or unrelated reports: %s', (text) => {
  expect(decode(text).decoded).toBe(false);
});
