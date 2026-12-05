import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_APM } from './Label_H1_APM';
const decode = (text: string) =>
  new Label_H1_APM(new MessageDecoder()).decode({ label: 'H1', text });

test('decodes the actual DDMMYY header and selected ACMF fields', () => {
  const text =
    'APM    3 PS-LAA         TAM8186 SBGRKMCO031226201811,\n,ACMF2091,.833,,,264.9,,,-15.57,,,38000,,,412812,,,5811,5797';
  const r = new MessageDecoder().decode({ label: 'H1', text });
  expect(r.decoder.name).toBe('label-h1-apm');
  expect(r.raw.message_timestamp).toBe(
    Date.UTC(2026, 11, 3, 20, 18, 11) / 1000,
  );
  expect(r.raw.departure_icao).toBe('SBGR');
  expect(r.raw.arrival_icao).toBe('KMCO');
  expect(r.raw.mach).toBe(0.833);
  expect(r.raw.altitude).toBe(38000);
  expect(r.raw.outside_air_temperature).toBeUndefined();
  expect(r.remaining.text).toContain('-15.57');
  expect(r.remaining.text).toContain('5811,5797');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test('accepts #CFB and separated route headers with April 20, 2026', () => {
  const r = decode(
    '#CFBAPM 6 HL8573 KAL075 RKSI CYVR 200426221336\n,ACMF0021,.837,,,285.2,,,-28.81,,,35001',
  );
  expect(r.raw.message_timestamp).toBe(
    Date.UTC(2026, 3, 20, 22, 13, 36) / 1000,
  );
  expect(r.raw.altitude).toBe(35001);
});
test('does not apply ACMF slot meanings to another profile', () => {
  const r = decode(
    'APM 1 TC-LMD THY81D LTFMKBOS190426154340,\n,70680009,.842,,,281.2,,,-28.23,,,36000',
  );
  expect(r.raw.mach).toBeUndefined();
  expect(r.raw.altitude).toBeUndefined();
  expect(r.remaining.text).toContain('70680009');
});
test.each([
  'APM 1 N123AB TEST1 KJFKKLAX310426120000,\nX',
  'APM 1 N123AB TEST1 KJFKKLAX200426246000,\nX',
  'APM_REPORT_A_20200805180631S.CSV',
])('rejects malformed or unrelated APM layouts: %s', (text) =>
  expect(decode(text).decoded).toBe(false),
);
