import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_Bizjet_Downlink } from './Label_Bizjet_Downlink';

// Messages from received traffic, November and December 2026.
describe('Label_Bizjet_Downlink', () => {
  let plugin: Label_Bizjet_Downlink;

  beforeEach(() => {
    plugin = new Label_Bizjet_Downlink(new MessageDecoder());
  });

  const decode = (label: string, text: string) =>
    plugin.decode({ label, text });
  const item = (r: ReturnType<typeof decode>, label: string) =>
    r.formatted.items.find((i) => i.label === label)?.value;

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-bizjet-downlink');
    expect(plugin.qualifiers()).toEqual({
      labels: ['17', '41', '42', '43', '48', '49', '4A', '4E', '88', '8X'],
    });
  });

  test('decodes a keyed free-text message with a preamble', () => {
    const r = decode(
      '41',
      'M63AXA7OKS08xuyLeZqL`YKY=YL``}tZ`LLZ~xu:Zd mmZYKvtZs,uZmKszuZs,uZ7=:dBs,uB=m:Bd mmBYcYLA',
    );
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Downlink Message');
    expect(r.raw.message_type).toBe('MSG02');
    expect(r.raw.table_key).toBe(8);
    expect(r.raw.preamble).toBe('M63AXA7OKS');
    expect(r.raw.position.latitude).toBeCloseTo(4.285, 3);
    expect(r.raw.position.longitude).toBeCloseTo(104.732, 3);
    expect(r.raw.altitude).toBe(40000);
    expect(r.raw.departure_icao).toBe('WMSA');
    expect(r.raw.arrival_icao).toBe('RJTT');
    expect(r.raw.message_timestamp).toBe(17 * 3600 + 59 * 60);
    expect(r.raw.text).toBe('OPS,T7OKS,OPS,DEAR OPS ETA RJTT 1810Z');
    expect(r.remaining.text).toBeUndefined();
  });

  test('decodes key 00 as plain text', () => {
    const r = decode(
      '41',
      '00MSG03,N37104W106527,410,KSLC,KSAT,1913,SIGNATURE,N323QS,2108280551,GOOD MORNING,CE680 ETA 1430L W/2 PAX,RQST PAX RIDE PLANESIDE,RQST FUEL THANKS',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('MSG03');
    expect(r.raw.table_key).toBe(0);
    expect(item(r, 'Table Key')).toBe('plain');
    expect(r.raw.text).toMatch(/^SIGNATURE,N323QS,2108280551,GOOD MORNING,/);
  });

  test('decodes a keyed winds aloft request', () => {
    const r = decode('42', '08~m:LeZqv}`}e~LLcLK`Z}cLZ=yP\\Zzu7PZu?qsmZq|\\mJ');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('WTA02');
    expect(item(r, 'Weather Request')).toBe('Winds aloft for SUNOT, NIFTY');
    expect(r.remaining.text).toBeUndefined();
  });

  test('keeps the unnamed field of a terminal weather request', () => {
    const r = decode('42', '03TfvxJqLDxte(+xx9x-(q(--q+&&!q@!!8qxq+&&!');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.message_type).toBe('TWX03');
    expect(r.raw.departure_icao).toBe('EDDL');
    expect(item(r, 'Weather Request')).toBe('Terminal weather for EDDL');
    expect(r.remaining.text).toBe('0');
  });

  test('reads a version 01 altitude in feet', () => {
    const r = decode('42', 'TWX01,N53117W111498,32587,CYEG,CYOO,0,CYOO');
    expect(r.raw.table_key).toBeUndefined();
    expect(r.raw.altitude).toBe(32587);
    expect(item(r, 'Weather Request')).toBe('Terminal weather for CYOO');
    expect(r.remaining.text).toBe('0');
  });

  test('skips blanked-out fields in plain text', () => {
    const r = decode('42', 'WTA01,-------------,---,HESH,----,EKBI');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.position).toBeUndefined();
    expect(r.raw.departure_icao).toBe('HESH');
    expect(r.raw.arrival_icao).toBeUndefined();
    expect(item(r, 'Weather Request')).toBe('Winds aloft for EKBI');
    expect(r.remaining.text).toBeUndefined();
  });

  test('decodes a keyed oceanic track request', () => {
    const r = decode('43', '05OI4jx)]uBCxjXjxxdou)udj)}}_h)6IX_)]3I)&');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('OTS01');
    expect(r.raw.departure_icao).toBe('LLBG');
    expect(r.raw.arrival_icao).toBe('KTEB');
    expect(item(r, 'Track Request')).toBe('NAT W');
  });

  test('decodes software part numbers', () => {
    const r = decode(
      '48',
      'SPN02,N49111W123101,008,CYVR,KPSP,CMF-1350-091001,DB7030975-04000,XAA-C0150-0004P,CITS-XXXXX',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.altitude).toBe(800);
    expect(r.raw.part_numbers).toEqual([
      'CMF-1350-091001',
      'DB7030975-04000',
      'XAA-C0150-0004P',
      'CITS-XXXXX',
    ]);
  });

  test('reads a left-justified altitude and the report date and time', () => {
    const r = decode(
      '48',
      "0141_lSb_E?S?L6lAqEESb'00b644yb6ccFbAAl'bl(lLb^IbL?llLE~(sEl~bl",
    );
    expect(r.raw.message_type).toBe('SPN03');
    expect(r.raw.altitude).toBe(400);
    expect(r.raw.report_time).toEqual({
      month: 11,
      day: 4,
      time: 8 * 3600 + 6 * 60,
    });
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('ZD,69006528-502,0');
  });

  test('decodes a plain AMI report', () => {
    const r = decode(
      '88',
      '00AMI03,N37448W097134,GRD,KAAO,KSLC,1104,1646,GS,69001248-501   ',
    );
    expect(r.raw.altitude).toBe(0);
    expect(item(r, 'Report Date/Time')).toBe('11-04 16:46');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('GS,69001248-501   ');
  });

  test('decodes a keyed reject notice', () => {
    const r = decode(
      '49',
      '07(]\\.0)E4k<m.T.kMmD4).4m)l}_Y)l-(6)m;%YEs$ Yr)-X{.0).m444.)-]XX${]).miE?si4U%44!4.n\r\ny}YX%y$Y %YX%E?y\r\n$Oy}?(Yn]r%x_%y}]\r\n{r6X+\r\n* ]$X]%5$  \r\nU.4i0U<iM.4.\r\n',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('REJ03');
    expect(item(r, 'Reject Reason')).toBe('41 INVALID');
    expect(r.raw.text).toMatch(
      /^MSG03,042220,MESSAGE,04-NOV-26 22:20Z\r\nTHIS TAIL IS NOT/,
    );
  });

  test('decodes a label 8X reject notice and the uplink it sends back', () => {
    const r = decode(
      '8X',
      "01F69lA^I?q?yjl'l'Al'l\r\n'A0G_Dy\\GI\r\n@42l~lA|J&yJ&J|#CLL5LH51'Gl-L''Y~L|\r\n#9uMVXlZx[3l(_lIgY>Q>\r\n0(x[K9`s_W_kNu9*.(k\r\r\n#R2~E5lARYg'l'Q>46|l'Q>4\\|l'Q>4>|l'Q>QJ|l'Q",
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('REJ01');
    expect(r.raw.table_key).toBe(1);
    expect(r.raw.flight_id).toBe('ZD979A');
    expect(r.raw.day).toBe(4);
    expect(r.raw.message_timestamp).toBe(10 * 3600 + 40 * 60);
    expect(item(r, 'Reject Reason')).toBe('41 INVALID');
    expect(r.raw.text).toMatch(
      /^MSG0201,041040,FREETEXT:SD MESSAGE,\r\nFlight Crew of VNA979\r\nnoreply@fdfmail\.com\r\r\nFLIGHT PLANS S7935/,
    );
  });

  test('decodes a keyed automatic position report', () => {
    const r = decode(
      '17',
      "011*ylA^IlllljALALA('?d*1CdH6cj_S(0l?O~jnlqq0l~OljS~(j0EljSL(js0LljyMH*F1jAl",
    );
    expect(r.formatted.description).toBe('Automatic Position Report');
    expect(r.raw.message_type).toBe('POA01');
    expect(r.raw.table_key).toBe(1);
    expect(r.raw.flight_id).toBe('ZD0000');
    expect(r.raw.day).toBe(16);
    expect(r.raw.message_timestamp).toBe(18 * 3600 + 49 * 60);
    expect(r.raw.departure_icao).toBe('KOPF');
    expect(r.raw.arrival_icao).toBe('KTEB');
    expect(r.raw.position.latitude).toBeCloseTo(38.153, 3);
    expect(r.raw.position.longitude).toBeCloseTo(-77.033, 3);
    expect(r.raw.wind_direction).toBe(328);
    expect(r.raw.wind_speed).toBe(50);
    expect(r.raw.altitude).toBe(36800);
    expect(r.raw.outside_air_temperature).toBe(-60);
    expect(item(r, 'Report Kind')).toBe('AUTORP');
    // The last field is not named.
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('10');
  });

  test('decodes a plain automatic position report', () => {
    const r = decode(
      '17',
      'POA01ZD0493/06061954KMTNKMLB/N38 58.0/W077 17.6/229/ 75/229/- 23/AUTORP/10',
    );
    expect(r.raw.table_key).toBeUndefined();
    expect(r.raw.position.latitude).toBeCloseTo(38.967, 3);
    expect(r.raw.position.longitude).toBeCloseTo(-77.293, 3);
    expect(r.raw.altitude).toBe(22900);
    expect(r.raw.outside_air_temperature).toBe(-23);
  });

  test('keeps an impossible report date in remaining', () => {
    const r = decode(
      '88',
      'AMI03,N37448W097134,GRD,KAAO,KSLC,1131,1646,GS,69001248-501',
    );
    expect(r.raw.report_time).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('1131,1646,GS,69001248-501');
  });

  test('keeps an impossible message time in remaining', () => {
    const r = decode('41', 'MSG02,N38395E023486,430,HESX,EDDM,2460,OPS,HELLO');
    expect(r.raw.message_timestamp).toBeUndefined();
    expect(r.raw.text).toBe('OPS,HELLO');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('2460');
  });

  test('keeps an impossible position in remaining', () => {
    const r = decode('41', 'MSG02,N99999E999999,430,HESX,EDDM,1759,OPS,HELLO');
    expect(r.raw.position).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('N99999E999999');
  });

  test('keeps minutes of 60 or more in remaining', () => {
    const r = decode('41', 'MSG02,N38600E023486,430,HESX,EDDM,1759,OPS,HELLO');
    expect(r.raw.position).toBeUndefined();
    expect(r.remaining.text).toBe('N38600E023486');
  });

  test('reads positions at the poles and the date line', () => {
    const r = decode('41', 'MSG02,N90000E180000,430,HESX,EDDM,1759,OPS,HELLO');
    expect(r.raw.position).toEqual({ latitude: 90, longitude: 180 });
    expect(r.decoder.decodeLevel).toBe('full');
  });

  test('drops trailing line breaks and reads a long run of them quickly', () => {
    const r = decode(
      '41',
      'MSG02,N38395E023486,430,HESX,EDDM,1759,OPS,HELLO\r\n',
    );
    expect(r.raw.text).toBe('OPS,HELLO');
    expect(r.decoder.decodeLevel).toBe('full');

    const start = Date.now();
    decode('41', '\r\n'.repeat(50000) + 'X');
    expect(Date.now() - start).toBeLessThan(200);
  });

  test('does not read an altitude cut short', () => {
    const r = decode('42', 'TWX02,N51422W000075,4');
    expect(r.raw.altitude).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('4');
  });

  test('keeps a field that is not an airport in remaining', () => {
    const r = decode('42', 'TWX02,N51422W000075,400,EHAM,MD-SD,MDSD');
    expect(r.raw.departure_icao).toBe('EHAM');
    expect(r.raw.arrival_icao).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('MD-SD');
  });

  test('keeps an impossible wind in remaining', () => {
    const r = decode(
      '17',
      'POA01ZD0493/06061954KMTNKMLB/N38 58.0/W077 17.6/400/ 75/229/- 23/AUTORP/10',
    );
    expect(r.raw.wind_direction).toBeUndefined();
    expect(r.raw.altitude).toBe(22900);
    expect(r.remaining.text).toBe('400/ 75/10');
  });

  test.each([
    ['41', 'MSG01,200008,MESSAGE,GIVE ME A CALL BACK'],
    ['41', '05 THIS IS NOT A REPORT'],
    ['42', 'TWX02,N5142,400,EHAM,MDSD'],
    ['4A', '0123456789ABCDEF'],
    ['17', '052017 KSLC KBOS7\r\n/FN 0657'],
    ['8X', 'REJ01 NOT A NOTICE'],
  ])('does not decode %s %s', (label, text) => {
    const r = decode(label, text);
    expect(r.decoded).toBe(false);
    expect(r.decoder.decodeLevel).toBe('none');
    expect(r.remaining.text).toBe(text);
  });

  test('MessageDecoder routes these labels here', () => {
    const r = new MessageDecoder().decode({
      label: '43',
      text: 'ATI02,N49334W094129,410,CYYC,CYUL,CYUL',
    });
    expect(r.decoder.name).toBe('label-bizjet-downlink');
    expect(
      r.formatted.items.find((i) => i.label === 'Weather Request')?.value,
    ).toBe('ATIS for CYUL');
  });
});
