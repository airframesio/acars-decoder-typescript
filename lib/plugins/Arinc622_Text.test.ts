import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Arinc622_Text } from './Arinc622_Text';

// Production messages (2026-11-30/12-01), shortened where marked.
describe('ARINC 622 character applications', () => {
  let decoder: MessageDecoder;

  beforeEach(() => {
    decoder = new MessageDecoder();
  });

  test('qualifiers', () => {
    const plugin = new Arinc622_Text(decoder);
    expect(plugin.name).toBe('arinc-622-text');
    expect(plugin.qualifiers().labels).toContain('A9');
    expect(plugin.qualifiers().labels).not.toContain('B3');
  });

  test('D-ATIS uplink with JAERO line breaks', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/HKGATYA.TI2/VHHH ARR ATIS G\n\t1407Z\n\tARRIVALS, RWY 07L.\n\tEXP ILS APCH, RWY 07L.\n\tEXP RWY 07C AFTER\n\t1500Z.\n\tWIND 090/06KT.\n\tVIS 10KM.\n\tCLD FEW 4000FT.\n\tT23 DP18.\n\tQNH 1022HPA.\n\tACK INFO G ON FIRST CTC\n\tWITH APP.075E',
    });
    expect(r.decoder.name).toBe('arinc-622-text');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('D-ATIS');
    expect(r.raw.ground_address).toBe('HKGATYA');
    expect(r.raw.arinc622_crc_ok).toBe(true);
    expect(r.raw.atis_airport).toBe('VHHH');
    expect(r.raw.atis_type).toBe('arrival');
    expect(r.raw.atis_letter).toBe('G');
    expect(r.raw.atis_time).toBe('1407');
    expect(r.raw.text).toContain('QNH 1022HPA.');
  });

  test('D-ATIS cut short keeps its header', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/SPLATYA.TI2/EHAM DEP ATIS R\r\n1953Z EHAM DEPARTURE\r\nINFO R.\r\nMAIN DEPARTURE RWY 24.\r\n',
    });
    // Only the first blocks: the header fields are there, the text is not all.
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.arinc622_crc_ok).toBe(false);
    expect(r.raw.atis_type).toBe('departure');
    expect(r.raw.atis_letter).toBe('R');
    expect(r.raw.atis_time).toBe('1953');
  });

  test('D-ATIS not available', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/ATSQKXA.TI2/KLGA ARR ATIS  \r\n1511Z CURRENT KLGA D-ATIS\r\nINFORMATION NOT\r\nAVAILABLEEE81\r\n',
    });
    expect(r.raw.arinc622_crc_ok).toBe(true);
    expect(r.raw.atis_airport).toBe('KLGA');
    expect(r.raw.atis_letter).toBeUndefined();
    expect(r.raw.atis_available).toBe(false);
  });

  test('D-ATIS enroute service', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/ATISAXS.TI2/YSSY ATIS\r\nCONTRACT TERMINATED\r\n\r\nEND OF FSM\r\nF92B',
    });
    expect(r.raw.arinc622_crc_ok).toBe(true);
    expect(r.raw.atis_available).toBe(false);
  });

  // Production A9 uplinks, 2026-10/11, whole (the CRC matches).
  const item = (r: ReturnType<MessageDecoder['decode']>, code: string) =>
    r.formatted.items.find((i) => i.code === code)?.value;

  test('D-ATIS runways, approaches, wind and altimeter (KJFK)', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/ATSBAXA.TI2/KJFK ARR ATIS K\r\n0151Z JFK ATIS INFO K 0151Z. 01003KT 10SM FEW250 12/07 A3032 (THREE ZERO THREE TWO). APPROACH IN USE ILS RY 22L, ILS RY 22R. DEPG RY 22R, ACFT FILED OVER RBV OR DIXIE EXPECT RY 31L KE FOR DEP. NUM CRANES OPERATING AT JFK. BIRD ACTIVITY VICINITY ARPT. READBACK ALL RWY ASSIGNMENTS AND HOLD SHORT INSTRUCTIONS. ...ADVS YOU HAVE INFO K.04F4',
    });
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw).toMatchObject({
      atis_airport: 'KJFK',
      atis_type: 'arrival',
      atis_letter: 'K',
      atis_time: '0151',
      atis_landing_runways: ['22L', '22R'],
      atis_departure_runways: ['22R', '31L'],
      atis_approaches: [
        { type: 'ILS', runway: '22L' },
        { type: 'ILS', runway: '22R' },
      ],
      wind_direction: 10,
      wind_speed: 3,
      qnh: { value: 30.32, unit: 'inHg' },
    });
    expect(item(r, 'ATIS_LDG_RWY')).toBe('22L, 22R');
    expect(item(r, 'ATIS_DEP_RWY')).toBe('22R, 31L');
    expect(item(r, 'ATIS_APCH')).toBe('ILS RWY 22L, ILS RWY 22R');
    expect(item(r, 'WIND')).toBe('10 degrees at 3 knots');
    expect(item(r, 'QNH')).toBe('30.32 inHg');
    // Two landing runways name no single one, and the departure runways of
    // an arrival ATIS are not the flight's.
    expect(r.raw.arrival_runway).toBeUndefined();
    expect(r.raw.departure_runway).toBeUndefined();
    // The whole text is still there.
    expect(r.raw.text).toContain('READBACK ALL RWY ASSIGNMENTS');
  });

  test('D-ATIS runways named in NOTAMs are not in use (KPHL)', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/HDQGLXH.TI2/KPHL ARR ATIS M\r\nPHL ARR INFO M 1354Z. 36008G24KT 10SM FEW250 13/00 A3007 (THREE ZERO ZERO SEVEN). SIMUL APCHS TO INTERSECTING RWYS. ARRIVALS EXPECT ILS Z RWY 9R APCH, OR VISUAL APPROACH RWY 35. NOTAMS... ILS RWY 27R OTS, RY 9R, 27L CL LGTS OTS, RY 27R PAPI OTS, TWY S5, S6 CL LGTS OTS. RWY 8 RWY 26 CLSD. TWY S CLSD BTN, TWY, Y AND TWY S6 . .. TWY Y CLSD, BTN RWY, 27L AND TWY S . TWY A1 CLSD, TWY A2 CLSD, TWY A3 CLSD TWY S7 CLSD, TWY S 9 CLOSED, TWY S10 CLOSED . TWY D CLSD BTN RWY 27R AND RWY 35. TWY S CLSD BTN RWY 27R AND RWY 35. TWY RUNWAY 9R HOLDING PAD CLSD. TOWER FREQ 118.5 FOR ALL RUNWAYS. LIGHTED CRANE 180 FT AGL 1500 FT SOUTH OF RWY, 27L, LIGHTED CRANE 100 FT AGL 100  FT SOUTH OF RWY, 27L. ...ADVS YOU HAVE INFO M. DA42\r\n',
    });
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.atis_landing_runways).toEqual(['9R', '35']);
    expect(r.raw.atis_departure_runways).toBeUndefined();
    expect(item(r, 'ATIS_APCH')).toBe('ILS Z RWY 9R, VISUAL RWY 35');
    expect(item(r, 'WIND')).toBe('360 degrees at 8 knots');
    expect(r.raw.wind_gust).toBe(24);
    expect(item(r, 'GUST')).toBe('24 knots');
  });

  test('D-ATIS landing runway and METAR (EGLL)', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/LONATXA.TI2/EGLL ARR ATIS A 1050Z\r\nLANDING RWY 09L\r\nTRANSITION-LEVEL: FL 70\r\nIF STAND GUIDANCE IS OFF OR FAILS, REMAIN ON THE TAXIWAY CENTRELINE AND ADVISE ATC\r\nAUTO 04011KT 9999 NCD 13/06 Q1030\r\nACKNOWLEDGE RECEIPT OF INFORMATION ACBB3',
    });
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw).toMatchObject({
      atis_time: '1050',
      atis_landing_runways: ['09L'],
      arrival_runway: '09L',
      wind_direction: 40,
      wind_speed: 11,
      qnh: { value: 1030, unit: 'hPa' },
    });
    expect(r.raw.atis_approaches).toBeUndefined();
    expect(item(r, 'QNH')).toBe('1030 hPa');
    expect(item(r, 'ARWY')).toBe('09L');
  });

  test('D-ATIS departure runway of an arrival ATIS is not the flight’s (KJFK)', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/ATSNWXA.TI2/KJFK ARR ATIS R\r\n0551Z JFK ATIS INFO R 0551Z. 14007KT 10SM FEW038 BKN150 BKN230 22/18 A3004 (THREE ZERO ZERO FOUR) RMK AO2 SLP171 T02170178 10222 20211 56014. APPROACH IN USE ILS RY 22L, ILS RY 22R. DEPG RY 22R. CRI DME UNMONITORED. NUM CRANES OPERATING AT JFK. BIRD ACTIVITY VICINITY ARPT. READBACK ALL RWY ASSIGNMENTS AND HOLD SHORT INSTRUCTIONS. ...ADVS YOU HAVE INFO R.A603\r\n',
    });
    expect(r.raw.arinc622_crc_ok).toBe(true);
    expect(r.raw.atis_landing_runways).toEqual(['22L', '22R']);
    expect(r.raw.atis_departure_runways).toEqual(['22R']);
    expect(r.raw.departure_runway).toBeUndefined();
  });

  test('D-ATIS cut short names no single landing runway (KJFK)', () => {
    // A copy of the issue above, cut after 22L: the second runway is lost.
    const r = decoder.decode({
      label: 'A9',
      text: '/DATSCXS.TI2/KJFK ARR ATIS R\r\n0551Z -  KJFK ATIS INFO\r\nR 0551Z. 14007KT 10SM\r\nFEW038 BKN150 BKN230\r\n22/18 A3004 (THREE ZERO\r\nZERO FOUR) RMK AO2\r\nSLP171 T02170178 10222\r\n20211 56014. APPROACH IN\r\nUSE ILS RY 22L, ILS RY\r\n2',
    });
    expect(r.raw.arinc622_crc_ok).toBe(false);
    expect(r.raw.atis_landing_runways).toEqual(['22L']);
    expect(r.raw.arrival_runway).toBeUndefined();
  });

  test('D-ATIS variable gusting wind (EGLL)', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/LONATXA.TI2/EGLL ARR ATIS A 1459Z\r\nLANDING RWY 09L\r\nRWY09L SURFACE CONDITION CODES: 6/5/5\r\nDRY/WET/WET DEPTH: NR/NR/NR COVERAGE:\r\nNR/50%/100% CHEMICALLY TREATED\r\nTRANSITION-LEVEL: FL 70\r\nAUTO VRB07G18KT 9999 BKN033 09/03\r\nQ1014\r\nIF STAND GUIDANCE IS OFF OR FAILS,\r\nREMAIN ON THE TAXIWAY CENTRELINE AND\r\nADVISE ATC\r\nSTOPBARS IN H24 USE, DO NOT CROSS AN\r\nILLUMINATED STOPBAR\r\nACKNOWLEDGE RECEIPT OF INFORMATION AFC0B',
    });
    expect(r.raw.arinc622_crc_ok).toBe(true);
    expect(r.raw).toMatchObject({
      wind_variable: true,
      wind_speed: 7,
      wind_gust: 18,
    });
    expect(r.raw.wind_direction).toBeUndefined();
    expect(item(r, 'WIND')).toBe('variable at 7 knots');
    expect(item(r, 'GUST')).toBe('18 knots');
  });

  test('D-ATIS main and secondary runways (EHAM departure ATIS)', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/SPLATYA.TI2/EHAM DEP ATIS V\r\n1523Z EHAM DEPARTURE INFO V.\r\nDEMAND.\r\nMAIN DEPARTURE RWY 24.\r\nSECONDARY DEPARTURE RWY 18 L.\r\nMAIN LANDING RWY 18 R.\r\nWIND 160 DEG, 6 KT.\r\nWIND SECONDARY RUNWAY 160 DEG, 5 KT.\r\nCAVOK.\r\nT 6.\r\nDP 3.\r\nQNH 1017 HPA.\r\nOPERATIONAL REPORT. INFORM SCHIPHOL DEL BY VOICE IF UNABLE TO COMPLY WITH NADP 2.\r\nEND OF INFO V334C',
    });
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw).toMatchObject({
      atis_type: 'departure',
      atis_landing_runways: ['18R'],
      atis_departure_runways: ['24', '18L'],
      wind_direction: 160,
      wind_speed: 6,
      qnh: { value: 1017, unit: 'hPa' },
    });
    expect(r.raw.departure_runway).toBeUndefined();
    expect(r.raw.arrival_runway).toBeUndefined();
  });

  test('D-ATIS one departure runway (EHAM departure ATIS)', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/SPLATYA.TI2/EHAM DEP ATIS R\r\n1900Z EHAM DEPARTURE INFO R.\r\nDEMAND.\r\nMAIN DEPARTURE RWY 24.\r\nMAIN LANDING RWY 18 R.\r\nWIND 210 DEG, 6 KT.\r\nCAVOK.\r\nT 3.\r\nDP 0.\r\nQNH 1026 HPA.\r\nOPERATIONAL REPORT. INFORM SCHIPHOL DEL BY VOICE IF UNABLE TO COMPLY WITH NADP 2.\r\nEND OF INFO R6A16',
    });
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw).toMatchObject({
      atis_landing_runways: ['18R'],
      atis_departure_runways: ['24'],
      departure_runway: '24',
    });
    expect(item(r, 'DEPRWY')).toBe('24');
    // The landing runway of a departure ATIS is not the flight's.
    expect(r.raw.arrival_runway).toBeUndefined();
  });

  test('D-ATIS cut short names no single departure runway (KJFK)', () => {
    // The complete copy goes on `RY 31L KE FOR DEP`: 4L and 31L.
    const r = decoder.decode({
      label: 'A9',
      text: '/DATSCXS.TI2/KJFK DEP ATIS Z\r\n2351Z -  KJFK ATIS INFO\r\nZ 2351Z. 36009KT 10SM\r\nBKN250 07/M03 A3028\r\n(THREE ZERO TWO EIGHT).\r\nAPPROACH IN USE ILS RY\r\n4R, ILS RY 4L. DEPG RY\r\n4L, ACFT FILED OVER RBV\r\nOR DIXIE EXPECT RY 31L\r\n',
    });
    expect(r.raw.arinc622_crc_ok).toBe(false);
    expect(r.raw.atis_departure_runways).toEqual(['4L']);
    expect(r.raw.departure_runway).toBeUndefined();
  });

  test('METARs sent on TI2 instead of an ATIS give no QNH', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/LONATXA.TI2/METAR EGBB 011350Z\r\n20011KT 180V240 9999\r\nOVC010 15/13 Q1012=\nMETAR EGHH 011350Z\r\n22013G23KT 190V250\r\n4000 -DZ BR OVC006\r\n14/13 Q1017=',
    });
    expect(r.raw.atis_airport).toBeUndefined();
    expect(r.raw.qnh).toBeUndefined();
    expect(r.raw.wind_speed).toBeUndefined();
  });

  test('D-ATIS request', () => {
    const r = decoder.decode({
      label: 'B9',
      text: '/ATSUAXA.TI2/024SFO A658C',
    });
    expect(r.formatted.description).toBe('D-ATIS Request');
    expect(r.raw.atis_airport).toBe('SFO');
    expect(r.raw.atis_type).toBe('arrival');
    expect(r.raw.atis_code).toBe('024');
    expect(r.raw.arinc622_crc_ok).toBe(true);
  });

  test('AFN logon (FN_CON)', () => {
    const r = decoder.decode({
      label: 'B0',
      text: '/ANCXFXA.AFN/FMHKAL091,.HL8208,71C208,062544/FPON56147W168119,0/FCOADS,01/FCOATC,01B20F',
    });
    // The value after the position (`,0`) is not documented yet.
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('0');
    expect(r.formatted.description).toBe('AFN Logon');
    expect(r.raw.afn_message_type).toBe('contact');
    expect(r.raw.callsign).toBe('KAL091');
    expect(r.raw.tail).toBe('HL8208');
    expect(r.raw.icao_address).toBe('71C208');
    expect(r.raw.position).toEqual({
      latitude: 56.245,
      longitude: -168.19833333333332,
    });
    expect(r.raw.afn_applications).toEqual([
      { name: 'ADS', value: '01' },
      { name: 'ATC', value: '01' },
    ]);
    expect(r.formatted.items.find((i) => i.code === 'AFN_APPS')?.value).toBe(
      'ADS-C v01, CPDLC v01',
    );
  });

  test('AFN acknowledgement names the centre', () => {
    const r = decoder.decode({
      label: 'A0',
      text: '/CWBCFYA.AFN/FMHTHY15,.TC-LHH,4BB108,190023/FAK0,SBCW/FARADS,2/FARATC,0,CWBCFYA2CFF',
    });
    expect(r.raw.arinc622_crc_ok).toBe(true);
    expect(r.raw.afn_message_type).toBe('acknowledgement');
    expect(r.raw.atc_facility).toBe('SBCW');
    expect(r.raw.afn_ack_code).toBe('0');
    expect(r.formatted.items.find((i) => i.code === 'AFN_APPS')?.value).toBe(
      'ADS-C code 2, CPDLC accepted (CWBCFYA)',
    );
  });

  test('AFN contact advisory, response and complete', () => {
    const cad = decoder.decode({
      label: 'A0',
      text: '/FUKJJYA.AFN/FMHJAL407,.JA882J,86EB36,033056/FCAANCATYA,0F11D',
    });
    expect(cad.raw.afn_message_type).toBe('contact_advisory');
    expect(cad.raw.afn_next_address).toBe('ANCATYA');

    const resp = decoder.decode({
      label: 'B0',
      text: '/SOUCAYA.AFN/FMHAAL763,.N796AN,AACE5C,110218/FRP03F4B',
    });
    expect(resp.raw.afn_message_type).toBe('response');
    expect(resp.raw.afn_code).toBe('0');

    const comp = decoder.decode({
      label: 'H1',
      text: 'USADCXA.AFN/FMHJBU203,.N3203J,,145915/FCPNYCODYA,0F8F0',
    });
    expect(comp.decoder.name).toBe('arinc-622-text');
    expect(comp.raw.afn_message_type).toBe('complete');
    expect(comp.raw.afn_next_address).toBe('NYCODYA');
    expect(comp.raw.icao_address).toBeUndefined();
  });

  test('departure clearance', () => {
    const r = decoder.decode({
      label: 'A3',
      text: '/SPLCDYA.DC1/CLD 0810 261201 EHAM PDC 556\r\nKLM71N CLRD TO LFMN OFF 18L VIA LOPI5E\r\nSQUAWK 1000 NEXT FREQ 121.655 ATIS Y\r\nCTOT 0849-CLRD FL060\r\nMON. 121.655 REPORT RDY IN TSAT WINDOWC6CB',
    });
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Departure Clearance');
    expect(r.raw).toMatchObject({
      arinc622_crc_ok: true,
      clearance_type: 'CLD',
      clearance_time: '2026-12-01T08:10:00Z',
      atc_facility: 'EHAM',
      clearance_number: '556',
      callsign: 'KLM71N',
      departure_icao: 'EHAM',
      arrival_icao: 'LFMN',
      departure_runway: '18L',
      clearance_via: 'LOPI5E',
      clearance_altitude: 'FL060',
      squawk: '1000',
      next_frequency: '121.655',
      atis_letter: 'Y',
      ctot: '0849',
    });
  });

  test('departure clearance acknowledgement wrapped over lines', () => {
    const r = decoder.decode({
      label: 'B4',
      text: '/GVACLXA.DC1/CDA 1616 261130 LSZH PDC\r\n223\r\nSWR1DE CLRD TO LFPG OFF\r\n28 VIA VEBIT1Y ALT 5000\r\nFT\r\nSQUAWK 1000 ATIS Z\r\nAIRBORNE FREQ 125.955\r\nTSAT 1640\r\nWITHIN TOBT +-5MIN\r\nREPORT READY ON FREQ\r\n121.93049F4',
    });
    expect(r.raw).toMatchObject({
      arinc622_crc_ok: true,
      clearance_type: 'CDA',
      clearance_number: '223',
      departure_runway: '28',
      clearance_altitude: '5000 FT',
      next_frequency: '125.955',
      tsat: '1640',
    });
  });

  test('oceanic clearance', () => {
    const r = decoder.decode({
      label: 'A1',
      text: '/PIKCLYA.OC1/CLX 1020 261201 EGGX\r\nCLRNCE 775\r\nUAL947 CLRD TO KIAD VIA\r\nGOMUP\r\nRANDOM ROUTE\r\n59N020W 60N030W\r\n5930N040W 57N050W HOIST\r\nFM GOMUP/1134 MNTN F360\r\nM080\r\nEND OF MESSAGE4454\r\n',
    });
    expect(r.formatted.description).toBe('Oceanic Clearance');
    expect(r.raw).toMatchObject({
      arinc622_crc_ok: true,
      clearance_type: 'CLX',
      atc_facility: 'EGGX',
      clearance_number: '775',
      callsign: 'UAL947',
      arrival_icao: 'KIAD',
      clearance_via: 'GOMUP',
      clearance_entry_time: '1134',
      clearance_altitude: 'F360',
      mach: 0.8,
      clearance_route: '59N020W 60N030W 5930N040W 57N050W HOIST',
    });
    expect(r.raw.departure_icao).toBeUndefined();
  });

  test('oceanic clearance acknowledgement on a NAT track, without IMI', () => {
    const r = decoder.decode({
      label: 'B2',
      text: '/PIKCLYA.CLA 1359 261201 EGGX CLRNCE 045\rBAW6MC CLRD TO KBNA VIA RESNO\rNAT C\rRESNO 56N020W 57N030W 5630N040W 55N050W LOMSI\rFM RESNO/1506 MNTN F360 M084\rEND OF MESSAGE',
    });
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw).toMatchObject({
      ground_address: 'PIKCLYA',
      clearance_type: 'CLA',
      nat_track: 'C',
      clearance_altitude: 'F360',
      mach: 0.84,
      clearance_route: 'RESNO 56N020W 57N030W 5630N040W 55N050W LOMSI',
    });
  });

  test('oceanic clearance request', () => {
    const r = decoder.decode({
      label: 'B1',
      text: '/PIKCLXS.OC1/RCL 040\r\nDAL31-PIKIL/1427 M081F340\r\n-RMK/MAX FL350 RNP 4 CAPABLE159D',
    });
    expect(r.raw).toMatchObject({
      arinc622_crc_ok: true,
      clearance_type: 'RCL',
      callsign: 'DAL31',
      clearance_via: 'PIKIL',
      clearance_entry_time: '1427',
      clearance_altitude: 'F340',
      mach: 0.81,
      remarks: 'MAX FL350 RNP 4 CAPABLE',
    });
  });

  test('flight system message', () => {
    const r = decoder.decode({
      label: 'A4',
      text: '/RIOCGYA.FS1/FSM 0855 261201 SBGR\n\tQTR8157 RCD REJECTED\n\tFLIGHT PLAN NOT HELD\n\tREVERT TO VOICE PROCEDURES\n\t1772',
    });
    expect(r.formatted.description).toBe('Flight System Message');
    expect(r.raw).toMatchObject({
      arinc622_crc_ok: true,
      clearance_type: 'FSM',
      atc_facility: 'SBGR',
      callsign: 'QTR8157',
      fsm_subject: 'RCD',
      fsm_status: 'REJECTED',
      remarks: 'FLIGHT PLAN NOT HELD REVERT TO VOICE PROCEDURES',
    });
  });

  test('B3 requests stay with the PDC plugin', () => {
    const r = decoder.decode({
      label: 'B3',
      text: '/CYWG.DC1/RCD 024\r\nJZA110-CYWG-GATE 12-CYOW\r\nATIS O\r\n-TYP/CRJ9912E',
    });
    expect(r.decoder.name).toBe('label-b3-pdc');
  });

  test('not a character application', () => {
    const r = decoder.decode({
      label: 'A0',
      text: '/HDQDLUA.POSN33376W084260',
    });
    expect(r.decoder.name).not.toBe('arinc-622-text');
  });
  test('AFN position outside ARINC 623 ranges is not a position', () => {
    const r = decoder.decode({
      label: 'B0',
      text: '/ANCXFXA.AFN/FMHKAL091,.HL8208,71C208,062544/FPON56600W168119,0/FCOADS,01',
    });
    expect(r.raw.position).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('D-ATIS request with an unknown type letter is partial', () => {
    const r = decoder.decode({ label: 'B9', text: '/DENATYA.TI2/024KDENX' });
    expect(r.raw.atis_type).toBeUndefined();
    expect(r.raw.atis_code).toBe('024');
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('D-ATIS header without a type or letter', () => {
    const r = decoder.decode({
      label: 'A9',
      text: '/SYDATYA.TI2/YSSY ATIS\r\nCONTRACT TERMINATED',
    });
    expect(r.raw.atis_type).toBeUndefined();
    expect(r.raw.atis_available).toBe(false);
  });

  test('a wrong CRC is reported as bad and makes the decode partial', () => {
    const r = decoder.decode({
      label: 'B0',
      text: '/NANCDYA.AFN/FMHUAL60,.N36962,A43100,165328/FAK0,NFFF/FARADS,0/FARATC,1EA05',
    });
    expect(r.raw.arinc622_crc_ok).toBe(false);
    expect(r.formatted.items.find((i) => i.code === 'CRC')?.value).toBe('Bad');
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('H1 downlink sublabel', () => {
    const r = decoder.decode({
      label: 'H1',
      text: '#M1BNANCDYA.AFN/FMHUAL60,.N36962,A43100,165328/FAK0,NFFF/FARADS,0/FARATC,0EA05',
    });
    expect(r.decoder.name).toBe('arinc-622-text');
    expect(r.raw.sublabel).toBe('M1');
    expect(r.raw.ground_address).toBe('NANCDYA');
  });

  // ARINC 623 example (spelled-out NAT track, ATC/ instructions, reclearance).
  test('oceanic clearance with a NAT track word and ATC instructions', () => {
    const r = decoder.decode({
      label: 'A1',
      text: '/PIKCLYA.CLA 1254 930331 EGGX CLRNCE 103\r\nUAL915 CLRD TO KIAD VIA 53N015W\r\nNAT FOXTROT\r\n53/15 53/20 52/30 51/40 50/50 YQX\r\nFM 53N015W/1335 MNTN F370 M080\r\nATC/LEVEL CHANGE NOT BEFORE 1426 AT 53N015W\r\nRECLEARANCE 1\r\nEND OF MESSAGE',
    });
    expect(r.raw.nat_track).toBe('FOXTROT');
    expect(r.raw.clearance_route).toBe('53/15 53/20 52/30 51/40 50/50 YQX');
    expect(r.raw.remarks).toBe('LEVEL CHANGE NOT BEFORE 1426 AT 53N015W');
    expect(r.raw.clearance_reclearance).toBe('1');
    expect(r.raw.mach).toBe(0.8);
    expect(r.decoder.decodeLevel).toBe('full');
  });

  test('oceanic Mach is in hundredths (M100 is 1.00)', () => {
    const r = decoder.decode({
      label: 'A1',
      text: '/PIKCLYA.CLA 1254 261201 EGGX CLRNCE 103\r\nUAL915 CLRD TO KIAD VIA RESNO\r\nNAT C\r\nRESNO 56N020W LOMSI\r\nFM RESNO/1335 MNTN F370 M100\r\nEND OF MESSAGE',
    });
    expect(r.raw.mach).toBe(1);
  });

  test('oceanic clearance without END OF MESSAGE is partial', () => {
    const r = decoder.decode({
      label: 'A1',
      text: '/PIKCLYA.CLA 1254 261201 EGGX CLRNCE 103\r\nUAL915 CLRD TO KIAD VIA RESNO\r\nNAT C\r\nRESNO 56N020W LOMSI',
    });
    expect(r.raw.clearance_end_of_message).toBe(false);
    expect(r.decoder.decodeLevel).toBe('partial');
  });
});
