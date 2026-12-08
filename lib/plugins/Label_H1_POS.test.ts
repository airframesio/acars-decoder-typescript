import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Arinc702 } from './ARINC_702';

describe('Label_H1 POS', () => {
  let plugin: Arinc702;
  const message = { label: 'H1', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Arinc702(decoder);
  });

  test('variant 1', () => {
    message.text =
      'POSN43312W123174,EASON,215754,370,EBINY,220601,ELENN,M48,02216,185/TS215754,0921227A40';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(7);
    // Raw field checks
    expect(decodeResult.raw.position.latitude).toBeCloseTo(43.52, 3);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-123.29, 3);
    expect(decodeResult.raw.altitude).toBe(37000);
    expect(decodeResult.raw.outside_air_temperature).toBe(-48);
    expect(decodeResult.raw.wind_direction).toBe(22);
    expect(decodeResult.raw.wind_speed).toBe(16);
    expect(decodeResult.raw.fuel_remaining).toBe(18500);
  });

  test('variant 2', () => {
    message.text =
      'POSN45209W122550,PEGTY,220309,134,MINNE,220424,HISKU,M6,060013,269,366,355K,292K,730A5B';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(11);
    // Raw field checks
    expect(decodeResult.raw.position.latitude).toBeCloseTo(45.348, 2);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-122.917, 2);
    expect(decodeResult.raw.altitude).toBe(13400);
    expect(decodeResult.raw.outside_air_temperature).toBe(-6);
    expect(decodeResult.raw.wind_direction).toBe(60);
    expect(decodeResult.raw.wind_speed).toBe(13);
    expect(decodeResult.raw.fuel_remaining).toBe(26900);
  });

  test('variant 3', () => {
    message.text =
      'POSN43030W122406,IBALL,220516,380,AARON,220816,MOXEE,M47,0047,86/TS220516,092122BF64';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(6);
    // Raw field checks
    expect(decodeResult.raw.position.latitude).toBeCloseTo(43.05, 2);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-122.677, 2);
    expect(decodeResult.raw.altitude).toBe(38000);
    expect(decodeResult.raw.outside_air_temperature).toBe(-47);
    expect(decodeResult.raw.wind_direction).toBeUndefined();
    expect(decodeResult.raw.wind_speed).toBeUndefined();
    expect(decodeResult.raw.fuel_remaining).toBe(8600);
  });

  test('variant 4', () => {
    message.text =
      'POSN33225W079428,SCOOB,232933,340,ENEME,235712,FETAL,M42,003051,15857F6';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(7);
    // Raw field checks
    expect(decodeResult.raw.position.latitude).toBeCloseTo(33.375, 2);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-79.713, 2);
    expect(decodeResult.raw.altitude).toBe(34000);
    expect(decodeResult.raw.outside_air_temperature).toBe(-42);
    expect(decodeResult.raw.wind_direction).toBe(3);
    expect(decodeResult.raw.wind_speed).toBe(51);
    expect(decodeResult.raw.fuel_remaining).toBe(15800);
  });

  test('variant 5', () => {
    // https://app.airframes.io/messages/2184441420
    message.text =
      'POSN38531W078000,CSN-01,112309,310,CYN-02,114151,ACK,M40,26067,22479226';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(7);
    // Raw field checks
    expect(decodeResult.raw.position.latitude).toBeCloseTo(38.885, 2);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-78.0, 2);
    expect(decodeResult.raw.altitude).toBe(31000);
    expect(decodeResult.raw.outside_air_temperature).toBe(-40);
    expect(decodeResult.raw.wind_direction).toBe(260);
    expect(decodeResult.raw.wind_speed).toBe(67);
    expect(decodeResult.raw.fuel_remaining).toBe(224700);
  });

  test('variant 6', () => {
    // https://app.airframes.io/messages/2295027018
    message.text =
      'POS/RFSCOOB.KEMPR.ECG.OHPEA.TOMMZ.OXANA.ZZTOP.OMALA.WILYY.KANUX.GALVN.KASAR.LNHOM.SLUKA.FIPEK.PUYYA.PLING.KOLAO.JETSSF2FC';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.formatted.items.length).toBe(3);
    expect(decodeResult.formatted.items[0].label).toBe('Route Status');
    expect(decodeResult.formatted.items[0].value).toBe('Route Filed');
    expect(decodeResult.formatted.items[1].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[1].value).toBe(
      'SCOOB > KEMPR > ECG > OHPEA > TOMMZ > OXANA > ZZTOP > OMALA > WILYY > KANUX > GALVN > KASAR > LNHOM > SLUKA > FIPEK > PUYYA > PLING > KOLAO > JETSS',
    );
    expect(decodeResult.formatted.items[2].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[2].value).toBe('0xf2fc');
  });

  test('<invalid>', () => {
    message.text = 'POS Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.formatted.description).toBe('Unknown');
    expect(decodeResult.message).toBe(message);
  });

  test('#short variant', () => {
    // https://app.airframes.io/messages/2368445399
    message.text =
      '#M1BPOSN37533W096476,ROKNE,185212,330,DOSOA,190059,BUM,M50,272100,1571541';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(7);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('37.888 N, 96.793 W');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('33000 feet');
    expect(decodeResult.formatted.items[2].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[2].value).toBe(
      'ROKNE@18:52:12 > DOSOA@19:00:59 > BUM',
    );
    expect(decodeResult.formatted.items[3].label).toBe(
      'Outside Air Temperature (C)',
    );
    expect(decodeResult.formatted.items[3].value).toBe('-50 degrees');
    expect(decodeResult.formatted.items[6].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[6].value).toBe('0x1541');

    expect(decodeResult.remaining.text).toBe('');
    expect(decodeResult.raw.wind_direction).toBe(272);
    expect(decodeResult.raw.wind_speed).toBe(100);
    expect(decodeResult.raw.fuel_remaining).toBe(15700);
  });

  test('# variant 7', () => {
    // https://app.airframes.io/messages/2434835903
    message.text =
      'F37AMCLL93#M1BPOS/ID746026,,/DC03032024,173207/MR1,/ET031846/PSN42579W108090,173207,320,WAIDE,031759,WEDAK,M49,267070,T468/CG264,110,360/FB742/VR324E17';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.raw.tail).toBe('746026');
    expect(decodeResult.raw.mission_number).toBe('');
    expect(decodeResult.raw.message_timestamp).toBe(1709487127);
    expect(decodeResult.raw.day).toBe(3);
    expect(decodeResult.raw.eta_time).toBe(67560);
    expect(decodeResult.raw.position.latitude).toBe(42.965);
    expect(decodeResult.raw.position.longitude).toBe(-108.15);
    expect(decodeResult.raw.altitude).toBe(32000);
    expect(decodeResult.raw.outside_air_temperature).toBe(-49);
    expect(decodeResult.raw.route.waypoints.length).toBe(3);
    expect(decodeResult.raw.route.waypoints[0].name).toBe('WAIDE');
    expect(decodeResult.raw.route.waypoints[0].time).toBe(63127);
    expect(decodeResult.raw.route.waypoints[1].name).toBe('WEDAK');
    expect(decodeResult.raw.route.waypoints[1].time).toBe(11879);
    expect(decodeResult.raw.route.waypoints[2].name).toBe('?');
    expect(decodeResult.raw.center_of_gravity).toBe(26.4);
    expect(decodeResult.raw.cg_lower_limit).toBe(11.0);
    expect(decodeResult.raw.cg_upper_limit).toBe(36.0);
    expect(decodeResult.raw.fuel_on_board).toBe(742);
    expect(decodeResult.raw.version).toBe(3.2);
    expect(decodeResult.raw.checksum).toBe(0x4e17);
    expect(decodeResult.formatted.items.length).toBe(17);
    expect(decodeResult.raw.wind_direction).toBe(267);
    expect(decodeResult.raw.wind_speed).toBe(70);
    expect(decodeResult.raw.airspeed).toBe(468);
    expect(decodeResult.remaining.text).toBe('F37A#M1B/');
  });

  test('variant 8', () => {
    // https://app.airframes.io/messages/2500335076
    message.text =
      'POS/TS080616,210324/DTMMGL,29O,64,103316/PR1754,231,350,189,,0,0,,M45,185,,,P16,P0,36000,,1565,250/RP:DA:MMTJ:AA:MMGL:R:27O:D:TUMA2B..SANFE.UT4..LMM:A:LONV1D:AP:ILSZ29.PLADE(29O)9D1C';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    // /PR idx3 now emits fuel_remaining instead of fuel_on_board (ARINC 702A-5)
    expect(decodeResult.formatted.items.length).toBe(25);
    expect(decodeResult.formatted.items[0].label).toBe('Destination');
    expect(decodeResult.formatted.items[0].value).toBe('MMGL');
    expect(decodeResult.formatted.items[1].label).toBe('Arrival Runway');
    expect(decodeResult.formatted.items[1].value).toBe('29O');
    // /DT predicted fuel remaining (hundreds of pounds), distinct from the
    // current fuel on board decoded from /PR idx3 below.
    expect(decodeResult.formatted.items[2].label).toBe('Fuel at Destination');
    expect(decodeResult.formatted.items[2].value).toBe('6400');
    expect(decodeResult.formatted.items[3].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[3].value).toBe('10:33:16');
    expect(decodeResult.formatted.items[4].label).toBe('Gross Weight');
    expect(decodeResult.formatted.items[4].value).toBe('175400 pounds');
    expect(decodeResult.formatted.items[5].label).toBe('Center of Gravity');
    expect(decodeResult.formatted.items[5].value).toBe('23.1 %');
    expect(decodeResult.formatted.items[6].label).toBe('Cruise Altitude');
    expect(decodeResult.formatted.items[6].value).toBe('35000 feet');
    // /PR idx3 = FUEL REMAINING (ARINC 702A-5 Att. 7 §7), not Fuel On Board
    expect(decodeResult.formatted.items[7].label).toBe('Fuel Remaining');
    expect(decodeResult.formatted.items[7].value).toBe('18900');
    expect(decodeResult.formatted.items[8].label).toBe('Reserve Fuel');
    expect(decodeResult.formatted.items[8].value).toBe('0 pounds');
    expect(decodeResult.formatted.items[9].label).toBe('Cost Index');
    expect(decodeResult.formatted.items[9].value).toBe('0');
    expect(decodeResult.formatted.items[10].label).toBe(
      'Cruise Temperature (C)',
    );
    expect(decodeResult.formatted.items[10].value).toBe('-45 degrees');
    // Mexico's transition altitude is 18,500 feet
    expect(decodeResult.formatted.items[11].label).toBe('Transition Altitude');
    expect(decodeResult.formatted.items[11].value).toBe('18500 feet');
    expect(decodeResult.formatted.items[12].label).toBe('Assumed Temperature');
    expect(decodeResult.formatted.items[12].value).toBe('16 degrees');
    expect(decodeResult.formatted.items[13].label).toBe('Derate (probable)');
    expect(decodeResult.formatted.items[13].value).toBe('0');
    expect(decodeResult.formatted.items[14].label).toBe('Block Fuel');
    expect(decodeResult.formatted.items[14].value).toBe('36000 pounds');
    expect(decodeResult.formatted.items[15].label).toBe('Zero Fuel Weight');
    expect(decodeResult.formatted.items[15].value).toBe('156500 pounds');
    expect(decodeResult.formatted.items[16].label).toBe('Zero Fuel CG');
    expect(decodeResult.formatted.items[16].value).toBe('25.0 % MAC');
    expect(decodeResult.formatted.items[17].label).toBe('Route Status');
    expect(decodeResult.formatted.items[17].value).toBe('Route Planned');
    expect(decodeResult.formatted.items[18].label).toBe('Origin');
    expect(decodeResult.formatted.items[18].value).toBe('MMTJ');
    expect(decodeResult.formatted.items[19].label).toBe('Destination');
    expect(decodeResult.formatted.items[19].value).toBe('MMGL');
    expect(decodeResult.formatted.items[20].label).toBe('Departure Runway');
    expect(decodeResult.formatted.items[20].value).toBe('27O');
    expect(decodeResult.formatted.items[21].label).toBe('Departure Procedure');
    expect(decodeResult.formatted.items[21].value).toBe(
      'TUMA2B: >> SANFE > UT4 >> LMM',
    );
    expect(decodeResult.formatted.items[22].label).toBe('Arrival Procedure');
    expect(decodeResult.formatted.items[22].value).toBe('LONV1D');
    expect(decodeResult.formatted.items[23].label).toBe('Approach Procedure');
    expect(decodeResult.formatted.items[23].value).toBe(
      'ILSZ29 starting at PLADE(29O)',
    );
    expect(decodeResult.formatted.items[24].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[24].value).toBe('0x9d1c');
    expect(decodeResult.remaining.text).toBe('');
  });

  test('variant 1 with offset', () => {
    // https://app.airframes.io/messages/2500335076
    message.text =
      'POSN33204W114082,BLH176-0093,062056,330,SALOM180-0127,062211,KOFFA180-0148,M49,30628,3201251';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(7);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('33.340 N, 114.137 W');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('33000 feet');
    expect(decodeResult.formatted.items[2].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[2].value).toBe(
      'BLH[176° 9.3nm]@06:20:56 > SALOM[180° 12.7nm]@06:22:11 > KOFFA[180° 14.8nm]',
    );
    expect(decodeResult.formatted.items[3].label).toBe(
      'Outside Air Temperature (C)',
    );
    expect(decodeResult.formatted.items[3].value).toBe('-49 degrees');
    expect(decodeResult.formatted.items[6].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[6].value).toBe('0x1251');
    expect(decodeResult.remaining.text).toBe('');
    expect(decodeResult.raw.wind_direction).toBe(306);
    expect(decodeResult.raw.wind_speed).toBe(28);
    expect(decodeResult.raw.fuel_remaining).toBe(32000);
  });

  test('variant 9', () => {
    // https://app.airframes.io/messages/3110992692
    message.text =
      'POSN39164W077259,FORKL,231828,51,THRET,231917,TOOPR,P16,1726,167,/TS231828,2807244841';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(6);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('39.273 N, 77.432 W');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('5100 feet');
    expect(decodeResult.formatted.items[2].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[2].value).toBe(
      'FORKL@23:18:28 > THRET@23:19:17 > TOOPR',
    );
    expect(decodeResult.formatted.items[3].label).toBe(
      'Outside Air Temperature (C)',
    );
    expect(decodeResult.formatted.items[3].value).toBe('16 degrees');
    expect(decodeResult.formatted.items[5].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[5].value).toBe('0x4841');
    expect(decodeResult.remaining.text).toBe('1726');
    expect(decodeResult.raw.wind_direction).toBeUndefined();
    expect(decodeResult.raw.wind_speed).toBeUndefined();
    expect(decodeResult.raw.fuel_remaining).toBe(16700);
  });

  test('variant 10', () => {
    // https://app.airframes.io/messages/3393214562
    message.text =
      'POSN51194E004527,EH556,104241,174,CIV,105208,MEDIL,M20,290016,191/RP:DA:EHEH:AA:LEIB..CIV.N872.MEDIL.UN872.KOVIN.UM728.RESMI.UN857.DISAK..DIRMO..ETAMO..ADEKA..MOKDI..MEN..BADAM..KANIG..KENAS.N855.POS/PR1496,150,370,191,,55,10,248028,M47,30,P19,P0/FHCIV,105208,273K,3226,175,M41,252027,450,N,221,62.MEDIL,105411,267K,3439,172,M44,250028,459,N,203,15.PITHI,105533,259K,3584,170,M47,249028,456,N,203,10.LESDO,105859,252K,3700,167,M47,248028,456,N,203,25.KOVIN,110153,252K,3700,164,M47,248028,456,N,203,21.DUCRA,110705,252K,3700,160,M47,248028,456,N,213,37.RESMI,111101,251K,3700,156,M47,248028,455,N,213,28.DEKOD,111325,251K,3700,154,M47,248028,455,N,192,17.DISAK,111438,251K,3700,153,M47,248028,454,N,172,9.DIRMO,112306,251K,3700,145,M47,248028,454,N,178,63.ETAMO,112514,250K,3700,143,M47,248028,453,N,158,16.ADEKA,113339,250K,3700,136,M47,248028,454,N,147,64.MOKDI,114139,251K,3700,129,M47,248028,454,N,181,59.MEN,114429,251K,3700,127,M47,248028,454,N,181,21.BADAM,114843,251K,3700,123,M47,248028,454,N,179,31.KANIG,120154,250K,3700,111,M47,248028,453,N,185,97.KENAS,121800,250K,3700,98,M47,248028,453,N,177,119.POS,122257,250K,3018,96,M45,248023,395,N,182,34.LEIB,124503,150K,2,89,P15,000000,161,N,231,103/DTLEIB,,89,124503,7353B2';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Position Report');
    // The /PR idx3 fuel (191) agrees with the POSN field, so it is consumed
    // and the report keeps the single POSN Fuel Remaining item.
    expect(decodeResult.formatted.items.length).toBe(23);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('51.323 N, 4.878 E');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('17400 feet');
    expect(decodeResult.formatted.items[2].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[2].value).toBe(
      'EH556@10:42:41 > CIV@10:52:08 > MEDIL',
    );
    expect(decodeResult.formatted.items[3].label).toBe(
      'Outside Air Temperature (C)',
    );
    expect(decodeResult.formatted.items[3].value).toBe('-20 degrees');
    expect(decodeResult.formatted.items[6].label).toBe('Route Status');
    expect(decodeResult.formatted.items[6].value).toBe('Route Planned');
    expect(decodeResult.formatted.items[7].label).toBe('Origin');
    expect(decodeResult.formatted.items[7].value).toBe('EHEH');
    expect(decodeResult.formatted.items[8].label).toBe('Destination');
    expect(decodeResult.formatted.items[8].value).toBe(
      'LEIB..CIV.N872.MEDIL.UN872.KOVIN.UM728.RESMI.UN857.DISAK..DIRMO..ETAMO..ADEKA..MOKDI..MEN..BADAM..KANIG..KENAS.N855.POS',
    );
    // the /PR cruise values no longer replace the report's own altitude and temperature
    expect(decodeResult.raw.altitude).toBe(17400);
    expect(decodeResult.raw.outside_air_temperature).toBe(-20);
    expect(decodeResult.formatted.items[9].label).toBe('Gross Weight');
    expect(decodeResult.formatted.items[9].value).toBe('149600 pounds');
    expect(decodeResult.formatted.items[10].label).toBe('Center of Gravity');
    expect(decodeResult.formatted.items[10].value).toBe('15 %');
    expect(decodeResult.formatted.items[11].label).toBe('Cruise Altitude');
    expect(decodeResult.formatted.items[11].value).toBe('37000 feet');
    // idx4 is empty in this /PR, so Plan or Block Fuel is not present; idx5 = Reserve Fuel
    expect(decodeResult.formatted.items[12].label).toBe('Reserve Fuel');
    expect(decodeResult.formatted.items[12].value).toBe('5500 pounds');
    expect(decodeResult.formatted.items[13].label).toBe('Cost Index');
    expect(decodeResult.formatted.items[13].value).toBe('10');
    expect(decodeResult.formatted.items[14].label).toBe('Cruise Wind');
    expect(decodeResult.formatted.items[14].value).toBe(
      '248 degrees at 28 knots',
    );
    expect(decodeResult.formatted.items[15].label).toBe(
      'Cruise Temperature (C)',
    );
    expect(decodeResult.formatted.items[15].value).toBe('-47 degrees');
    // Eindhoven's transition altitude is 3,000 feet
    expect(decodeResult.formatted.items[16].label).toBe('Transition Altitude');
    expect(decodeResult.formatted.items[16].value).toBe('3000 feet');
    expect(decodeResult.formatted.items[17].label).toBe('Assumed Temperature');
    expect(decodeResult.formatted.items[17].value).toBe('19 degrees');
    expect(decodeResult.formatted.items[18].label).toBe('Derate (probable)');
    expect(decodeResult.formatted.items[18].value).toBe('0');
    // an empty /DT runway is no longer published
    expect(decodeResult.formatted.items[19].label).toBe('Fuel at Destination');
    expect(decodeResult.formatted.items[19].value).toBe('8900');
    expect(decodeResult.formatted.items[20].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[20].value).toBe('12:45:03');
    expect(decodeResult.formatted.items[21].label).toBe('Report Stimulus');
    expect(decodeResult.formatted.items[21].value).toBe('73');
    expect(decodeResult.formatted.items[22].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[22].value).toBe('0x53b2');
    expect(decodeResult.remaining.text).toContain('FHCIV');
  });

  test('decodes /.POS', () => {
    // https://app.airframes.io/messages/2500488708
    message.text =
      '/.POS/TS100316,210324/PSS35333W058220,,100316,250,S37131W059150,101916,S39387W060377,M23,27282,241,780,MANUAL,0,813E711';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.raw.message_timestamp).toBe(1711015396);
    expect(decodeResult.raw.position.latitude).toBeCloseTo(-35.555, 3);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-58.367, 3);
    expect(decodeResult.raw.altitude).toBe(25000);
    expect(decodeResult.raw.route.waypoints.length).toBe(3);
    expect(decodeResult.raw.checksum).toBe(0xe711);
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.remaining.text).toBe('/.27282,241,780,MANUAL,0,813');
  });

  test('decodes duplicate data', () => {
    message.text =
      'POSN39220W078258,MRB18,044034,340,EYT19,044427,COL20,M49,27369,436,813/PSN39220W078258,MRB18,044034,340,EYT19,044427,COL20,M49,27369,436,813,ECON CRZ,0,25140035';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Position Report');

    expect(decodeResult.formatted.items.length).toBe(11);
    expect(decodeResult.formatted.items[0].type).toBe('aircraft_position');
    expect(decodeResult.formatted.items[0].code).toBe('POS');
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('39.367 N, 78.430 W');
    expect(decodeResult.formatted.items[1].type).toBe('altitude');
    expect(decodeResult.formatted.items[1].code).toBe('ALT');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('34000 feet');
    expect(decodeResult.formatted.items[2].type).toBe('aircraft_route');
    expect(decodeResult.formatted.items[2].code).toBe('ROUTE');
    expect(decodeResult.formatted.items[2].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[2].value).toBe(
      'MRB18@04:40:34 > EYT19@04:44:27 > COL20',
    );
    expect(decodeResult.formatted.items[3].type).toBe(
      'outside_air_temperature',
    );
    expect(decodeResult.formatted.items[3].code).toBe('OATEMP');
    expect(decodeResult.formatted.items[3].label).toBe(
      'Outside Air Temperature (C)',
    );
    expect(decodeResult.formatted.items[3].value).toBe('-49 degrees');
    // YAY DUPLICATES!
    expect(decodeResult.formatted.items[6].type).toBe('aircraft_position');
    expect(decodeResult.formatted.items[6].code).toBe('POS');
    expect(decodeResult.formatted.items[6].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[6].value).toBe('39.367 N, 78.430 W');
    expect(decodeResult.formatted.items[7].type).toBe('altitude');
    expect(decodeResult.formatted.items[7].code).toBe('ALT');
    expect(decodeResult.formatted.items[7].label).toBe('Altitude');
    expect(decodeResult.formatted.items[7].value).toBe('34000 feet');
    expect(decodeResult.formatted.items[8].type).toBe('aircraft_route');
    expect(decodeResult.formatted.items[8].code).toBe('ROUTE');
    expect(decodeResult.formatted.items[8].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[8].value).toBe(
      'MRB18@04:40:34 > EYT19@04:44:27 > COL20',
    );
    expect(decodeResult.formatted.items[9].type).toBe(
      'outside_air_temperature',
    );
    expect(decodeResult.formatted.items[9].code).toBe('OATEMP');
    expect(decodeResult.formatted.items[9].label).toBe(
      'Outside Air Temperature (C)',
    );
    expect(decodeResult.formatted.items[9].value).toBe('-49 degrees');
    // And then the end
    expect(decodeResult.formatted.items[10].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[10].value).toBe('0x0035');
    expect(decodeResult.remaining.text).toBe(
      '813,27369,436,813,ECON CRZ,0,2514',
    );
  });

  test('decodes Southwest variant', () => {
    // WN1793 KPIT-KLAS in the climb
    message.text =
      'POSN40281W080542,DILNE,021507,158,TVTRN,56,022414,ROD,M8,276031,366K,290K,1594,370,KPIT,KLAS,,182,062759,1633,73/PR1594,238,340,370,,44,9,287060,M51,180,P0,P0/RI:DA:KPIT:AA:KLAS..TVTRN..ROD..DONVE..SPI..AGENT..KK57E..DUUZE..KD51W..FLOOD..KD48S..TYEGR:A:CHOWW4.TYEGR:F:WOLPH48AF';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.raw.position?.latitude).toBeCloseTo(40.468, 3);
    expect(decodeResult.raw.position?.longitude).toBeCloseTo(-80.903, 3);
    expect(decodeResult.raw.altitude).toBe(15800);
    expect(decodeResult.formatted.items[2].label).toBe('Aircraft Route');
    expect(decodeResult.formatted.items[2].value).toBe(
      'DILNE@02:15:07 > TVTRN@02:24:14 > ROD',
    );
    expect(decodeResult.raw.next_waypoint_distance).toBe(56);
    expect(decodeResult.raw.outside_air_temperature).toBe(-8);
    expect(decodeResult.raw.wind_direction).toBe(276);
    expect(decodeResult.raw.wind_speed).toBe(31);
    expect(decodeResult.raw.airspeed).toBe(366);
    expect(decodeResult.raw.indicated_airspeed).toBe(290);
    expect(decodeResult.raw.gross_weight).toBe(159400);
    expect(decodeResult.raw.fuel_remaining).toBeUndefined();
    expect(decodeResult.raw.departure_icao).toBe('KPIT');
    expect(decodeResult.formatted.items[11].label).toBe('Destination');
    expect(decodeResult.formatted.items[11].value).toBe('KLAS');
    expect(decodeResult.raw.arrival_runway).toBeUndefined();
    expect(decodeResult.raw.destination_fuel).toBe(18200);
    expect(decodeResult.raw.eta_time).toBe(6 * 3600 + 27 * 60 + 59);
    expect(decodeResult.raw.destination_distance).toBe(1633);
    expect(decodeResult.raw.cruise_altitude).toBe(34000);
    expect(decodeResult.raw.cruise_temperature).toBe(-51);
    expect(decodeResult.raw.transition_altitude).toBe(18000);
    expect(decodeResult.raw.center_of_gravity).toBe(23.8);
    expect(decodeResult.raw.reserve_fuel).toBe(4400);
    expect(decodeResult.raw.cost_index).toBe(9);
    expect(decodeResult.raw.taxi_fuel).toBeUndefined();
    expect(decodeResult.raw.cruise_wind_direction).toBe(287);
    expect(decodeResult.raw.cruise_wind_speed).toBe(60);
    expect(decodeResult.raw.assumed_temperature).toBe(0);
    expect(decodeResult.raw.derate).toBe(0);
    expect(decodeResult.raw.report_stimulus).toBe('73');
    expect(decodeResult.remaining.text).toBe('');
  });

  test('decodes Southwest variant with a destination runway', () => {
    message.text =
      'POSN41167W082339,AYYLE,123109,191,BRNIN,3,123139,GTLKE,M15,270024,423K,319K,1271,138,KCLE,KMDW,31R,103,131033,240,73/PR1271,222,260,138,,63,80,275023,M32,180,P0,P0/RI:DA:KCLE:AA:KMDW(31R):D:GTLKE6.BAGEL:F:BAGEL:A:PANGG7.BAGEL:F:HILLS:AP:ILS 31R.HILLS:F:EON8E85';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.items[12].label).toBe('Arrival Runway');
    expect(decodeResult.formatted.items[12].value).toBe('31R');
    expect(decodeResult.raw.next_waypoint_distance).toBe(3);
    expect(decodeResult.raw.gross_weight).toBe(127100);
    expect(decodeResult.raw.cruise_altitude).toBe(26000);
    expect(decodeResult.raw.center_of_gravity).toBe(22.2);
    expect(decodeResult.raw.reserve_fuel).toBe(6300);
    expect(decodeResult.raw.cost_index).toBe(80);
    expect(decodeResult.raw.taxi_fuel).toBeUndefined();
    expect(decodeResult.raw.wind_direction).toBe(270);
    expect(decodeResult.raw.wind_speed).toBe(24);
    expect(decodeResult.raw.cruise_wind_direction).toBe(275);
    expect(decodeResult.raw.cruise_wind_speed).toBe(23);
    expect(decodeResult.raw.assumed_temperature).toBe(0);
    expect(decodeResult.raw.derate).toBe(0);
    expect(decodeResult.raw.report_stimulus).toBe('73');
    expect(decodeResult.remaining.text).toBe('');
  });

  test('decodes Southwest variant on a vectors leg', () => {
    // no distance or ETA to the next waypoint
    message.text =
      'POSN30372W097531,RW18R,164804,166,VECTOR,,,WLMRT,M2,182016,389K,300K,1347,205,KAUS,KDEN,,133,182028,2,73/PR1347,222,400,205,,80,41,076016,M55,180,P0,P0/WQ400:ABI.DOGIN.ZIGEE71E2';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.items[2].value).toBe(
      'RW18R@16:48:04 > VECTOR > WLMRT',
    );
    expect(decodeResult.raw.next_waypoint_distance).toBeUndefined();
    expect(decodeResult.raw.airspeed).toBe(389);
    expect(decodeResult.raw.destination_fuel).toBe(13300);
    expect(decodeResult.raw.center_of_gravity).toBe(22.2);
    expect(decodeResult.raw.reserve_fuel).toBe(8000);
    expect(decodeResult.raw.cost_index).toBe(41);
    expect(decodeResult.raw.taxi_fuel).toBeUndefined();
    expect(decodeResult.raw.wind_direction).toBe(182);
    expect(decodeResult.raw.wind_speed).toBe(16);
    expect(decodeResult.raw.cruise_wind_direction).toBe(76);
    expect(decodeResult.raw.cruise_wind_speed).toBe(16);
    expect(decodeResult.raw.assumed_temperature).toBe(0);
    expect(decodeResult.raw.derate).toBe(0);
    expect(decodeResult.raw.report_stimulus).toBe('73');
    expect(decodeResult.remaining.text).toBe('');
  });

  test('decodes Southwest variant with blank fields', () => {
    // on the ground: no last waypoint, wind, gross weight, ETA or distance to go
    message.text =
      'POSN42218W071010,,111128,0,520,0,,NHANT,P17,,100K,045K,,150,KBOS,KBWI,33L,,,,73/PR,222,,150,,,,,,180,P0,P0/RI:DA:KBOS:AA:KBWI:R:04R(33L):D:SSOXS7:F:SSOXS..DISCO..SSOXS.Q167.ZIZZI..KNUKK..ATR..LAFLN:A:MIIDY4.LAFLN:F:JANNS:AP:ILS 33L.JANNS:F:YANNIACF9';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.altitude).toBe(0);
    expect(decodeResult.raw.wind_speed).toBeUndefined();
    expect(decodeResult.raw.gross_weight).toBeUndefined();
    expect(decodeResult.raw.fuel_remaining).toBeUndefined();
    expect(decodeResult.raw.destination_fuel).toBeUndefined();
    expect(decodeResult.raw.cruise_altitude).toBeUndefined();
    expect(decodeResult.raw.transition_altitude).toBe(18000);
    expect(decodeResult.raw.center_of_gravity).toBe(22.2);
    expect(decodeResult.raw.assumed_temperature).toBe(0);
    expect(decodeResult.raw.derate).toBe(0);
    expect(decodeResult.raw.report_stimulus).toBe('73');
    expect(decodeResult.remaining.text).toBe('');
  });

  test('decodes a Southwest /PR with a field missing', () => {
    // WN1793 with the last /PR field removed and the checksum redone: the fields keep their
    // meaning, so the ones still there are decoded
    message.text =
      'POSN40281W080542,DILNE,021507,158,TVTRN,56,022414,ROD,M8,276031,366K,290K,1594,370,KPIT,KLAS,,182,062759,1633,73/PR1594,238,340,370,,44,9,287060,M51,180,P0/RI:DA:KPIT:AA:KLAS..TVTRN..ROD..DONVE..SPI..AGENT..KK57E..DUUZE..KD51W..FLOOD..KD48S..TYEGR:A:CHOWW4.TYEGR:F:WOLPH167E';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.next_waypoint_distance).toBe(56);
    expect(decodeResult.raw.altitude).toBe(15800);
    expect(decodeResult.raw.gross_weight).toBe(159400);
    expect(decodeResult.raw.fuel_remaining).toBeUndefined();
    expect(decodeResult.raw.center_of_gravity).toBe(23.8);
    expect(decodeResult.raw.cruise_altitude).toBe(34000);
    expect(decodeResult.raw.reserve_fuel).toBe(4400);
    expect(decodeResult.raw.cost_index).toBe(9);
    expect(decodeResult.raw.taxi_fuel).toBeUndefined();
    expect(decodeResult.raw.cruise_wind_direction).toBe(287);
    expect(decodeResult.raw.cruise_wind_speed).toBe(60);
    expect(decodeResult.raw.cruise_temperature).toBe(-51);
    expect(decodeResult.raw.transition_altitude).toBe(18000);
    expect(decodeResult.raw.assumed_temperature).toBe(0);
    // The last field (Pyy/derate) is the one that is missing.
    expect(decodeResult.raw.derate).toBeUndefined();
    expect(decodeResult.raw.report_stimulus).toBe('73');
    expect(decodeResult.remaining.text).toBe('');
  });

  test('decodes Label H1 Preamble #M1BPOS <invalid>', () => {
    message.text = '#M1BPOS Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.formatted.description).toBe('Unknown');
    expect(decodeResult.formatted.items.length).toBe(0);
  });
});

