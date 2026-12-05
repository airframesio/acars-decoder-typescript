import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_21_POS } from './Label_21_POS';

describe('Label_21_POS', () => {
  let plugin: Label_21_POS;
  const message = { label: '21', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_21_POS(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-21-pos');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['21'],
      preambles: ['POS'],
    });
  });

  test('decodes valid', () => {
    message.text =
      'POSN 39.841W 75.790, 220,184218,17222,22051,  34,- 4,204748,KTPA';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.items.length).toBe(6);
    expect(decodeResult.formatted.items[0].type).toBe('aircraft_position');
    expect(decodeResult.formatted.items[0].code).toBe('POS');
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('39.841 N, 75.790 W');
    expect(decodeResult.formatted.items[1].type).toBe('time');
    expect(decodeResult.formatted.items[1].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[1].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[1].value).toBe('18:42:18');
    expect(decodeResult.formatted.items[2].type).toBe('altitude');
    expect(decodeResult.formatted.items[2].code).toBe('ALT');
    expect(decodeResult.formatted.items[2].label).toBe('Altitude');
    expect(decodeResult.formatted.items[2].value).toBe('17222 feet');
    expect(decodeResult.formatted.items[3].type).toBe(
      'outside_air_temperature',
    );
    expect(decodeResult.formatted.items[3].code).toBe('OATEMP');
    expect(decodeResult.formatted.items[3].label).toBe(
      'Outside Air Temperature (C)',
    );
    expect(decodeResult.formatted.items[3].value).toBe('-4 degrees');
    expect(decodeResult.formatted.items[4].type).toBe('time');
    expect(decodeResult.formatted.items[4].code).toBe('ETA');
    expect(decodeResult.formatted.items[4].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[4].value).toBe('20:47:48');
    expect(decodeResult.formatted.items[5].type).toBe('icao');
    expect(decodeResult.formatted.items[5].code).toBe('DST');
    expect(decodeResult.formatted.items[5].label).toBe('Destination');
    expect(decodeResult.formatted.items[5].value).toBe('KTPA');
    expect(decodeResult.remaining.text).toBe(' 220,22051,  34');
  });

  test('does not decode invalid', () => {
    message.text = 'POS Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-21-pos');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
  });
});

test.each([
  [
    'POSN 36.280W120.328,97,235954,36928,24834,84,-54,004500,KLAX',
    36.28,
    -120.328,
  ],
  [
    'POSS 21.940E147.806,97,000000,35000,24834,84,-54,004500,YBBN',
    -21.94,
    147.806,
  ],
])('preserves all decimal digits and hemisphere: %s', (text, lat, lon) => {
  const r = new MessageDecoder().decode({ label: '21', text: String(text) });
  expect(r.raw.position).toEqual({ latitude: lat, longitude: lon });
  expect(r.raw.track).toBeUndefined();
  expect(r.raw.ground_speed).toBeUndefined();
  expect(r.remaining.text).toBe('97,24834,84');
});
test.each([
  'POSN 96.280W120.328',
  'POSN 36.280W181.328',
  'POSN 36.280X120.328',
])('rejects bad coordinates: %s', (position) => {
  const r = new Label_21_POS(new MessageDecoder()).decode({
    label: '21',
    text: position + ',97,235954,36928,24834,84,-54,004500,KLAX',
  });
  expect(r.decoded).toBe(false);
});

test('converts padded clocks consistently, including a midnight ETA', () => {
  const r = new Label_21_POS(new MessageDecoder()).decode({
    label: '21',
    text: 'POSN 36.280W120.328,97, 000016 ,36928,24834,84,-54, 000000 ,KLAX',
  });
  expect(r.raw.message_timestamp).toBe(16);
  expect(r.raw.eta_time).toBe(0);
});
