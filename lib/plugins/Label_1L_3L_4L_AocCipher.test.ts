import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_1L_3L_4L_AocCipher } from './Label_1L_3L_4L_AocCipher';

describe('Label_1L_3L_4L_AocCipher', () => {
  let plugin: Label_1L_3L_4L_AocCipher;

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_1L_3L_4L_AocCipher(decoder);
  });

  const decode = (label: string, text: string) =>
    plugin.decode({ label, text });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-1l-3l-4l-aoc-cipher');
    expect(plugin.qualifiers()).toEqual({ labels: ['1L', '3L', '4L'] });
  });

  describe('downlinks', () => {
    test('decodes a 209 position report', () => {
      // N51102E011119,124748280,,330  5110,79013191
      const r = decode(
        '1L',
        '00009209271G+VVTHJT++GGH1K,G7GIVIV++33UII5JJKE48K353J+',
      );
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.formatted.description).toBe('AOC Position Report');
      expect(r.raw.aoc_type).toBe('209');
      expect(r.raw.sequence_number).toBe(9);
      expect(r.raw.aoc_tables).toBe('LH_MAIN');
      expect(r.raw.position).toEqual({ latitude: 51.17, longitude: 11.198 });
      expect(r.raw.message_timestamp).toBe(12 * 3600 + 47 * 60 + 48);
      expect(r.raw.altitude).toBe(28000);
      expect(r.raw.wind_direction).toBe(330);
      expect(r.raw.wind_speed).toBe(5);
      expect(r.raw.fuel_on_board).toBe(110);
      expect(r.raw.mach).toBe(0.79);
      expect(r.raw.eta_time).toBe(13 * 3600 + 19 * 60);
      expect(r.formatted.items.length).toBe(10);
      // the digit after the ETA is not read yet
      expect(r.remaining.text).toBe('1');
    });

    test('decodes a 209 position report with ground speed and no Mach', () => {
      // N52336E008236,124806130,, 44 13156,---13101,  389
      const r = decode(
        '1L',
        '00009209296MSG++U,33RYAMU2YXLJ(37J88RPP 131:9M44-WUWF*3II+5I',
      );
      expect(r.decoded).toBe(true);
      expect(r.raw.aoc_tables).toBe('GAF_319');
      expect(r.raw.position).toEqual({ latitude: 52.56, longitude: 8.393 });
      expect(r.raw.altitude).toBe(13000);
      expect(r.raw.wind_direction).toBe(44);
      expect(r.raw.wind_speed).toBe(13);
      expect(r.raw.fuel_on_board).toBe(156);
      expect(r.raw.mach).toBeUndefined();
      expect(r.raw.eta_time).toBe(13 * 3600 + 10 * 60);
      expect(r.raw.groundspeed).toBe(389);
      expect(r.remaining.text).toBe('1');
    });

    test('reads the temperature when one is sent', () => {
      const r = decode(
        '1L',
        '00009209200N51102E011119WETFI,124748280RIPAT,,M45,330005110,79013191,  450',
      );
      expect(r.decoded).toBe(true);
      expect(r.raw.waypoint).toBe('WETFI');
      expect(r.raw.next_waypoint).toBe('RIPAT');
      expect(r.raw.outside_air_temperature).toBe(-45);
      expect(r.raw.wind_direction).toBe(330);
      expect(r.raw.wind_speed).toBe(5);
      expect(r.raw.fuel_on_board).toBe(110);
      expect(r.raw.groundspeed).toBe(450);
      expect(r.remaining.text).toBe('1');
    });

    test('decodes a 266 position report from tables without stepping', () => {
      // N49156E015230,124800333,, 56 4174,---13331
      const r = decode(
        '1L',
        '00155266228TQ3PC8LIPC62I5P6QGII22255MC8MQP)Q5KKKP222P',
      );
      expect(r.decoded).toBe(true);
      expect(r.raw.aoc_tables).toBe('OS_OE');
      expect(r.formatted.items.find((i) => i.code === 'TABLES')?.value).toBe(
        'OS_OE, step 2 from table 8 (fixed)',
      );
      expect(r.raw.position).toEqual({ latitude: 49.26, longitude: 15.383 });
      expect(r.raw.altitude).toBe(33300);
      expect(r.raw.eta_time).toBe(13 * 3600 + 33 * 60);
    });

    test('reads decimal positions at every longitude width', () => {
      // N 13.728E100.048,181056181,,269 30,---1
      const wide = decode(
        '1L',
        '00128266206(M3 O5KAG399O9UA43A39QH3A344KH)M 94///3',
      );
      expect(wide.decoded).toBe(true);
      expect(wide.raw.aoc_tables).toBe('OS_OE');
      expect(wide.raw.position).toEqual({
        latitude: 13.728,
        longitude: 100.048,
      });
      // N 52.721E   .228,053737370,,244 72,---1
      const narrow = decode(
        '1L',
        '01400266206(MQKO5K3GMMMOKKA49Q 5 5 5944KUUM5K4///3',
      );
      expect(narrow.raw.position).toEqual({
        latitude: 52.721,
        longitude: 0.228,
      });
    });

    test('decodes a 226 ETA report', () => {
      // LH2066,EDDM,1319
      const r = decode('1L', '00008226797N7(U11T RRBL+Y+3');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.formatted.description).toBe('AOC ETA Report');
      expect(r.raw.flight_number).toBe('LH2066');
      expect(r.raw.arrival_icao).toBe('EDDM');
      expect(r.raw.eta_time).toBe(13 * 3600 + 19 * 60);
      expect(r.remaining.text).toBeUndefined();
    });

    test('decodes a 234 progress report', () => {
      // LH1677,C,EDDM,1417,28,A
      const r = decode('1L', '00074234256QDBS33EJE RRUEV:V3TVITM');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.flight_number).toBe('LH1677');
      expect(r.raw.arrival_icao).toBe('EDDM');
      expect(r.raw.eta_time).toBe(14 * 3600 + 17 * 60);
      expect(r.remaining.text).toBe('C,28,A');
    });

    test('decodes a flight event from the larger character set', () => {
      // LH425,KBOS,014152
      const r = decode('1L', '17946257246NARFCUKGI8U01410V');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.formatted.description).toBe('AOC Flight Event');
      expect(r.raw.aoc_tables).toBe('LH_A350');
      expect(r.raw.flight_number).toBe('LH425');
      expect(r.raw.station).toBe('KBOS');
      expect(r.raw.event_time).toBe(1 * 3600 + 41 * 60 + 52);
    });

    test('decodes a plain flight event with the time alone', () => {
      const r = decode('1L', '000042552000608');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.raw.aoc_tables).toBe('plain');
      expect(r.raw.event_time).toBe(6 * 3600 + 8 * 60);
    });

    test('decodes a header with an empty body', () => {
      const r = decode('1L', '00002259200');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.raw.aoc_type).toBe('259');
      expect(r.raw.sequence_number).toBe(2);
      expect(r.remaining.text).toBeUndefined();
    });

    test('decodes a plain airport list', () => {
      const r = decode('1L', '00041216700EDDH,EDDM,EDDN,LSZH');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.raw.airports).toEqual(['EDDH', 'EDDM', 'EDDN', 'LSZH']);
    });

    test('decodes free text', () => {
      const r = decode(
        '1L',
        '000142017117CFXXMN6NV77LL3I 4:),W271Z5:GN3LZUG+T9TAOL-FU/OX-+M/S6OZMYES WITH ME2TXEN5K2MP 45HE7J0NVH7L1',
      );
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.raw.aoc_tables).toBe('EW_V');
      expect(r.raw.ground_address).toBe('SLOWW');
      expect(r.raw.text).toBe(
        'TXT:,,,,ETA:0645,WCHR0 WCHS0 WCHC0,HDC:/,MIC:/,REF:YES WITH PAX,WAT:NO,CLE:NO,LAV:NO,Y',
      );
    });

    test('decodes a 297 stand report', () => {
      const r = decode(
        '1L',
        '00126297786)NP8Q7R.K,I)KCL26G7ZMFL4AAB,LSZH,PKA2OPQJ4RV-M+)1RLL/M/,/,/O/RRL/LMM/,  OORRLLMM,D,O/ORR/LLM',
      );
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.flight_number).toBe('EW8762');
      expect(r.raw.tail).toBe('D-AEWS');
      expect(r.raw.departure_icao).toBe('EDDB');
      expect(r.raw.arrival_icao).toBe('LSZH');
      expect(r.remaining.text).toMatch(/^30NOV26,1605,1654,FINGER,/);
    });
  });

  describe('uplinks', () => {
    test('decodes a 3L uplink in the larger character set', () => {
      const r = decode(
        '3L',
        '015C3543ZF152MZF Notification,0002,42,[]s"]NG2A:N17022WR%h\r\nRPPPPNG25B:N35.98\r\n\r\nCrossmscmbPc<!iPI0L.\r\n7!@][e]N [z?`pfiNif new ABNRe_R\\[[lsl.\r\n',
      );
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.formatted.description).toBe('AOC Uplink (ZF Notification)');
      expect(r.raw.aoc_tables).toBe('LH_A350');
      expect(r.raw.text).toBe(
        'Latest ZFW: 170229 kg\n      ZFCG: 35.98\n\nCrosscheck with OFP.\nContact Dispatch if new OFP is needed.',
      );
    });

    test('decodes a GAF_350 uplink with an underscore', () => {
      const r = decode(
        '3L',
        '7315EAC3AD312MFree Text HAMCELH,0008,35SSBTK0N*TVJHJ*,T772\r\n(/P:)8O202\r\nSTAT+):WDY\r\n\r\nD8QCT)A STKQCTQND:HK1K8\r\n\r\n5D8VT3*E T,*O3*:THSH0\r\n\r\nR0XT DUE 6FJQTBQUCKQ:T9TWQD3R/RU8HOW\r\n\r\n7,,J8ZIO6IQ0M,lM-C3:G12MF)MM+eVD:F+)L7P\r\n\r',
      );
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.raw.aoc_tables).toBe('GAF_350');
      expect(r.raw.text).toMatch(/^\+\+\+ CAMO STATUS \+\+\+\nA\/C: 10\+02\n/);
      expect(r.raw.text).toMatch(/\nISSUED AT DATE_TIME: 29-07-26_19:56 UTC$/);
    });

    test('decodes a 4L uplink', () => {
      const r = decode(
        '4L',
        '05800003PC581ZCONNEX INFO,0027,081-XAD5Y5\r\nX33W+X-1WS45X\r\nX33W9LBWWS45\r\n',
      );
      expect(r.decoded).toBe(true);
      expect(r.formatted.description).toBe('AOC Uplink (CONNEX INFO)');
      expect(r.raw.aoc_tables).toBe('EN_DOL');
      expect(r.raw.text).toBe('ETA:1939\nARR GATE F09A\nARR POS  F09');
    });

    test('decodes a plain 4L uplink', () => {
      const r = decode(
        '4L',
        '9700000314701ZAIRPORT WX,0027,00NO CONNECTION TO EHAM ATIS SERVICE. TRY DIRECT ATIS OR CONSULT OTHER SOURCES\r\n (VOICE ATIS)\r\n\r\nEHAM\r\nSA 301055 19009KT 4000 BR BKN003 06/05 Q1026\r\n',
      );
      expect(r.decoded).toBe(true);
      expect(r.raw.aoc_tables).toBe('plain');
      expect(r.raw.text).toMatch(/^NO CONNECTION TO EHAM ATIS SERVICE\./);
      expect(r.raw.text).toMatch(/\nSA 301055 19009KT 4000 BR BKN003/);
    });
  });

  describe('forms without the header', () => {
    test('decodes an acknowledgement', () => {
      const r = decode('1L', '001281AD536,?');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.formatted.description).toBe('AOC Acknowledgement');
      expect(r.raw.sequence_number).toBe(128);
      expect(r.remaining.text).toBe('536,?');
    });

    test('decodes an uplink command', () => {
      const r = decode('3L', '97200001PR/Y,20\r\n');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.aoc_command).toBe('PR');
      expect(r.remaining.text).toBe('972,Y,20');
    });

    test('decodes an uplink field record', () => {
      const r = decode('3L', '37000001878/89I,879/0004\r\n');
      expect(r.decoded).toBe(true);
      expect(r.raw.aoc_id).toBe('3700000');
      expect(r.remaining.text).toBe('878/89I,879/0004');
    });

    test('decodes a plain 4L weather uplink', () => {
      const r = decode(
        '4L',
        'EDDM\r\nSA 021220 24008KT 9999 FEW030 08/02 Q1018 NOSIG\r\n',
      );
      expect(r.decoded).toBe(true);
      expect(r.formatted.description).toBe('AOC Weather Uplink');
      expect(r.raw.text).toBe(
        'EDDM\nSA 021220 24008KT 9999 FEW030 08/02 Q1018 NOSIG',
      );
    });
  });

  describe('rejects', () => {
    test('a header with a step but table 0', () => {
      const r = decode('1L', '00009209270N51102E011119,124748280,,');
      expect(r.decoded).toBe(false);
      expect(r.decoder.decodeLevel).toBe('none');
      expect(r.remaining.text).toBe('00009209270N51102E011119,124748280,,');
    });

    test('a 1L without the table header', () => {
      const r = decode('1L', 'S 37.668/E144.776 /UTC 0641');
      expect(r.decoded).toBe(false);
    });

    test('a body no table set reads', () => {
      const r = decode('1L', '00009209271ZZZZZZZZZZZZZZZZZZZZZZZZ');
      expect(r.decoded).toBe(false);
    });

    test('keeps a position with minutes past 59 unread', () => {
      const r = decode(
        '1L',
        '00009209200N51602E011119,124748280,,330  5110,79013191',
      );
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.position).toBeUndefined();
      expect(r.remaining.text).toBe(
        'N51602E011119,124748280,,330  5110,79013191',
      );
    });

    test('keeps a position past 90 degrees unread', () => {
      const r = decode(
        '1L',
        '00009209200N91000E011119,124748280,,330  5110,79013191',
      );
      expect(r.raw.position).toBeUndefined();
      expect(r.decoder.decodeLevel).toBe('partial');
    });

    test('keeps an impossible time unread', () => {
      const r = decode('1L', '00008226200LH2066,EDDM,2460');
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.eta_time).toBeUndefined();
      expect(r.remaining.text).toBe('LH2066,EDDM,2460');

      const p = decode(
        '1L',
        '00009209200N51102E011119,246048280,,330  5110,79013191',
      );
      expect(p.raw.message_timestamp).toBeUndefined();
      expect(p.decoder.decodeLevel).toBe('partial');
    });

    test('keeps a wind direction past 360 unread', () => {
      const r = decode(
        '1L',
        '00009209200N51102E011119,124748280,,361005110,79013191',
      );
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.position).toEqual({ latitude: 51.17, longitude: 11.198 });
      expect(r.raw.wind_direction).toBeUndefined();
      expect(r.raw.fuel_on_board).toBeUndefined();
      expect(r.remaining.text).toBe('361005110,79013191');

      // the same field one digit shorter must not be read as Mach and ETA instead
      const s = decode(
        '1L',
        '00009209200N51102E011119,124748280,,36100511,79013191',
      );
      expect(s.raw.wind_direction).toBeUndefined();
      expect(s.raw.mach).toBeUndefined();
      expect(s.raw.eta_time).toBeUndefined();
      expect(s.remaining.text).toBe('36100511,79013191');
    });
  });

  describe('time forms', () => {
    test('reads an ETA with seconds', () => {
      const r = decode('1L', '00008226200LH2066,EDDM,131952');
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.raw.flight_number).toBe('LH2066');
      expect(r.raw.arrival_icao).toBe('EDDM');
      expect(r.raw.eta_time).toBe(13 * 3600 + 19 * 60 + 52);
    });

    test('reads an ETA sent as the time alone', () => {
      const r = decode('1L', '000082262001319');
      expect(r.decoder.decodeLevel).toBe('full');
      expect(r.raw.flight_number).toBeUndefined();
      expect(r.raw.eta_time).toBe(13 * 3600 + 19 * 60);
    });
  });

  test('is reached through MessageDecoder', () => {
    const decoder = new MessageDecoder();
    const r = decoder.decode({
      label: '1L',
      text: '00008226797N7(U11T RRBL+Y+3',
    });
    expect(r.decoder.name).toBe('label-1l-3l-4l-aoc-cipher');
    expect(r.raw.flight_number).toBe('LH2066');
  });
});
