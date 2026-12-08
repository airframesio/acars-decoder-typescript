import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Arinc702 } from './ARINC_702';

describe('Label H1 Preamble PRG', () => {
  let plugin: Arinc702;
  const message = { label: 'H1', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Arinc702(decoder);
  });

  test('decodes Label H1 Preamble PRG message', () => {
    // https://app.airframes.io/messages/2400672008
    message.text = 'PRG/FNEXS67TP/DTEGPF,23O,67,214405,298262';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.flight_number).toBe('EXS67TP');
    // /DT element 3 is the predicted fuel remaining at destination
    // (0.1 Klbs); the trailing element is the report stimulus, not fuel.
    expect(decodeResult.raw.destination_fuel).toBe(6700);
    expect(decodeResult.raw.fuel_remaining).toBeUndefined();
    expect(decodeResult.raw.fuel_on_board).toBeUndefined();
    // data[4] of /DT is the report stimulus, kept as sent
    expect(decodeResult.raw.report_stimulus).toBe('29');
    expect(decodeResult.remaining.text).toBe('');
    expect(decodeResult.formatted.description).toBe('Progress Report');
    expect(decodeResult.formatted.items.length).toBe(6);
  });

  test('decodes Label H1 Preamble PRG/LR', () => {
    // https://app.airframes.io/messages/2400672684
    message.text =
      'PRG/LR,000855,SWA786,KBWI,KBOS,04R,25,1285,1192,93,1284,P4,001004,8,141K,D713,000950,2,291483';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.flight_number).toBe('SWA786');
    expect(decodeResult.formatted.description).toBe('Progress Report');
    expect(decodeResult.formatted.items.length).toBe(5);
  });

  test('decodes Label H1 Preamble #M1BPRG', () => {
    // https://app.airframes.io/messages/2403492320
    message.text =
      '#M1BPRG/DTEKCH,22L,69,141204,042/FNSAS87W/TS132645,2402246784';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.flight_number).toBe('SAS87W');
    expect(decodeResult.raw.message_timestamp).toBe(1708781205);
    expect(decodeResult.raw.destination_fuel).toBe(6900);
    expect(decodeResult.raw.fuel_on_board).toBeUndefined();
    expect(decodeResult.raw.report_stimulus).toBe('042');
    expect(decodeResult.remaining.text).toBe('');
    expect(decodeResult.formatted.description).toBe('Progress Report');
    expect(decodeResult.formatted.items.length).toBe(6);
  });

  test('decodes Label H1 PRG with flightplan', () => {
    // https://app.airframes.io/messages/2403398879
    message.text =
      'PRG/DTGCRR,03O,62,163055/PR1544,286,350,239,,0,66,,,50,,,P19,P0,27440,,1305,303/RP:DA:EDDB:AA:GCRR..N50059E004552..N49588E004338..N49241E002528..N49122E002199..PON.UN872..ERIGA..FUJTI:WS:FUJTI,360..BAKUP..BATAX..TAKAV..VEDOD:A:TERT1P:AP:ILSZ03.BAPAL(03O)226D';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Progress Report');
    // /PR idx3 now emits fuel_remaining instead of fuel_on_board (ARINC 702A-5)
    expect(decodeResult.formatted.items.length).toBe(22);
    expect(decodeResult.formatted.items[0].label).toBe('Destination');
    expect(decodeResult.formatted.items[0].value).toBe('GCRR');
    expect(decodeResult.formatted.items[1].label).toBe('Arrival Runway');
    expect(decodeResult.formatted.items[1].value).toBe('03O');
    expect(decodeResult.formatted.items[2].label).toBe('Fuel at Destination');
    expect(decodeResult.formatted.items[2].value).toBe('6200');
    expect(decodeResult.formatted.items[3].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[3].value).toBe('16:30:55');
    expect(decodeResult.formatted.items[4].label).toBe('Gross Weight');
    expect(decodeResult.formatted.items[4].value).toBe('154400 pounds');
    expect(decodeResult.formatted.items[5].label).toBe('Center of Gravity');
    expect(decodeResult.formatted.items[5].value).toBe('28.6 %');
    expect(decodeResult.formatted.items[6].label).toBe('Cruise Altitude');
    expect(decodeResult.formatted.items[6].value).toBe('35000 feet');
    // /PR idx3 = FUEL REMAINING (ARINC 702A-5 Att. 7 §7), not Fuel On Board
    expect(decodeResult.formatted.items[7].label).toBe('Fuel Remaining');
    expect(decodeResult.formatted.items[7].value).toBe('23900');
    expect(decodeResult.formatted.items[8].label).toBe('Reserve Fuel');
    expect(decodeResult.formatted.items[8].value).toBe('0 pounds');
    expect(decodeResult.formatted.items[9].label).toBe('Cost Index');
    expect(decodeResult.formatted.items[9].value).toBe('66');
    // Berlin's transition altitude is 5,000 feet
    expect(decodeResult.formatted.items[10].label).toBe('Transition Altitude');
    expect(decodeResult.formatted.items[10].value).toBe('5000 feet');
    expect(decodeResult.formatted.items[11].label).toBe('Assumed Temperature');
    expect(decodeResult.formatted.items[11].value).toBe('19 degrees');
    expect(decodeResult.formatted.items[12].label).toBe('Derate (probable)');
    expect(decodeResult.formatted.items[12].value).toBe('0');
    expect(decodeResult.formatted.items[13].label).toBe('Block Fuel');
    expect(decodeResult.formatted.items[13].value).toBe('27440 pounds');
    expect(decodeResult.formatted.items[14].label).toBe('Zero Fuel Weight');
    expect(decodeResult.formatted.items[14].value).toBe('130500 pounds');
    expect(decodeResult.formatted.items[15].label).toBe('Zero Fuel CG');
    expect(decodeResult.formatted.items[15].value).toBe('30.3 % MAC');
    expect(decodeResult.formatted.items[16].label).toBe('Route Status');
    expect(decodeResult.formatted.items[16].value).toBe('Route Planned');
    expect(decodeResult.formatted.items[17].label).toBe('Origin');
    expect(decodeResult.formatted.items[17].value).toBe('EDDB');
    expect(decodeResult.formatted.items[18].label).toBe('Destination');
    expect(decodeResult.formatted.items[18].value).toBe(
      'GCRR..N50059E004552..N49588E004338..N49241E002528..N49122E002199..PON.UN872..ERIGA..FUJTI',
    ); // TODO - pull out route
    expect(decodeResult.formatted.items[19].label).toBe('Arrival Procedure');
    expect(decodeResult.formatted.items[19].value).toBe('TERT1P');
    expect(decodeResult.formatted.items[20].label).toBe('Approach Procedure');
    expect(decodeResult.formatted.items[20].value).toBe(
      'ILSZ03 starting at BAPAL(03O)',
    );
    expect(decodeResult.formatted.items[21].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[21].value).toBe('0x226d');
    expect(decodeResult.remaining.text).toBe(
      ':WS:FUJTI,360..BAKUP..BATAX..TAKAV..VEDOD',
    );
  });

  test('decodes named runway inmarsat', () => {
    message.text = 'PRG/DT,KMDW,31R,62,031854,524,N38584W077333,171,732B3C';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.arrival_icao).toBe('KMDW');
    expect(decodeResult.raw.arrival_runway).toBe('31R');
    expect(decodeResult.raw.position.latitude).toBe(38.584);
    expect(decodeResult.raw.position.longitude).toBe(-77.333);
    expect(decodeResult.raw.destination_fuel).toBe(6200);
    // 524 nm from N38584W077333 to KMDW
    expect(decodeResult.raw.destination_distance).toBe(524);
    expect(decodeResult.raw.report_stimulus).toBe('73');
    expect(decodeResult.remaining.text).toBe('171');
    expect(decodeResult.raw.checksum).toBe(0x2b3c);
    expect(decodeResult.formatted.description).toBe('Progress Report');
    expect(decodeResult.formatted.items.length).toBe(8);
  });

  test('decodes Label H1 Preamble PRG <invalid>', () => {
    message.text = 'PRG Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.formatted.description).toBe('Unknown');
    expect(decodeResult.formatted.items.length).toBe(0);
  });
});
