import { MessageDecoder } from '../MessageDecoder';
import { Label_25_ETOPS_Winds } from './Label_25_ETOPS_Winds';
const decode = (text: string) =>
  new Label_25_ETOPS_Winds(new MessageDecoder()).decode({ label: '25', text });

test.each(['ETOPS WINDS', '42\nETOPS WINDS', '42 ETOPS WINDS'])(
  'keeps the first station with optional routing prefix: %s',
  (header) => {
    const r = new MessageDecoder().decode({
      label: '25',
      text:
        header +
        '\nGVAC\nFL410  320/24\nFL390 310/18\nTXKF\nFL410 305/40\nFORECAST TIME: 12-04-2026 18:00:00Z',
    });
    expect(r.decoder.name).toBe('label-25-winds');
    expect(r.raw.wind_data?.[0].waypoint.name).toBe('GVAC');
    expect(r.raw.wind_data).toHaveLength(3);
    expect(r.raw.wind_data?.[2].waypoint.name).toBe('TXKF');
    expect(r.raw.forecast_time).toBe('2026-12-04T18:00:00.000Z');
  },
);
test('keeps invalid winds and dates partial', () => {
  const r = decode(
    'ETOPS WINDS\nBIKF\nFL410 206/27\nFL390 999/27\nFORECAST TIME: 02-31-2026 00:00:00Z\nUNKNOWN',
  );
  expect(r.decoder.decodeLevel).toBe('partial');
  expect(r.remaining.text).toContain('FL390 999/27');
  expect(r.remaining.text).toContain('02-31');
  expect(r.remaining.text).toContain('UNKNOWN');
});
test.each([
  'GATE CHANGE',
  'ETOPS WINDS\nBIKF',
  '42 PLND PUSH UPDATE\nDL2230/03 SLC-CMH',
])('does not capture unrelated or empty reports: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
