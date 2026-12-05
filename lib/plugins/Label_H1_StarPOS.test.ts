import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_StarPOS } from './Label_H1_StarPOS';

describe('Label H1 *POS', () => {
  let plugin: Label_H1_StarPOS;
  const message = { label: 'H1', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_H1_StarPOS(decoder);
  });

  test('decodes variant 1', () => {
    message.text = '*POS10300950N3954W07759363312045802M5230175';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.day).toBe(30);
    expect(decodeResult.raw.month).toBe(10);
    expect(decodeResult.raw.message_timestamp).toBe(35400);
    expect(decodeResult.raw.position.latitude).toBe(39.9);
    expect(decodeResult.raw.position.longitude).toBe(-77.98333333333333);
    expect(decodeResult.raw.altitude).toBe(36331);
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[0].label).toBe('Month of Year');
    expect(decodeResult.formatted.items[0].value).toBe('10');
    expect(decodeResult.formatted.items[1].label).toBe('Day of Month');
    expect(decodeResult.formatted.items[1].value).toBe('30');
    expect(decodeResult.formatted.items[2].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[2].value).toBe('09:50:00');
    expect(decodeResult.formatted.items[3].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[3].value).toBe('39.900 N, 77.983 W');
    expect(decodeResult.formatted.items[4].label).toBe('Altitude');
    expect(decodeResult.formatted.items[4].value).toBe('36331 feet');

    expect(decodeResult.remaining.text).toBe('2045802M5230175');
  });

  test('does not decode <invalid>', () => {
    message.text = '*POS Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(0);
  });

  test('decodes a line break after *POS', () => {
    message.text = '*POS\r\n12010614N6046W15225182183026596M3170419';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.month).toBe(12);
    expect(decodeResult.raw.day).toBe(1);
    expect(decodeResult.raw.message_timestamp).toBe(6 * 3600 + 14 * 60);
    expect(decodeResult.raw.position?.latitude).toBeCloseTo(60.767, 3);
    expect(decodeResult.raw.position?.longitude).toBeCloseTo(-152.417, 3);
    expect(decodeResult.raw.altitude).toBe(18218);
    expect(decodeResult.remaining.text).toBe('3026596M3170419');
  });

  test('decodes tenths of a minute', () => {
    message.text = '*POS\r\n12010855N38066W086248183249036647M1520770';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.position?.latitude).toBeCloseTo(38.11, 3);
    expect(decodeResult.raw.position?.longitude).toBeCloseTo(-86.4133, 3);
    expect(decodeResult.raw.altitude).toBe(18324);
  });
  test('does not publish a rolled position or time', () => {
    message.text = '*POS\r\n12010855N38600W086600183249036647M1520770';
    let decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.position).toBeUndefined();
    expect(decodeResult.remaining.text).toContain('N38600W086600');

    message.text = '*POS\r\n12010860N38066W086248183249036647M1520770';
    expect(plugin.decode(message).decoded).toBe(false);
    message.text = '*POS\r\n99010855N38066W086248183249036647M1520770';
    expect(plugin.decode(message).decoded).toBe(false);
  });

  test('accepts a CR-only break and is chosen by MessageDecoder', () => {
    const result = new MessageDecoder().decode({
      label: 'H1',
      text: '*POS\r12010855N38066W086248183249036647M1520770',
    });
    expect(result.decoder.name).toBe('label-h1-star-pos');
    expect(result.raw.position?.latitude).toBeCloseTo(38.11, 3);
  });
});