// Military (AMC-format) POS reports seen on Airframes, 2026-11-19 to 2026-11-21
describe('POS wind and speed', () => {
  const decoder = new MessageDecoder();
  const text =
    'F35AMCFAMC#M2BPOS/ID66162A,RCH3245,PAM7887W2324/DC20112026,161626/MR71,/ET201743/PSN31364E124002,161625,350,SADLI,201621,PONIK,M48,259144,M767T449/CG362,,/FB636/VR320012';

  test('wind, mach and true airspeed', () => {
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.mission?.basic).toBe('7887');
    expect(result.raw.altitude).toBe(35000);
    expect(result.raw.outside_air_temperature).toBe(-48);
    expect(result.raw.wind_direction).toBe(259);
    expect(result.raw.wind_speed).toBe(144);
    expect(result.raw.mach).toBe(0.767);
    expect(result.raw.airspeed).toBe(449);
  });

  test('wind direction over 360 is not decoded', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'F35AMCFAMC#M2BPOS/ID66162A,RCH3245,PAM7887W2324/DC20112026,161626/MR71,/ET201743/PSN31364E124002,161625,350,SADLI,201621,PONIK,M48,361018,M767T449/CG362,,/FB636/VR328587',
    });

    expect(result.decoded).toBe(true);
    expect(result.raw.wind_direction).toBeUndefined();
    expect(result.remaining.text).toContain('361018');
  });
  test('implausible Mach number is not decoded', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'F35AMCFAMC#M2BPOS/ID66162A,RCH3245,PAM7887W2324/DC20112026,161626/MR71,/ET201743/PSN31364E124002,161625,350,SADLI,201621,PONIK,M48,259144,M080T460/CG362,,/FB636/VR325CA9',
    });

    expect(result.decoded).toBe(true);
    expect(result.raw.mach).toBeUndefined();
    expect(result.raw.airspeed).toBeUndefined();
    expect(result.remaining.text).toContain('M080T460');
  });
  test('keeps a POSN fuel field that is not all digits', () => {
    const decodeResult = new Arinc702(decoder).decode({
      label: 'H1',
      text: 'POSN43312W123174,EASON,215754,370,EBINY,220601,ELENN,M48,02216,-1/TS215754,0921220664',
    });

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.fuel_remaining).toBeUndefined();
    expect(decodeResult.remaining.text).toBe('-1');
  });

  test('publishes POSN fuel once when /FB reports the same figure', () => {
    const decodeResult = new Arinc702(decoder).decode({
      label: 'H1',
      text: 'POSN43312W123174,EASON,215754,370,EBINY,220601,ELENN,M48,02216,185/FB18500/TS215754,0921227C0B',
    });

    expect(decodeResult.raw.fuel_remaining).toBeUndefined();
    expect(decodeResult.raw.fuel_on_board).toBe(18500);
    expect(
      decodeResult.formatted.items.filter((item) => /Fuel/.test(item.label))
        .length,
    ).toBe(1);
  });

  test('keeps a POSN fuel figure that disagrees with /FB', () => {
    const decodeResult = new Arinc702(decoder).decode({
      label: 'H1',
      text: 'POSN43312W123174,EASON,215754,370,EBINY,220601,ELENN,M48,02216,185/FB19000/TS215754,092122070A',
    });

    expect(decodeResult.raw.fuel_remaining).toBeUndefined();
    expect(decodeResult.raw.fuel_on_board).toBe(19000);
    expect(decodeResult.remaining.text).toContain('185');
  });
});
