import { MessageDecoder } from '../MessageDecoder';
import { Label_H2_AMDAR } from './Label_H2_AMDAR';
const decode = (text: string) =>
  new Label_H2_AMDAR(new MessageDecoder()).decode({ label: 'H2', text });

test('decodes a complete compact continuation with decimal minutes and tenth units', () => {
  const r = new MessageDecoder().decode({
    label: 'H2',
    text: 'N60230E0081743528M552125021G',
  });
  expect(r.decoder.name).toBe('label-h2-amdar');
  const obs = r.raw.weather_observations?.[0];
  expect(obs?.latitude).toBeCloseTo(60 + 23 / 60, 6);
  expect(obs?.longitude).toBeCloseTo(8 + 17.4 / 60, 6);
  expect(obs?.altitude).toBe(35280);
  expect(obs?.temperature).toBe(-55.2);
  expect(obs?.windDirection).toBe(125);
  expect(obs?.windSpeed).toBe(21);
  expect(obs?.time).toBeUndefined();
  expect(r.decoder.decodeLevel).toBe('full');
});
test('retains every header, gap and truncated tail instead of skipping it', () => {
  const text =
    'HEADER N20363W1571081800M027344010G GAP N20391W1571411799M027348008G TRUNCATED';
  const r = decode(text);
  expect(r.raw.weather_observations).toHaveLength(2);
  expect(r.remaining.text).toBe('HEADER  GAP  TRUNCATED');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test('accepts the observed negative ground altitude format', () => {
  const r = decode('N21203W157575- 14P262073008G');
  expect(r.raw.weather_observations?.[0].altitude).toBe(-140);
});
test.each([
  'N60630E0081743528M552125021G',
  'N60230E1881743528M552125021G',
  'N60230E0081743528M552999021G',
  'N60230E0081743528P999125021G',
])(
  'retains invalid complete records without emitting impossible data: %s',
  (text) => expect(decode(text).decoded).toBe(false),
);
