import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_16_TOD } from './Label_16_TOD';

describe('Label 16 Time of Day', () => {
  let plugin: Label_16_TOD;
  const message = { label: '16', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_16_TOD(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-16-tod');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['16'],
    });
  });

  test('decodes variant 1', () => {
    message.text = '005236,36787,0135,  97,N 38.364 W 75.226';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-16-tod');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[0].value).toBe('00:52:36');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('36787 feet');
    expect(decodeResult.formatted.items[2].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[2].value).toBe('01:35:00');
    expect(decodeResult.formatted.items[3].label).toBe('Fuel On Board');
    expect(decodeResult.formatted.items[4].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[4].value).toBe('38.364 N, 75.226 W');
    expect(decodeResult.remaining.text).toBeUndefined();
    expect(decodeResult.raw.fuel_on_board).toBe(97);
  });

  test('decodes variant 2', () => {
    // https://app.airframes.io/messages/4260590297
    message.text = '110112,36000,1206, 51,N 45.140 E 16.341/SXS7SL';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-16-tod');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.formatted.items.length).toBe(6);
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[0].value).toBe('11:01:12');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('36000 feet');
    expect(decodeResult.formatted.items[2].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[2].value).toBe('12:06:00');
    expect(decodeResult.formatted.items[3].label).toBe('Fuel On Board');
    expect(decodeResult.formatted.items[4].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[4].value).toBe('45.140 N, 16.341 E');
    expect(decodeResult.formatted.items[5].label).toBe('Flight Number');
    expect(decodeResult.formatted.items[5].value).toBe('SXS7SL');
    expect(decodeResult.remaining.text).toBeUndefined();
    expect(decodeResult.raw.fuel_on_board).toBe(51);
  });

  test('decodes no position', () => {
    // https://app.airframes.io/messages/4260590899
    message.text = '110122,,1206, 92,N . MMMM.MMM';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-16-tod');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.formatted.items.length).toBe(3);
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[0].value).toBe('11:01:22');
    expect(decodeResult.formatted.items[1].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[1].value).toBe('12:06:00');
    expect(decodeResult.remaining.text).toContain('N . MMMM.MMM');
    expect(decodeResult.raw.fuel_on_board).toBe(92);
  });

  test('decodes variant 3', () => {
    message.text = '001415,20274,0047, 3740,N3835.95 W07858.88';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-16-tod');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(855);
    expect(decodeResult.raw.position.latitude).toBeCloseTo(38.599, 3);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-78.981, 3);
    expect(decodeResult.raw.altitude).toBe(20274);
    expect(decodeResult.formatted.items.length).toBe(4);
    // Unit of the degrees-and-minutes fuel field is not known yet.
    expect(decodeResult.remaining.text).toContain('3740');
    expect(decodeResult.raw.fuel_on_board).toBeUndefined();
  });

  test('decodes variant 3 with large minutes', () => {
    message.text = '001415,20274,0047, 3740,N3859.99 W07759.99';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.position.latitude).toBeCloseTo(39.0, 3);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-78.0, 3);
  });

  test('decodes Label 16 variant <invalid>', () => {
    message.text = 'N Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-16-tod');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
  });

  test('decodes latitude and longitude split by a comma', () => {
    message.text = '152936,37988,1738, 157,N 28.363,W 82.087';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.message_timestamp).toBe(15 * 3600 + 29 * 60 + 36);
    expect(decodeResult.raw.altitude).toBe(37988);
    expect(decodeResult.raw.position).toEqual({
      latitude: 28.363,
      longitude: -82.087,
    });
  });

  test('decodes the flight and date lead', () => {
    message.text = 'PC25ZE/30NOV26 15:32:30,35033,1809, 216,N 50.691 E  7.582';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.flight_number).toBe('PC25ZE');
    expect(decodeResult.raw.message_timestamp).toBe(
      Date.UTC(2026, 10, 30, 15, 32, 30) / 1000,
    );
    expect(decodeResult.raw.position).toEqual({
      latitude: 50.691,
      longitude: 7.582,
    });
  });

  test('decodes double spaces in the position', () => {
    message.text = '000448,15990,0017,  74,N 52.926 W  2.447';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.position).toEqual({
      latitude: 52.926,
      longitude: -2.447,
    });
  });

  test('decodes degrees, minutes and seconds', () => {
    message.text = '1655,34983,6880,N 492754,W  15508';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.message_timestamp).toBe(16 * 3600 + 55 * 60);
    expect(decodeResult.raw.altitude).toBe(34983);
    expect(decodeResult.raw.position?.latitude).toBeCloseTo(49.465, 3);
    expect(decodeResult.raw.position?.longitude).toBeCloseTo(-1.919, 3);
    expect(decodeResult.remaining.text).toBe('6880');
  });
  test('rejects out of range values instead of publishing them', () => {
    for (const text of [
      // 60 minutes, longitude over 180.
      '1655,34983,6880,N 456000,W 1810000',
      // Minute 60 in the clock.
      '0160,34983,6880,N 492754,W  15508',
      // Not a month, minute 61.
      'PC25ZE/30XXX26 15:32:30,35033,1809, 216,N 50.691 E  7.582',
      'PC25ZE/30NOV26 15:61:30,35033,1809, 216,N 50.691 E  7.582',
    ]) {
      message.text = text;
      expect(plugin.decode(message).decoded).toBe(false);
    }
  });

  test('reads the comma form as decimal degrees without spaces too', () => {
    message.text = '152936,37988,1738, 157,N28.363,W82.087';
    expect(plugin.decode(message).raw.position).toEqual({
      latitude: 28.363,
      longitude: -82.087,
    });
  });

  test('keeps an ETA that is not a clock out of the result', () => {
    message.text = '005236,36787,1860,  97,N 38.364 W 75.226';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.raw.eta_time).toBeUndefined();
    expect(decodeResult.remaining.text).toContain('1860');
  });

  test('routes the new layouts to this plugin', () => {
    const decoder = new MessageDecoder();
    for (const text of [
      '1655,34983,6880,N 492754,W  15508',
      '152936,37988,1738, 157,N 28.363,W 82.087',
      'PC25ZE/30NOV26 15:32:30,35033,1809, 216,N 50.691 E  7.582',
      '1655,34983,1809, 216,N 49.465 W 1.919',
    ]) {
      expect(decoder.decode({ label: '16', text }).decoder.name).toBe(
        'label-16-tod',
      );
    }
  });

  test('decodes a standard report with an HHMM clock', () => {
    message.text = '1655,34983,1809, 216,N 49.465 W 1.919';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[0].value).toBe('16:55:00');
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.message_timestamp).toBe(16 * 3600 + 55 * 60);
    expect(decodeResult.raw.altitude).toBe(34983);
    expect(decodeResult.raw.eta_time).toBe(18 * 3600 + 9 * 60);
    expect(decodeResult.raw.position).toEqual({
      latitude: 49.465,
      longitude: -1.919,
    });
    expect(decodeResult.formatted.items[2].value).toBe('18:09:00');
    expect(decodeResult.remaining.text).toBeUndefined();
    expect(decodeResult.raw.fuel_on_board).toBe(216);
  });

  test('decodes the value after the position as undecoded', () => {
    // Volotea, made-up values
    message.text = '061512,34990,0742, 214,N 41.237 W 8.517, 762';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.fuel_on_board).toBe(214);
    expect(decodeResult.raw.position).toEqual({
      latitude: 41.237,
      longitude: -8.517,
    });
    expect(decodeResult.remaining.text).toBe('762');

    message.text = '061512,34990,0742, 214,N 41.237 W 8.517,----';
    const empty = plugin.decode(message);
    expect(empty.decoder.decodeLevel).toBe('full');
    expect(empty.remaining.text).toBeUndefined();
  });
});
