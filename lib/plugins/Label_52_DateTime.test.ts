import { MessageDecoder } from '../MessageDecoder';
import { Label_52_DateTime } from './Label_52_DateTime';
const decode = (text: string) =>
  new Label_52_DateTime(new MessageDecoder()).decode({ label: '52', text });

test.each([
  ['2612045000046', Date.UTC(2026, 11, 4, 0, 0, 46) / 1000, '5'],
  ['2604201091039', Date.UTC(2026, 3, 20, 9, 10, 39) / 1000, '1'],
])(
  'decodes UTC fields and keeps the middle digit: %s',
  (text, time, unknown) => {
    const r = new MessageDecoder().decode({ label: '52', text: String(text) });
    expect(r.decoder.name).toBe('label-52-datetime');
    expect(r.raw.message_timestamp).toBe(time);
    expect(r.remaining.text).toBe(unknown);
    expect(r.decoder.decodeLevel).toBe('partial');
  },
);
test.each([
  '2602315000046',
  '2502295000046',
  '2612045240046',
  '261204500004',
  'anything',
])('rejects malformed date/time: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
