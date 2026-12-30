import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_4A } from './Label_4A';

describe('Label 4A', () => {
  let plugin: Label_4A;
  const message = { label: '4A', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_4A(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-4a');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['4A'],
    });
  });

  test('decodes variant 1', () => {
    // https://app.airframes.io/messages/3451492279
    message.text = '063200,1910,.N343FR,FFT2028,KSLC,KORD,1,0632,RT0,LT0,';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-4a');
    expect(decodeResult.formatted.description).toBe('Latest New Format');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.remaining.text).toBe('RT0,LT0,');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].value).toBe('06:32:00');
    expect(decodeResult.formatted.items[1].code).toBe('TAIL');
    expect(decodeResult.formatted.items[1].value).toBe('N343FR');
    expect(decodeResult.formatted.items[2].code).toBe('CALLSIGN');
    expect(decodeResult.formatted.items[2].value).toBe('FFT2028');
    expect(decodeResult.formatted.items[3].code).toBe('ORG');
    expect(decodeResult.formatted.items[3].value).toBe('KSLC');
    expect(decodeResult.formatted.items[4].code).toBe('DST');
    expect(decodeResult.formatted.items[4].value).toBe('KORD');
  });

  test('decodes variant 1, no callsign', () => {
    // https://app.airframes.io/messages/3452310240
    message.text = '101606,1910,.N317FR,,KMDW,----,1,1016,RT0,LT1,';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-4a');
    expect(decodeResult.formatted.description).toBe('Latest New Format');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.remaining.text).toBe('RT0,LT1,');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].value).toBe('10:16:06');
    expect(decodeResult.formatted.items[1].code).toBe('TAIL');
    expect(decodeResult.formatted.items[1].value).toBe('N317FR');
    expect(decodeResult.formatted.items[2].code).toBe('ORG');
    expect(decodeResult.formatted.items[2].value).toBe('KMDW');
    expect(decodeResult.formatted.items[3].code).toBe('DST');
    expect(decodeResult.formatted.items[3].value).toBe('----');
  });

  test('decodes variant 2', () => {
    // https://app.airframes.io/messages/3461807403
    message.text =
      'N45129W093113MSP/07 ,204436123VECTORS,,P04,268044858,46904221';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-4a');
    expect(decodeResult.formatted.description).toBe('Latest New Format');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.remaining.text).toBe('268044858,46904221');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[0].code).toBe('POS');
    expect(decodeResult.formatted.items[0].value).toBe('45.215 N, 93.188 W');
    expect(decodeResult.formatted.items[1].code).toBe('ALT');
    expect(decodeResult.formatted.items[1].value).toBe('12300 feet');
    expect(decodeResult.formatted.items[2].code).toBe('ROUTE');
    expect(decodeResult.formatted.items[2].value).toBe(
      'MSP/07@20:44:36 > VECTORS',
    );
    expect(decodeResult.formatted.items[3].code).toBe('OATEMP');
    expect(decodeResult.formatted.items[3].value).toBe('4 degrees');
  });

  // Messages from the label 4A page of acars-message-documentation
  test.each([
    // https://app.airframes.io/messages/3451983935
    [
      'N50412E005316KON39 ,084417370GUBAX ,085553,M57,159003254,85609571',
      50.68667,
      5.52667,
      'KON39',
    ],
    // https://app.airframes.io/messages/3454406011
    [
      'N55051W001184LON49 ,170628360NAT01 ,170757,M53,224043875,84223361',
      55.085,
      -1.30667,
      'LON49',
    ],
    // https://app.airframes.io/messages/3462078219
    [
      'N42165W087534(1080 ),214529114BRTMN ,214803,P04,308018979,46205471',
      42.275,
      -87.89,
      '(1080 )',
    ],
  ])(
    'variant 2 reads degrees and decimal minutes in %s',
    (text, latitude, longitude, waypoint) => {
      message.text = text;
      const decodeResult = plugin.decode(message);

      expect(decodeResult.raw.position?.latitude).toBeCloseTo(latitude, 5);
      expect(decodeResult.raw.position?.longitude).toBeCloseTo(longitude, 5);
      expect(decodeResult.raw.route?.waypoints?.[0].name).toBe(waypoint);
    },
  );

  test('variant 2 reads a southern and eastern position', () => {
    // made-up message from issue #691
    message.text = 'S30300E081450AAAAA ,010203330BBBBB ,011500,M50,250100,1234';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.position?.latitude).toBeCloseTo(-30.5, 5);
    expect(decodeResult.raw.position?.longitude).toBeCloseTo(81.75, 5);
    expect(decodeResult.remaining.text).toBe('250100,1234');
  });

  test.each([
    ['minutes of 60 or more', 'N45600W093113'],
    ['a latitude over 90 degrees', 'N90001W093113'],
    ['a missing latitude digit', 'N4512W093113'],
    ['a missing longitude digit', 'N45129W09311'],
  ])('variant 2 publishes no position for %s', (_, coords) => {
    message.text = `${coords}MSP/07 ,204436123VECTORS,,P04,268044858,46904221`;
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.position).toBeUndefined();
    expect(decodeResult.remaining.text).toBe(`${coords},268044858,46904221`);
    // the rest of the message is still read
    expect(decodeResult.raw.altitude).toBe(12300);
    expect(decodeResult.raw.route?.waypoints?.[0].name).toBe('MSP/07');
  });

  test('variant 2 reads a waypoint that starts with digits', () => {
    message.text =
      'N45129W0931135530N ,204436123VECTORS,,P04,268044858,46904221';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.raw.position?.latitude).toBeCloseTo(45.215, 5);
    expect(decodeResult.raw.route?.waypoints?.[0].name).toBe('5530N');
  });

  test('decodes variant 3', () => {
    // https://globe.adsbexchange.com/?icao=A39AC6&showTrace=2024-09-22&timestamp=1727009085
    message.text = '124442,1320, 138,33467,N 41.093,W 72.677';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-4a');
    expect(decodeResult.formatted.description).toBe('Latest New Format');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.remaining.text).toBe(' 138');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].value).toBe('12:44:42');
    expect(decodeResult.formatted.items[1].code).toBe('ETA');
    expect(decodeResult.formatted.items[1].value).toBe('13:20:00');
    expect(decodeResult.formatted.items[2].code).toBe('ALT');
    expect(decodeResult.formatted.items[2].value).toBe('33467 feet');
    expect(decodeResult.formatted.items[3].code).toBe('POS');
    expect(decodeResult.formatted.items[3].value).toBe('41.093 N, 72.677 W');
  });

  test.each(['SEE NOTE,A,B,C,D,E', 'HELLO,A,B,C,D,E'])(
    'does not decode six fields of free text: %s',
    (text) => {
      message.text = text;
      const decodeResult = plugin.decode(message);

      expect(decodeResult.decoded).toBe(false);
      expect(decodeResult.decoder.decodeLevel).toBe('none');
      expect(decodeResult.remaining.text).toBe(text);
    },
  );

  test('decodes <invalid>', () => {
    // https://app.airframes.io/messages/3449413366
    message.text = 'DIS01,182103,WEN3100,WRONG CREW HAHAHA';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-4a');
    expect(decodeResult.formatted.description).toBe('Latest New Format');
    expect(decodeResult.formatted.items.length).toBe(0);
  });
});
