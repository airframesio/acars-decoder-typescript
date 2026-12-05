import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_16_POSA1 } from './Label_16_POSA1';

describe('Label 16 POSA1', () => {
  let plugin: Label_16_POSA1;
  const message = { label: '16', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_16_POSA1(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-16-posa1');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['16'],
      preambles: ['POSA1'],
    });
  });
  test('decodes variant 1', () => {
    message.text =
      'POSA1N37358W 77279,GEARS  ,221626,370,BBOBO  ,222053,,-61,139,1174,829';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-16-posa1');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('37.358 N, 77.279 W');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('37000 feet');
    expect(decodeResult.formatted.items[2].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[2].value).toBe(
      'GEARS@22:16:26 > BBOBO@22:20:53',
    );
    expect(decodeResult.remaining.text).toBe(',139,1174,829');
  });

  test('decodes redacted', () => {
    message.text =
      'POSA1N38843W 78790,RONZZ  ,005159,390,RAMAY  ,010055,,*****,*****, 744,   0';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-16-posa1');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('38.843 N, 78.790 W');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('39000 feet');
    expect(decodeResult.formatted.items[2].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[2].value).toBe(
      'RONZZ@00:51:59 > RAMAY@01:00:55',
    );
    expect(decodeResult.remaining.text).toBe(',*****,*****, 744,   0');
  });

  test('decodes Label 16 variant <invalid>', () => {
    message.text = 'N Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-16-posa1');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
  });
});

// Observed 2026-12-04 POSA1 report; identifiers shortened for the fixture.
test('keeps flight level and midnight while exposing report time and OAT', () => {
  const r = new MessageDecoder().decode({
    label: '16',
    text: 'POSA1N27296W 84424,CIGAR,235509,390,KLEET,000000,,-53,57.80,443,0',
  });
  expect(r.raw.position).toEqual({ latitude: 27.296, longitude: -84.424 });
  expect(r.raw.altitude).toBe(39000);
  expect(r.raw.track).toBeUndefined();
  expect(r.raw.message_timestamp).toBe(86109);
  expect(r.raw.route?.waypoints?.[1].time).toBe(0);
  expect(r.raw.outside_air_temperature).toBe(-53);
  expect(r.remaining.text).toBe(',57.80,443,0');
});
test.each(['POSA1N99999W 84424', 'POSA1N27296W999999', 'POSA1N27296W 84424'])(
  'rejects invalid position/time combinations: %s',
  (position) => {
    const r = new Label_16_POSA1(new MessageDecoder()).decode({
      label: '16',
      text: position + ',CIGAR,246099,390,KLEET,001744,,-53,57.80,443,0',
    });
    expect(r.decoded).toBe(false);
  },
);

test('accepts a longitude below ten degrees without leading zero padding', () => {
  const r = new Label_16_POSA1(new MessageDecoder()).decode({
    label: '16',
    text: 'POSA1N53676E  5967,NOR-09, 000433 ,389,NOR-12, 003312 ,,-61,34,160,844',
  });
  expect(r.raw.position).toEqual({ latitude: 53.676, longitude: 5.967 });
  expect(r.raw.altitude).toBe(38900);
});

test.each([
  ['M46', -46],
  ['P12', 12],
  ['+12', 12],
])('normalizes a validated OAT sign %s', (oat, value) => {
  const r = new Label_16_POSA1(new MessageDecoder()).decode({
    label: '16',
    text:
      'POSA1N53676E  5967,NOR-09, 000433 ,389,NOR-12, 000000 ,,' +
      oat +
      ',34,160,844',
  });
  expect(r.raw.message_timestamp).toBe(273);
  expect(r.raw.route?.waypoints?.[1].time).toBe(0);
  expect(r.raw.outside_air_temperature).toBe(value);
});
