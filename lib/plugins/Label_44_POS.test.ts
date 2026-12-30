import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_44_POS } from './Label_44_POS';

describe('Label 44 Preamble POS', () => {
  let plugin: Label_44_POS;
  const message = { label: '44', text: '' };
  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_44_POS(decoder);
  });

  test('matches Label 44 Preamble POS qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-44-pos');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['44'],
      preambles: ['00POS01', '00POS02', '00POS03', 'POS01', 'POS02', 'POS03'],
    });
  });
  test('decodes Label 44 Preamble POS02 variant 1', () => {
    // https://app.airframes.io/messages/3389060301
    message.text = 'POS02,N38171W077507,319,KJFK,KUZA,0926,0245,0327,004.6';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-44-pos');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.position.latitude).toBe(38.285);
    expect(decodeResult.raw.position.longitude).toBe(-77.845);
    expect(decodeResult.raw.altitude).toBe(31900);
    expect(decodeResult.raw.departure_icao).toBe('KJFK');
    expect(decodeResult.raw.arrival_icao).toBe('KUZA');
    expect(decodeResult.raw.message_timestamp).toBe(9900);
    expect(decodeResult.raw.eta_time).toBe(12420);
    expect(decodeResult.raw.fuel_in_tons).toBe(4.6);
    expect(decodeResult.formatted.items.length).toBe(8);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('38.285 N, 77.845 W');
    expect(decodeResult.formatted.items[1].label).toBe('Month of Year');
    expect(decodeResult.formatted.items[1].value).toBe('9');
    expect(decodeResult.formatted.items[2].label).toBe('Day of Month');
    expect(decodeResult.formatted.items[2].value).toBe('26');
    expect(decodeResult.formatted.items[3].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[3].value).toBe('02:45:00');
    expect(decodeResult.formatted.items[4].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[4].value).toBe('03:27:00');
    expect(decodeResult.formatted.items[5].label).toBe('Origin');
    expect(decodeResult.formatted.items[5].value).toBe('KJFK');
    expect(decodeResult.formatted.items[6].label).toBe('Destination');
    expect(decodeResult.formatted.items[6].value).toBe('KUZA');
    expect(decodeResult.formatted.items[7].label).toBe('Altitude');
    expect(decodeResult.formatted.items[7].value).toBe('31900 feet');
  });

  test('decodes Label 44 Preamble POS02 <invalid>', () => {
    message.text = 'POS02 Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-44-pos');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(0);
  });

  test('does not decode a report with an extra field', () => {
    // The fields would be read one place off.
    message.text = 'POS02,N38338W121179,GRD,KMHR,KPDX,0807,0003,0112,005.1,X';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
  });

  test('trims padded fields and leaves out asterisks', () => {
    message.text = '00POS03,N44100E021513,204,8D4 ,*,1211,1822,1839,*****';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.departure_icao).toBe('8D4');
    expect(decodeResult.raw.arrival_icao).toBeUndefined();
    expect(decodeResult.raw.fuel_in_tons).toBeUndefined();
  });

  test('keeps a position that cannot be read and decodes as partial', () => {
    message.text = 'POS02,N38638W121179,GRD,KMHR,KPDX,0807,0003,0112,005.1';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.position).toBeUndefined();
    expect(decodeResult.remaining.text).toBe('N38638W121179');
  });

  test('a blanked position is not kept', () => {
    message.text = 'POS02,*************,GRD,KMHR,KPDX,0807,0003,0112,005.1';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.position).toBeUndefined();
    expect(decodeResult.remaining.text).toBeUndefined();
  });
});
