import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_MIAM } from './Label_H1_MIAM';

describe('Label_H1_MIAM', () => {
  let plugin: Label_H1_MIAM;
  let decoder: MessageDecoder;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_MIAM(decoder);
  });

  const decode = (text: string) => plugin.decode({ label: 'H1', text });
  const items = (r: ReturnType<typeof decode>) =>
    r.formatted.items.map((i) => [i.code, i.value]);

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-miam');
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: ['TA', 'TB', 'T-', 'T.', '#T1BT', '#T2BT'],
    });
  });

  test('reads a deflated weather observation behind a #T2B sublabel', () => {
    const r = decode(
      '#T2BTBB0C:01X7EVD0YMYO/23:Q*KJLG1Y1TDJX*ER)1DTI6Q55HIF35BAB29NU*OIWZVEC91GJ*3J*ZGIIB0UKSGH9ESCMO8*H5K(V706A',
    );
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.formatted.description).toBe('Weather Report');
    expect(r.raw.miam_application).toBe('0TU');
    expect(r.raw.sublabel).toBe('T2');
    expect(items(r)).toEqual([
      ['SUBLABEL', 'T2'],
      ['MIAMAPP', '0TU'],
      ['MSG_DAY', '24'],
      ['ORG', 'ENGM'],
      ['DST', 'EDDM'],
      [
        'WXOBS',
        '58.788 N, 10.300 E, day 24 17:50:00, 33410 feet, -54 C, wind 259 degrees at 83 knots',
      ],
    ]);
    expect(r.raw.weather_observations).toEqual([
      {
        latitude: 58.78833,
        longitude: 10.3,
        day: 24,
        time: 64200,
        altitude: 33410,
        temperature: -54,
        windDirection: 259,
        windSpeed: 83,
      },
    ]);
    // the format code and the fields after the wind are not read
    expect(r.remaining.text).toBe('04EP/G XXXX 25 00 B03QR');
  });

  test('reads one weather observation per line', () => {
    const r = decode(
      'TBB0DB01X7EVD3BX87/BYXXERTNK1(2YD:Y03UMTGTT:5PDNXVHDUA0RAIJEHW6:NZN1UT5LDS265HPEWQ6B)WAP6B05Q1:UF4*FF6KCK27ZN0MESV62KXXUP7C4(+7NK6P*E9)U)BK0LC0S6ODHZVAQSN7XMV9XNI(ELY):AJQBS54)RAWMEI74MK6G4(RR9KXZKP9::WBMIOTOO))2ZUNL22:PEL*KSB:*BX88DAM1PK5G)EPQFZBWT+I8J2MFW3K4TN',
    );
    expect(r.raw.departure_icao).toBe('EDDM');
    expect(r.raw.arrival_icao).toBe('EGLL');
    const wx = r.raw.weather_observations!;
    expect(wx).toHaveLength(6);
    expect(wx[0]).toMatchObject({ time: 9 * 3600 + 24 * 60, altitude: 37970 });
    expect(wx[5]).toMatchObject({
      time: 9 * 3600 + 29 * 60,
      altitude: 37710,
      temperature: -61.8,
      windDirection: 289,
      windSpeed: 25,
    });
    expect(r.remaining.text?.split('/')).toHaveLength(7);
  });

  test('reads a body sent as text', () => {
    const r = decode(
      'T-B0DJ00A7EVD3IX87/04EP21LSZHEDDFN47277E00829410350418P013256016GXXXX2000APA-P',
    );
    expect(r.decoded).toBe(true);
    expect(r.raw.miam_application).toBe('0TU');
    expect(r.raw.weather_observations).toEqual([
      {
        latitude: 47.46167,
        longitude: 8.49,
        day: 21,
        time: 38100,
        altitude: 4180,
        temperature: 1.3,
        windDirection: 256,
        windSpeed: 16,
      },
    ]);
  });

  test('reads a JSON body', () => {
    const r = decode(
      'TBB0CU00A7QWACK5)L/IUYEYGHS58Y+AMKAGJ58F5A5IKAFGJ8Y+9(SJ1K',
    );
    expect(r.raw.miam_application).toBe('2AC');
    expect(r.raw.miam_data).toEqual({ apt: 'EDDM', type: 'A' });
    expect(items(r)).toEqual([
      ['MIAMAPP', '2AC'],
      ['MIAMDATA', 'EDDM'],
      ['MIAMDATA', 'A'],
    ]);
  });

  test('reads an LZMA-packed FMS wind uplink in full', () => {
    const r = decode(
      'TBB0CU03V7ERDGESW4/E6S035069)+H)+H)+H)Y83OAT)07I+ZHARX+ZVSN47:8)MI65YJ0W2VT):UGLQVC7O)2FD*MRCON*2F(F832SR9ZXRC+NS831C6N)2RVLXB*4153RFHBP)+GEX(000',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Pilot Weather Information');
    expect(items(r)).toEqual([
      ['MIAMAPP', '0PW'],
      ['WIND', 'ABCDE at FL380: 230° at 28kt, -50°C at FL380'],
      ['WIND', 'ABCDE at FL340: 231° at 30kt, -44°C at FL340'],
      ['WIND', 'ABCDE at FL300: 232° at 31kt, -36°C at FL300'],
      ['DES_WIND', 'FL100: 24° at 6kt'],
    ]);
  });

  test('reads a weather request', () => {
    const r = decode('T-B0FL00A7ECDEZU(L/EGSS,EGNX,EGBB,');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(items(r)).toEqual([
      ['MIAMAPP', '0AW'],
      ['WXRQ', 'METAR for EGSS, EGNX, EGBB'],
    ]);
  });

  test('reads an out/off/on/in report', () => {
    const r = decode(
      'TAB0EU01X7R5C2KAR3/H)M7J9TN:1(8YH4:+16ZZ8TYGU86GOLRMXU5IT9HFDSY0Z12SNUDJYW+)G(XS)Q1EY1F(H5NYK6A5A1D7F:OOJI4:SS+W6E(87XM(B2F2KRJ9L:IY1EL)EXV5X7GBPX1RG0CB:0OXPL0R(EFFDNE6:V1USAP4IZE0:OS7O7DJ3F:37JJK(SZ(0)',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Out/Off/On/In Report');
    expect(r.raw.flight_number).toBe('LH906');
    expect(r.raw.in_time).toBe(12 * 3600 + 47 * 60);
  });

  test('reads a frame with no body in full', () => {
    const r = decode('T.B0EC00A7EPAEN)Y8/');
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('full');
    expect(items(r)).toEqual([['MIAMAPP', '0NC']]);
    expect(r.remaining.text).toBeUndefined();
  });

  test('shows an encrypted body by its size and keeps it in remaining', () => {
    const payload =
      '1M01LYMUEOZWESHWH:EVH07ZW+IKKB2H)3*FAF19VYNI5WJW:KLQDP)I3GRPVASYLTT)UOM47(5U69(:L4Z2XWNZU354H7M5JPBM35Z4WQY+7KDL2*GKXFJ4LXB(QP15Z56QVWPUD70HDH2D';
    const r = decode('#T2BTBB0D300Q7L0C)*Q7*/' + payload);
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(items(r)).toEqual([
      ['SUBLABEL', 'T2'],
      ['MIAMAPP', '1TU'],
      ['ENC', '[Encrypted: 64 bytes, 128-bit block cipher]'],
    ]);
    expect(r.remaining.text).toBe(payload);
  });

  test('gives the size of a one-block encrypted body', () => {
    const r = decode(
      'TBB0D(00Q7KRC3SFYF/1M01LYAS*AR2)D4DY02*6M:(2HQ8TE2H(3*FB5A2I7C)VXX*YGUE0OG3LTEUS1CFML0F(0(J',
    );
    expect(r.raw.miam_application).toBe('1FO');
    expect(r.formatted.items[1].value).toBe(
      '[Encrypted: 16 bytes, 128-bit block cipher]',
    );
  });

  test('reads a cut copy as far as it goes', () => {
    const r = decode(
      'TAB0C)01X7EVC*DJK9/GTQTGDTNK2L5YFI:H5V7WFQANU96LJJXCPU*BGY)AVKU2OH*:SU:U1J+96)OXF:QPO(+VS9UOKS0T5P5C0IZALZ19KAQESSLXG547ZCTRUI5H7N2K:W9O6426HBCG5UWI5PZO:NZSBKZN6UN394XUI)H8Z(ZX3852)Q1+1YZEEUMT1(9Q)Q6(U+O:FL',
    );
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.miam_application).toBe('0TU');
    // no text item: the body is not whole
    expect(r.formatted.items.map((i) => i.code)).toEqual(['MIAMAPP']);
    expect(r.remaining.text).toMatch(
      /^04EP21LGAVEDDFN38093E02354905021091M020293042GXXXX25::B8A-P\n.*\/incomplete$/s,
    );
  });

  test('keeps a cut binary body as received', () => {
    const payload =
      '1M01LYQ2MJMX17TEXN1O3L0BDG(OVG2H)3*FA+0OF7Q992AK89AKSKP8BIG(PPJFO34YVZ26T80:VZ(I*KZXEC8I8I3A(ZL6VSPRVYD3OEMWT((JQ0G*:HZD8ACV76OELNV88QAAKW7L7YR(:JA3OXCZ8J7S60XUPEU8I(4:6NUQG)B0CK19U(*ILYO';
    const r = decode('TAB0DT00Q7XKAJ)YTP/' + payload);
    expect(r.raw.miam_application).toBe('3TD');
    expect(r.remaining.text).toBe(payload + '/incomplete');
  });

  test('does not take a whole frame whose CRC fails', () => {
    // one body character changed
    const r = decode(
      'T-B0DJ00A7EVD3IX87/04EP21LSZHEDDFN47277E00829410350418P013256016GXXXX2000APA-Q',
    );
    expect(r.decoded).toBe(false);
  });

  test('does not take a frame whose application id is not printable', () => {
    expect(decode('T.B0EC02EMZ088JBE:/').decoded).toBe(false);
  });

  test('does not take other text', () => {
    expect(decode('TBA AT GATE').decoded).toBe(false);
    expect(decode('TBB0 NOT A FRAME/').decoded).toBe(false);
  });

  test('is reached through the message decoder', () => {
    const r = decoder.decode({ label: 'H1', text: 'T.B0EC00A7EPAEN)Y8/' });
    expect(r.decoder.name).toBe('label-h1-miam');
  });
});
