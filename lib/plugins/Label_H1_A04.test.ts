import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_A04 } from './Label_H1_A04';

describe('Label H1 A04', () => {
  let plugin: Label_H1_A04;
  const message = { label: 'H1', text: '' };
  const item = (result: ReturnType<Label_H1_A04['decode']>, label: string) =>
    result.formatted.items.find((i) => i.label === label)?.value;

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_H1_A04(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-a04');
    // no preamble: the modern REP004 envelope has no fixed prefix
    expect(plugin.qualifiers()).toEqual({ labels: ['H1'] });
  });

  test('decodes a full CFM L2 report (kg units)', () => {
    // EC-JDR, A321, LEMD-LPPT
    message.text =
      'A04/A32104,1,1/CCEC-JDR,OCT22,214509,LEMD,LPPT,0539/C105,23015,4000,06,0000,0,0000,01,X/CE0175,02945,159,254,7429,282,C63015/EC577181,46804,08706,30213,23/EE697101,47233,10659,28102,23/N105,00,00,01,00,04,00,00,7930/N205,00,00,01,00,04,00,00,7770/S10910,0910,0982,7930,3996,3432,0979/S20911,0911,0983,7770,4048,3432,0979/T15385,1205,406,131,----,012,000/T25370,1176,193,131,----,006,004/V103,06,332,028,02,01,00000/V204,03,180,296,03,00,00000/V3053,072,1,1,00060,00010,2221/V4053,071,1,1,00060,00010,2221/X114015,0130,099,038,1335/X213906,0135,100,037,1333/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.formatted.description).toBe('Engine Take-Off Report');
    expect(decodeResult.raw.aircraft_type).toBe('A321');
    expect(decodeResult.raw.tail).toBe('EC-JDR');
    expect(decodeResult.raw.report_date).toBe('OCT22');
    expect(item(decodeResult, 'Report Time')).toBe('21:45:09');
    expect(decodeResult.raw.departure_icao).toBe('LEMD');
    expect(decodeResult.raw.arrival_icao).toBe('LPPT');
    expect(decodeResult.raw.flight_number).toBe('0539');
    // CE air data
    expect(item(decodeResult, 'Total Air Temperature')).toBe('17.5 C');
    expect(item(decodeResult, 'Pressure Altitude')).toBe('2945 feet');
    expect(item(decodeResult, 'Calibrated Airspeed')).toBe('159 knots');
    expect(item(decodeResult, 'Mach')).toBe('0.254');
    // gross weight and fuel flow use the C1 unit configuration
    expect(item(decodeResult, 'Gross Weight')).toBe('74290 kg');
    expect(decodeResult.raw.cg).toBe('282');
    expect(decodeResult.raw.dmu_software).toBe('C63015');
    // EC/EE fields; a trailing unidentified value stays in remaining
    expect(decodeResult.raw.engine_serial).toEqual(['577181', '697101']);
    expect(decodeResult.raw.engine_hours).toEqual(['46804', '47233']);
    expect(decodeResult.raw.engine_running_time).toEqual(['08706', '10659']);
    expect(decodeResult.raw.engine_cycles).toEqual(['30213', '28102']);
    // N1/N2 block: flags, then EGT at [8]
    expect(decodeResult.raw.summary_egt).toEqual([793, 777]);
    expect(decodeResult.raw.delta_flag_3).toEqual(['01', '01']);
    // S1/S2: N1, N1 command, N2, EGT, fuel flow, P3
    expect(decodeResult.raw.n1).toEqual([91, 91.1]);
    expect(decodeResult.raw.n1_command).toEqual([91, 91.1]);
    expect(decodeResult.raw.n2).toEqual([98.2, 98.3]);
    expect(decodeResult.raw.egt).toEqual([793, 777]);
    expect(item(decodeResult, 'Fuel Flow')).toBe('3996 kg/h / 4048 kg/h');
    expect(item(decodeResult, 'P3 Burner Pressure')).toBe(
      '343.2 psia / 343.2 psia',
    );
    // T1/T2: T3, T25, TAT, static pressure, VSV, VBV
    expect(item(decodeResult, 'T3 Compressor Discharge Temperature')).toBe(
      '538.5 C / 537.0 C',
    );
    expect(item(decodeResult, 'T25 Compressor Inlet Temperature')).toBe(
      '120.5 C / 117.6 C',
    );
    expect(item(decodeResult, 'Total Air Temperature (T block)')).toBe(
      '40.6 C / 19.3 C',
    );
    expect(item(decodeResult, 'Static Pressure')).toBe('13.1 psi / 13.1 psi');
    expect(item(decodeResult, 'VSV Position (Variable Stator Vanes)')).toBe(
      '12 deg / 6 deg',
    );
    expect(item(decodeResult, 'VBV Position (Variable Bleed Valve)')).toBe(
      '0 % / 4 %',
    );
    // V1/V2 share the A02 vibration layout
    expect(item(decodeResult, 'Fan Phase Angle (PHA)')).toBe(
      '332 degrees / 180 degrees',
    );
    // X1/X2 stays whole in remaining (no position decoded)
    // undecoded parts stay in remaining: V3/V4, S[6], EC[4], X1/X2, T[4]
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.remaining.text).toContain(
      'V3053,072,1,1,00060,00010,2221',
    );
    expect(decodeResult.remaining.text).toContain(
      'V4053,071,1,1,00060,00010,2221',
    );
    expect(decodeResult.remaining.text).toContain('0979');
    expect(decodeResult.remaining.text).toContain('23');
    expect(decodeResult.remaining.text).toContain('14015');
    expect(decodeResult.remaining.text).toContain('X114015,0130,099,038,1335');
    expect(decodeResult.remaining.text).toContain('----');
  });

  test('decodes a full IAE L1 report (lb units) with engine blocks shown as sent', () => {
    // N922US, A321, KTPA-KCLT, IAE engine layout
    message.text =
      'A04/A32104,1,1/CCN922US,OCT22,213558,KTPA,KCLT,1982/C105,68940,4000,11,0010,0,0100,11,X/CE0285,00355,172,262,1655,280,I62024/EC018215,02633,01043,23/EE010845,02634,01043,23/N101,00,00,00,00,00,00,01,5325,5320/N201,00,00,00,00,00,00,01,5520,5520/S11413,5325,0879,0926,0936,1601,1413/S21413,5520,0879,0929,0959,1599,1413/T13906,5335,027,15238,0296,21535/T23848,5317,021,15238,0298,21636/V103D01,00408,08000,234,104,0132,1,1/V203D01,00408,08000,205,111,0095,1,1/V3013,000,166,092,3520,0/V4016,000,054,098,3506,0/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('N922US');
    expect(decodeResult.raw.aircraft_type).toBe('A321');
    expect(item(decodeResult, 'Gross Weight')).toBe('165500 lb');
    expect(item(decodeResult, 'Total Air Temperature')).toBe('28.5 C');
    // IAE engine blocks are shown as sent, not mapped field-by-field
    expect(decodeResult.raw.undecoded_ec).toBe('018215,02633,01043,23');
    expect(decodeResult.raw.undecoded_ee).toBe('010845,02634,01043,23');
    expect(decodeResult.raw.undecoded_s1).toBe(
      '1413,5325,0879,0926,0936,1601,1413',
    );
    expect(decodeResult.raw.undecoded_t1).toBe(
      '3906,5335,027,15238,0296,21535',
    );
    expect(decodeResult.raw.undecoded_v1).toBe(
      '03D01,00408,08000,234,104,0132,1,1',
    );
    // V3/V4 are not in the block set and stay in remaining
    expect(decodeResult.remaining.text).toContain('V3013,000,166,092,3520,0');
    expect(decodeResult.remaining.text).toContain('V4016,000,054,098,3506,0');
  });

  test('recovers the complete fields of a cut final block (220-char limit)', () => {
    // N922US, cut inside the N1 block (220-char limit)
    message.text =
      'A04/A32104,1,1/CCN922US,OCT22,213558,KTPA,KCLT,1982/C105,68940,4000,11,0010,0,0100,11,X/CE0285,00355,172,262,1655,280,I62024/EC018215,02633,01043,23/EE010845,02634,01043,23/N101,00,00,00,00,00,00,01,5325,53';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('N922US');
    expect(decodeResult.raw.truncated_last_value).toBe('53');
    expect(decodeResult.raw.report_truncated).toBe(true);
    expect(item(decodeResult, 'N1 last value (possibly cut mid-field)')).toBe(
      '53',
    );
    // the complete fields of the cut N1 block are still recovered
    expect(decodeResult.raw.undecoded_n1).toBe('01,00,00,00,00,00,00,01,5325');
  });

  test('decodes a #DFB-prefixed joined-blocks message', () => {
    // N544UW, '#DFB' prefix, cut final block
    message.text =
      '#DFBA04/A32104,1,1/CCN544UW,OCT22,213702,KDFW,KPDX,2028/C105,46640,4000,11,0010,0,0000,11,X/CE0315,00609,181,277,1806,255,I62024/EC015284,03026,01195,23/EE018175,03026,01195,23/N101,00,00,00,00,00,00,01,5890,58';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('N544UW');
    expect(decodeResult.raw.report_truncated).toBe(true);
    expect(decodeResult.raw.truncated_last_value).toBe('58');
    expect(item(decodeResult, 'Calibrated Airspeed')).toBe('181 knots');
  });

  test('decodes the modern REP004 envelope (M1 body, part-number blocks in remaining)', () => {
    // EI-SCB, A320, EKCH-ESSA
    message.text =
      'A320,006831,1,1,TB000000/REP004,65,02,1/CCEI-SCB,OCT22,220347,EKCH,ESSA,1428/C0SF028561880004/C105,65210,4000,05,0000,0,0000,00,X/CE0130,00528,158,240,5981,346,F22088/C22500M34P06/C32590M00P13/C42590M01P10/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.formatted.description).toBe('Engine Take-Off Report');
    expect(decodeResult.raw.aircraft_type).toBe('A320');
    expect(decodeResult.raw.aircraft_serial).toBe('006831');
    expect(decodeResult.raw.tail).toBe('EI-SCB');
    expect(decodeResult.raw.departure_icao).toBe('EKCH');
    expect(item(decodeResult, 'Calibrated Airspeed')).toBe('158 knots');
    // GW 5981 reads as x10 kg
    expect(item(decodeResult, 'Gross Weight')).toBe('59810 kg');
    // modern-only blocks and REP counters stay in remaining
    expect(decodeResult.remaining.text).toContain('C0SF028561880004');
    expect(decodeResult.remaining.text).toContain('C22500M34P06');
    expect(decodeResult.remaining.text).toContain('REP004,65,02,1');
  });

  test('decodes a modern REP004 with a full engine body (cut at 220 chars)', () => {
    // N932AM, A321, KLAX-KORD, IAE engine layout; truncated inside T2
    message.text =
      'A321,129712,1,1,TB000000/REP004,00,00,4/CCN932AM,OCT22,213315,KLAX,KORD,1998/C0TIA05AAL031001/C105,97604,4000,12,0010,0,0100,11,X/CE0225,00389,173,263,1816,265,I61L03/EC017759,07182,02999,23/EE016475,07400,03098,23/N101,00,00,00,00,00,00,00,01,5450,5450/N201,00,00,00,00,00,00,00,01,5440,5430/S11479,5450,0895,0926,1014,1604,1480/S21480,5440,0900,0928,1034,1603,1480/T14148,5385,025,15184,----,22';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('N932AM');
    expect(decodeResult.raw.report_truncated).toBe(true);
    expect(decodeResult.raw.truncated_last_value).toBe('22');
    // IAE engine blocks shown as sent
    expect(decodeResult.raw.undecoded_ec).toBe('017759,07182,02999,23');
    // complete fields before the cut are still decoded
    expect(item(decodeResult, 'Calibrated Airspeed')).toBe('173 knots');
  });

  test('decodes a modern REP004 behind a ground-station prefix', () => {
    // G-GATP, A320, EGKK-LDDU
    message.text =
      '/QUKAXBA HFDPWCR.A320,072748,1,1,TB000000/REP004,00,00,1/CCG-GATP,OCT25,070403,EGKK,LDDU,0034/C105,85704,4000,45,0010,0,0100,45,X/CE0123,01356,148,244,6550,310,C52088/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('G-GATP');
    expect(decodeResult.raw.aircraft_serial).toBe('072748');
    // structured envelope metadata is preserved for consumers of raw.maintenance
    expect(decodeResult.raw.maintenance).toMatchObject({
      family: 'airbus_acms',
      report: 'REP004',
      serial: '072748',
      aircraft_type: 'A320',
    });
    // the station prefix stays visible in remaining, the original message is kept
    expect(decodeResult.remaining.text).toContain('/QUKAXBA HFDPWCR.');
    expect(decodeResult.message.text).toBe(message.text);
    expect(item(decodeResult, 'Calibrated Airspeed')).toBe('148 knots');
    // remaining is non-empty: never 'full'
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
  });

  test('finds the station prefix after a #DFB marker', () => {
    message.text =
      '#DFB/QUKAXBA HFDPWCR.A320,072748,1,1,TB000000/REP004,00,00,1/CCG-GATP,OCT25,070403,EGKK,LDDU,0034/C105,85704,4000,45,0010,0,0100,45,X/CE0123,01356,148,244,6550,310,C52088/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('G-GATP');
    expect(decodeResult.remaining.text).toContain('/QUKAXBA HFDPWCR.');
    expect(decodeResult.remaining.text ?? '').not.toContain('#DFB');
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
  });

  test('shows engine blocks as sent when the CE software id is absent', () => {
    // no DMU software id at CE[6]: the CFM layout is not confirmed
    message.text =
      'A04/A32104,1,1/CCEC-JDR,OCT22,214509,LEMD,LPPT,0539/C105,23015,4000,06,0000,0,0000,01,X/CE0175,02945,159,254,7429,282/EC577181,46804,08706,30213,23/S10910,0910,0982,7930,3996,3432,0979/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.undecoded_ec).toBe('577181,46804,08706,30213,23');
    expect(decodeResult.raw.undecoded_s1).toBe(
      '0910,0910,0982,7930,3996,3432,0979',
    );
    expect(decodeResult.raw.engine_serial).toBeUndefined();
    expect(decodeResult.raw.n1).toBeUndefined();
    // CE air data is not engine-dependent and is still decoded
    expect(item(decodeResult, 'Calibrated Airspeed')).toBe('159 knots');
  });

  test('decodes a complete modern REP004 whose body ends with ":"', () => {
    // A321 N932AM body, ':' terminator instead of '/'
    message.text =
      'A321,129712,1,1,TB000000/REP004,00,00,4/CCN932AM,OCT22,213315,KLAX,KORD,1998/C105,97604,4000,12,0010,0,0100,11,X/CE0225,00389,173,263,1816,265,I61L03/:';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.report_truncated).toBeUndefined();
    expect(decodeResult.raw.tail).toBe('N932AM');
    expect(decodeResult.raw.flight_number).toBe('1998');
    expect(item(decodeResult, 'Calibrated Airspeed')).toBe('173 knots');
  });

  test('decodes a modern REP004 with an alphanumeric aircraft type (A32N)', () => {
    message.text =
      'A32N,000354,1,1,TB000000/REP004,00,00,1/CCD-AEB,OCT22,213558,LEMD,LPPT,0539/C105,23015,4000,06,0000,0,0000,01,X/CE0175,02945,159,254,7429,282,C63015/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.aircraft_type).toBe('A32N');
    expect(decodeResult.raw.tail).toBe('D-AEB');
    expect(decodeResult.raw.maintenance).toMatchObject({
      report: 'REP004',
      aircraft_type: 'A32N',
    });
  });

  test('strips repeated #DFB markers at block boundaries', () => {
    message.text =
      '#DFBA04/A32104,1,1/CCEC-JDR,OCT22,214509,LEMD,LPPT,0539/#DFBC105,23015,4000,06,0000,0,0000,01,X/#DFBCE0175,02945,159,254,7429,282,C63015/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('EC-JDR');
    expect(item(decodeResult, 'Calibrated Airspeed')).toBe('159 knots');
    expect(decodeResult.remaining.text ?? '').not.toContain('#DFB');
  });

  test('rejects a bare CC prefix that cannot be repaired (malformed CC line)', () => {
    message.text = 'A04/A32104,1,1/CCEI/CE0175,02945,159,254,7429,282,C63015/';
    const decodeResult = plugin.decode(message);

    // 'CCEI' alone is not a valid CC line: no registration, no date, so the
    // whole report is unknown rather than decoded with a bogus CC
    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
  });

  test('rejects a split CC that cannot be rejoined across an intervening block', () => {
    message.text =
      'A04/A32104,1,1/CCEI/C105,23015,4000,06,0000,0,0000,01,X/DEI,NOV10,072926,EIDW,EDDM,0000/CE0175,02945,159,254,7429,282,C63015/';
    const decodeResult = plugin.decode(message);

    // not adjacent to the CC prefix: no EI-DEI repair, and the bare CC left
    // behind is malformed
    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
  });

  test('shows W-engine (PW1100G) blocks as sent, not with the CFM layout', () => {
    // A320neo, DMU software W... : engine blocks have a different layout
    message.text =
      'A32N,000354,1,1,TB000000/REP004,00,00,1/CCD-AEB,OCT22,213558,LEMD,LPPT,0539/C105,23015,4000,06,0000,0,0000,01,X/CE0175,02945,159,254,7429,282,W22012/EC123456,01,02,03,04/S1111,222,333,444,555,666,777/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.undecoded_ec).toBe('123456,01,02,03,04');
    expect(decodeResult.raw.undecoded_s1).toBe('111,222,333,444,555,666,777');
    expect(decodeResult.raw.n1).toBeUndefined();
  });

  test('rejects a report with a malformed CC line', () => {
    message.text =
      'A04/A32001,1,1/CCB....R,52,000068,A./C171,12345,4000,06,0000,0,0000,01,X/CE0911,00618,271,XXX,XXXX,XXX,C63015/';
    expect(plugin.decode(message).decoded).toBe(false);
  });

  test('does not decode an A02 report or another modern report', () => {
    message.text =
      'A02/A32002,1,1/CCN757UW,OCT30,014329,KORD,KDCA,2769/C106,80038,5000,11,0010,0,0100,11,X/';
    expect(plugin.decode(message).decoded).toBe(false);
    message.text =
      'A321,129712,1,1,TB000000/REP002,81,01,1/CCN922US,OCT22,213558,KTPA,KCLT,1982/';
    expect(plugin.decode(message).decoded).toBe(false);
  });

  test('is picked by the message decoder for the modern REP004 envelope', () => {
    const decoder = new MessageDecoder();
    const decodeResult = decoder.decode({
      label: 'H1',
      text: 'A320,006831,1,1,TB000000/REP004,65,02,1/CCEI-SCB,OCT22,220347,EKCH,ESSA,1428/C105,65210,4000,05,0000,0,0000,00,X/CE0130,00528,158,240,5981,346,F22088/',
    });
    expect(decodeResult.decoder.name).toBe('label-h1-a04');
  });

  test('is picked by the message decoder', () => {
    const decoder = new MessageDecoder();
    const decodeResult = decoder.decode({
      label: 'H1',
      text: 'A04/A32104,1,1/CCN922US,OCT22,213558,KTPA,KCLT,1982/C105,68940,4000,11,0010,0,0100,11,X/CE0285,00355,172,262,1655,280,I62024/',
    });
    expect(decodeResult.decoder.name).toBe('label-h1-a04');
  });
});
