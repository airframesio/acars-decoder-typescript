import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

// Boeing 737 ACMS reports, cruise reports, 777 SB01 snapshots, 787 `#EI`
// uplinks and A380 ACMS reports, from production messages.
describe('Label H1 ACMS reports', () => {
  let decoder: MessageDecoder;

  beforeEach(() => {
    decoder = new MessageDecoder();
  });

  const decode = (text: string) => decoder.decode({ label: 'H1', text });

  test('decodes a B31B climb report', () => {
    const result = decode(
      'B31BN1801U  306868 KBURKLASCL301126151801 7593040602982602987BCG3C-L200-0004  4630 -850220122690361  170   98141800151758',
    );
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-maintenance');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('ACMS Report');
    expect(result.raw.tail).toBe('N1801U');
    expect(result.raw.flight_number).toBe('868');
    expect(result.raw.departure_icao).toBe('KBUR');
    expect(result.raw.arrival_icao).toBe('KLAS');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 10, 30, 15, 18, 1) / 1000,
    );
    expect(result.raw.software_version).toBe('BCG3C-L200-0004');
    expect(result.raw.maintenance).toEqual({
      family: 'boeing_ahm',
      report: 'B31B',
      name: 'ACMS B31B Climb',
      phase: 'CL',
    });
    expect(result.remaining.text?.startsWith('306,')).toBe(true);
  });

  test('decodes a B43C cruise report whose tail starts with a space', () => {
    const result = decode(
      'B43C\r\n N8848Q 4382198KINDKAUSER011226015853\r\n 115 46360A79660B017BCG3C-L200-0004\r\n 40007-1198237337730786 -303 -570115280',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N8848Q');
    expect(result.raw.flight_number).toBe('2198');
    expect(result.raw.departure_icao).toBe('KIND');
    expect(result.raw.arrival_icao).toBe('KAUS');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 1, 58, 53) / 1000,
    );
    expect(result.raw.maintenance.name).toBe('ACMS B43C Cruise');
  });

  test('decodes an A53A report with a cut tail field', () => {
    const result = decode(
      'A53A\r\nC      3011201818533318\r\n21214MMSDCYVRESBSM22-H200-0004\r\n60B356\r\n60B361\r\n 92.3 94.020.119.9  302018',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBeUndefined();
    expect(result.raw.flight_number).toBe('2121');
    expect(result.raw.departure_icao).toBe('MMSD');
    expect(result.raw.arrival_icao).toBe('CYVR');
    expect(result.raw.day).toBe(30);
    expect(result.raw.month).toBe(11);
    expect(result.raw.message_timestamp).toBe(20 * 3600 + 18 * 60);
    expect(result.raw.software_version).toBe('BSM22-H200-0004');
    expect(result.raw.maintenance).toEqual({
      family: 'boeing_ahm',
      report: 'A53A',
      name: 'ACMS A53A',
      phase: 'ES',
    });
  });

  test('decodes an A86B report', () => {
    const result = decode(
      'A86BBSM25-H200-0003\r\nN37368 3011152626112253\r\n10942CLKORDKTPA60C25160C253\r\n60C-      \r\n1311-00001100 23813317316CLSDCLSD 66 66 46 441',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N37368');
    expect(result.raw.flight_number).toBe('1094');
    expect(result.raw.departure_icao).toBe('KORD');
    expect(result.raw.arrival_icao).toBe('KTPA');
    expect(result.raw.message_timestamp).toBe(15 * 3600 + 26 * 60);
    expect(result.raw.software_version).toBe('BSM25-H200-0003');
    expect(result.raw.maintenance.name).toBe('ACMS A86B Climb');
  });

  test('decodes a United cruise report', () => {
    const result = decode(
      'CRZN69885KEWRKFLL011200013861-1975-470 34001077515768016421SCR24G3\r\n900863180862253 882 882 933 932647653',
    );
    expect(result.decoded).toBe(true);
    expect(result.formatted.description).toBe('Cruise Report');
    expect(result.raw.tail).toBe('N69885');
    expect(result.raw.flight_number).toBe('1642');
    expect(result.raw.departure_icao).toBe('KEWR');
    expect(result.raw.arrival_icao).toBe('KFLL');
    expect(result.raw.day).toBe(1);
    expect(result.raw.month).toBe(12);
    expect(result.raw.message_timestamp).toBe(60);
  });

  test('decodes an American cruise report with IATA airports', () => {
    const result = decode(
      'CRZN928AN 880STL CLT 30111546 275 812 -128-413 3099307851394803198\r\n1SCR1AFA20 962713960756 863 863 929 924644624',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N928AN');
    expect(result.raw.flight_number).toBe('3198');
    expect(result.raw.departure_iata).toBe('STL');
    expect(result.raw.arrival_iata).toBe('CLT');
    expect(result.raw.message_timestamp).toBe(15 * 3600 + 46 * 60);
  });

  test('decodes an SB01 snapshot', () => {
    const result = decode(
      'SB016BA_ 23030-193  3112   30001\r\n030-193  3137   50001\r\nER001620  02  26 12-19237001837000M07\r\n 800 600 200  20    5 70',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.message_timestamp).toBe(16 * 60 + 20);
    expect(result.raw.maintenance).toEqual({
      family: 'acms_snapshot',
      report: 'SB01',
      name: 'ACMS SB01 Cruise',
      phase: 'ER',
    });
  });

  test('decodes a 787 #EI uplink', () => {
    const result = decode('- #EIEM07R0');
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('Maintenance Uplink');
    expect(result.raw.maintenance_command).toEqual({
      sublabel: 'EI',
      command: 'EM',
      number: 7,
    });
    expect(result.remaining.text).toBe('R0');
  });

  test('decodes an A380 report with a trigger', () => {
    const result = decode(
      'A380000282,1,1,TB000000;REP212,81;H0121281602200303.VH-OQG10011226013752020;H02YSSY WSSSQFA81     S0586S0785T900200101;H03PARK BRAKE DEACTIVATED RIGHT BLG                                  ;:',
    );
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-airbus-acms');
    expect(result.raw.tail).toBe('VH-OQG');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 1, 37, 52) / 1000,
    );
    expect(result.raw.departure_icao).toBe('YSSY');
    expect(result.raw.arrival_icao).toBe('WSSS');
    expect(result.raw.flight_number).toBe('QFA81');
    expect(result.raw.software_version).toBe('S0586S0785T900200101');
    expect(result.raw.maintenance).toEqual({
      family: 'airbus_acms',
      report: 'REP212',
      serial: '000282',
      aircraft_type: 'A380',
      part: 1,
      parts: 1,
      name: 'PARK BRAKE DEACTIVATED RIGHT BLG',
    });
  });

  test('decodes an A380 report taken before the route was entered', () => {
    const result = decode(
      'A380000101,1,1,TB000000;REP212,80;H0121280602125844.9V-SKW10011226003134110;H02-------------------S0586S0785ACMSCDAM09;H03PARK BRAKE DEACTIVATED LEFT BLG                                   ;:',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('9V-SKW');
    expect(result.raw.departure_icao).toBeUndefined();
    expect(result.raw.software_version).toBe('S0586S0785ACMSCDAM09');
  });

  test('reads the route of an A380 takeoff path report', () => {
    const result = decode(
      'A380000831,1,1,TB000000;REP511,44;02P010346OMDB GMMNN25262E055355010414####P248    N25264E0553520010P248120007G',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.departure_icao).toBe('OMDB');
    expect(result.raw.arrival_icao).toBe('GMMN');
    expect(result.raw.maintenance.name).toBe('Airbus ACMS Report 511');
    expect(result.remaining.text).toContain('02P010346');
  });

  test('names an A380 parameter message', () => {
    const result = decode(
      'A380000176,1,1,TBS32230;PRM;DS1,1,041514;PR17949.22422.68,4943.0664;:',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.maintenance.name).toBe('Airbus ACMS Parameters');
    expect(result.raw.maintenance.serial).toBe('000176');
  });

  test('keeps a bad date and a zero flight of a B31B header unread', () => {
    const result = decode('B31BN1801U     0000KBURKLASCL310226151801');
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.flight_number).toBeUndefined();
    expect(result.raw.message_timestamp).toBeUndefined();
    expect(result.remaining.text).toBe('0000,310226151801');
  });

  test('reads an A53A report whose lines end in a bare CR', () => {
    const result = decode(
      'A53A\rN77578 3011223636942492\r563 1KBOSKORDESBSM25-H200-0003\r60B558\r',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N77578');
    expect(result.raw.flight_number).toBe('563');
    expect(result.raw.message_timestamp).toBe(22 * 3600 + 36 * 60);
  });

  test('keeps an impossible CRZN day unread', () => {
    const result = decode(
      'CRZN69885KEWRKFLL311100013861-1975-470 34001077515768016421SCR24G3',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.day).toBeUndefined();
    expect(result.raw.month).toBeUndefined();
    expect(result.raw.maintenance.phase).toBeUndefined();
    expect(result.remaining.text?.startsWith('3111')).toBe(true);
  });

  test('reads A380 H02 blocks by column', () => {
    const blank = decode(
      'A380000282,1,1,TB000000;REP212,81;H0121281602200303.VH-OQG10011226013752020;H02YSSY WSSS          S0586S0785T900200101;H03;:',
    );
    expect(blank.raw.departure_icao).toBe('YSSY');
    expect(blank.raw.arrival_icao).toBe('WSSS');
    expect(blank.raw.flight_number).toBeUndefined();
    expect(blank.raw.software_version).toBe('S0586S0785T900200101');
    const full = decode(
      'A380000282,1,1,TB000000;REP212,81;H0121281602200303.VH-OQG10011226013752020;H02YSSY WSSSUAE1234AB1S0586S0785T900200101;H03;:',
    );
    expect(full.raw.flight_number).toBe('UAE1234AB1');
    expect(full.raw.software_version).toBe('S0586S0785T900200101');
  });

  test('keeps an A380 H01 clock that is not a time unread', () => {
    const result = decode(
      'A380000005,1,1,TB000000;REP212,81;H0121281601101077.VH-OQI10301126XXXXXX010;H03PARK BRAKE ACTIVATED LEFT BLG;:',
    );
    expect(result.decoded).toBe(true);
    expect(result.raw.message_timestamp).toBeUndefined();
    expect(result.remaining.text).toContain('H0121281601101077.VH-OQI');
  });

  test('reads an A388 header and keeps a zero A380 flight unread', () => {
    const result = decode(
      'A388000282,1,1,TB000000;REP212,81;H0121281602200303.VH-OQG10011226013752020;H02YSSY WSSS0000000000S0586S0785T900200101;H03;:',
    );
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-airbus-acms');
    expect(result.raw.maintenance.aircraft_type).toBe('A388');
    expect(result.raw.departure_icao).toBe('YSSY');
    expect(result.raw.flight_number).toBeUndefined();
    expect(result.remaining.text).toContain('0000000000');
  });
});
