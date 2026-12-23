import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { DecodeResult } from '../DecoderPluginInterface';
import { MaintenanceParameter } from '../utils/maintenance';

const decoder = new MessageDecoder();

const decode = (text: string) => decoder.decode({ label: 'H1', text });

function params(result: DecodeResult): MaintenanceParameter[] {
  return result.raw.maintenance?.parameters ?? [];
}

function param(
  result: DecodeResult,
  line: string,
  code: string,
): MaintenanceParameter | undefined {
  return params(result).find((p) => p.line === line && p.code === code);
}

// Engine take-off report from a CFM56 aircraft (DMU software C82021).
const CFM_TAKEOFF =
  'A319,003897,1,1,TB000000/REP004,01,01,1/CCD-AIBG,DEC04,175850,ESSA,EDDF,0807/' +
  'C0SC060061210004/C105,05367,4000,10,0110,0,0010,00,X/CE0052,01753,161,252,5706,291,C82021/' +
  'EC849229,02611,12825,02641,D3/EE699705,02611,06564,02641,D3/' +
  'N106,00,00,00,00,02,04,00,00,6740/N206,00,00,00,00,02,04,00,00,6930/' +
  'S10807,0807,0933,6740,2986,2890,0878/S20805,0806,0932,6930,3019,2890,0877/' +
  'T14495,0871,010,137,----,026,031/T24595,0868,010,137,----,026,033/' +
  'V111,07,128,208,02,00,00004/V206,09,346,082,00,00,00000/' +
  'V3047,068,1,1,00081,00000,2221/V4047,069,1,1,00061,00000,2221/' +
  'X114562,0005,100,037,1672/X214484,0000,099,038,1678/:';

describe('Label H1 Airbus ACMS standard report bodies', () => {
  test('reads an IAE engine cruise report in the slashed form', () => {
    const result = decode(
      'A01/A32001,1,1/CCN506JB,DEC13,170600,KMZJ,KMCO,8642/C106,07202,6001,93,0010,0,0100,51,X/' +
        'CEN347,38982,240,777,1204,246,I23019/EC012214,00001,00001,73,11/EE017161,03378,01435,73/' +
        'N11349,1349,3850,0798,0842,0235,06772/N21349,1349,3715,0799,0829,0227,06774/' +
        'S111134,0447,1122,3918,05929,065/S211529,0478,1117,3891,05886,064/' +
        'T1093,093,00,026,38,156,04258,N342/T2100,091,00,018,38,166,04249,N332/' +
        'V103D04,00208,08000,221,115,N044/V203D04,00208,08000,219,102,N050/' +
        'V3006,002,157/V4004,002,275,/',
    );
    expect(result.decoder.name).toBe('label-h1-airbus-acms');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance.name).toBe('Engine Cruise Report');
    expect(param(result, 'N1', 'EPR')).toEqual({
      name: 'EPR Actual',
      value: 1.349,
      code: 'EPR',
      line: 'N1',
    });
    expect(param(result, 'N1', 'EGT')?.value).toBe(385);
    expect(param(result, 'N1', 'EGT')?.unit).toBe('C');
    expect(param(result, 'N2', 'N1')?.value).toBe(79.9);
    // the gross weight (1204) is in hundreds of pounds: fuel flow is sent in tens of lb/h
    expect(param(result, 'N1', 'FF')).toMatchObject({
      value: 2350,
      unit: 'lb/h',
    });
    expect(param(result, 'T1', 'T2')?.value).toBe(-34.2);
    expect(param(result, 'V2', 'OIQH')?.value).toBe(-0.5);
    // a line that ends with a comma is read like the others
    expect(param(result, 'V4', 'PHA')?.value).toBe(275);
    expect(params(result)).toHaveLength(61);
    expect(params(result).some((p) => p.tentative)).toBe(false);
    // status words are left as sent
    expect(result.remaining.text).toBe(
      'EC AP 73/EE AP 73/V1 ECW1 03D04/V1 ECW2 00208/V1 EVM 08000/' +
        'V2 ECW1 03D04/V2 ECW2 00208/V2 EVM 08000',
    );
  });

  test('reads a CFM56 take-off report with the CFM56 layouts', () => {
    const result = decode(CFM_TAKEOFF);
    expect(result.raw.maintenance.name).toBe('Engine Take-Off Report');
    expect(param(result, 'S1', 'N1')?.value).toBe(80.7);
    expect(param(result, 'S1', 'N1C')?.value).toBe(80.7);
    expect(param(result, 'S2', 'EGT')?.value).toBe(693);
    expect(param(result, 'S1', 'FF')).toMatchObject({
      value: 2986,
      unit: 'kg/h',
    });
    expect(param(result, 'EC', 'ERT')?.value).toBe(12825);
    expect(param(result, 'T1', 'P0')?.value).toBe(13.7);
    expect(param(result, 'X1', 'P2')?.value).toBe(14.562);
    expect(param(result, 'X2', 'HPTACC')?.value).toBe(99);
    // `----` is not available: nothing is published and nothing is left
    expect(param(result, 'T1', 'T5')).toBeUndefined();
    // the N1/N2 lines carry ten values here, a count no CFM56 layout has: left whole
    expect(result.remaining.text).toContain(
      'N106,00,00,00,00,02,04,00,00,6740/N206,00,00,00,00,02,04,00,00,6930',
    );
    expect(params(result).some((p) => p.line === 'N1')).toBe(false);
  });

  test('leaves the last line of a cut report unread', () => {
    // A report heard only up to the middle of a block. Its S1 line still has seven values,
    // the layout's count, but the last one is cut short (0878 sent as 08).
    const text = CFM_TAKEOFF.substring(0, CFM_TAKEOFF.indexOf('/S2') - 2);
    expect(text.endsWith('/S10807,0807,0933,6740,2986,2890,08')).toBe(true);
    const result = decode(text);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(param(result, 'EE', 'ESN')?.value).toBe(699705);
    expect(params(result).some((p) => p.line === 'S1')).toBe(false);
    expect(result.remaining.text).toMatch(
      /\/S10807,0807,0933,6740,2986,2890,08$/,
    );
  });

  test('reads a body line followed by a header line at the end of a message', () => {
    // no closing `/`, but the last part is the CE line: the S1 line before it is complete
    const result = decode(
      'A319,003897,1,1,TB000000/REP004,01,01,1/CCD-AIBG,DEC04,175850,ESSA,EDDF,0807/' +
        'C105,05367,4000,10,0110,0,0010,00,X/S10807,0807,0933,6740,2986,2890,0878/' +
        'CE0052,01753,161,252,5706,291,C82021',
    );
    expect(param(result, 'S1', 'N1MX')?.value).toBe(87.8);
    expect(params(result).filter((p) => p.line === 'S1')).toHaveLength(7);
  });

  test('keeps the generic name for airline report numbers', () => {
    // REP306 is the airline's own report, not report 06
    const result = decode(
      'A320,007105,1,1,TB000000/REP306,00,00,1/M2T\r\nZSPD,VTBS\r\n164134, 44\r\n',
    );
    expect(result.raw.maintenance.name).toBe('Airbus ACMS Report 306');
    expect(result.raw.maintenance.parameters).toBeUndefined();
  });

  test('keeps IAE take-off N1/N2 lines whose value count no layout has', () => {
    const result = decode(
      'A321,050479,1,1,TB000000/REP004,01,01,4/CCN942JB,DEC04,155257,KSFO,KFLL,0578/' +
        'C0SI055054450011/C105,72713,4000,13,0010,0,0100,13,X/CE0117,01103,174,268,1885,265,I62045/' +
        'EC018998,16046,03207,D3/EE017863,01503,00303,D3/' +
        'N101,00,00,00,00,00,01,00,00,5365,5365/N201,00,00,00,00,00,01,00,00,5430,5430/' +
        'S11534,5365,0911,0922,1058,1606,1533/S21535,5430,0906,0917,1050,1606,1533/' +
        'T14428,5322,026,14867,0124,22769/T24293,5290,028,14871,0126,22839/' +
        'V103D01,00408,08000,233,097,0167,1,1/V203D01,00408,08000,207,094,0155,1,1/' +
        'V3003,002,150,097,3480,0/V4003,000,296,099,3506,0/:',
    );
    expect(param(result, 'S1', 'EPR')?.value).toBe(1.534);
    expect(param(result, 'S1', 'EGT')?.value).toBe(536.5);
    expect(param(result, 'S1', 'FF')).toMatchObject({
      value: 10580,
      unit: 'lb/h',
    });
    expect(param(result, 'V3', 'TLA')?.value).toBe(34.8);
    expect(result.remaining.text).toContain(
      'N101,00,00,00,00,00,01,00,00,5365,5365/N201,00,00,00,00,00,01,00,00,5430,5430',
    );
  });

  test('does not read engine reports from A320neo engines', () => {
    const text =
      'A320,014626,1,1,TB000000/REP004,64,01,1/CCD-AIJB,DEC03,085705,EGLL,EDDF,0005/' +
      'C0SW060063120001/C105,20667,4000,45,0110,0,0110,45,X/CE0090,01487,144,223,5780,277,W22012/' +
      'C21020420-2-121/C35005113/C45321231-23/';
    const result = decode(text);
    expect(result.raw.maintenance.name).toBe('Engine Take-Off Report');
    expect(result.raw.maintenance.parameters).toBeUndefined();
    expect(result.remaining.text).toBe(
      'TB000000,64,01,1/C21020420-2-121/C35005113/C45321231-23/',
    );
  });

  test('does not read APU reports from A320neo aircraft', () => {
    const result = decode(
      'A320,011960,1,1,TB000000/REP013,64,01,1/CCD-AINI,DEC12,170442,LEVC,EDDF,0009/' +
        'C111,11967,4000,20,0000,1,0000,20,1/CE0152,00002,---,---,----,---,W22012/' +
        'E13249,00558,01181,40000/N1800009,00000,02000,0996,0460,050,025/' +
        'S10963,0020,048,214,XXXX,066,1449,0922/V1048,0748,0360,062,0041/:',
    );
    expect(result.raw.maintenance.name).toBe('APU MES/IDLE Report');
    expect(result.raw.maintenance.parameters).toBeUndefined();
    expect(result.remaining.text).toContain(
      'E13249,00558,01181,40000/N1800009,00000,02000,0996,0460,050,025/',
    );
  });

  test('takes the mass unit from the REP block when there is no gross weight', () => {
    const result = decode(
      'A320,005253,1,1,TB000000/REP010,01,01,1/CCOO-SNM,DEC06,185012,LEVC,EBBR,0001/' +
        'C0SC060033400001/C111,14002,6000,06,0000,1,0000,03,1/CE0190,N0010,---,---,----,---,C31040/' +
        'EC575566,66926,15368,27481,00,05,02/EE575595,66193,14239,27229,00/' +
        'N11,3950,0000,027,032,014,0257,15,1/' +
        'S30023,0257,1600,0185,031,0246,35/T30172,0840,386,390,----,059,08004/:',
    );
    expect(result.raw.maintenance.name).toBe('Engine Start Report');
    expect(result.raw.gross_weight).toBeUndefined();
    expect(param(result, 'S3', 'FF')).toMatchObject({
      value: 185,
      unit: 'kg/h',
    });
    expect(param(result, 'S3', 'N2')?.value).toBe(25.7);
    expect(param(result, 'T3', 'T3')?.value).toBe(84);
    expect(result.remaining.text).toBe(
      'TB000000,01,01,1/EC AP 00/EE AP 00/T3 ECW5 08004/:',
    );
  });

  test('marks values on lines laid out like an earlier line as tentative', () => {
    const result = decode(
      'A07/A32007,1,1/CCD-ANNE,SEP10,150905,LFPG,LICC,0028/C105,19807,4400,54,0010,0,0100,54,X/' +
        'CE0105,04796,184,305,5074,252,I21010/EC015620,00159,00060,D3,00000,04,05/' +
        'EE015622,00102,00039,D3,00000/N11,206,175,0890,027,002,08000,320/' +
        'S00841,0896,009,003,186,108,205,180,0/T10845,0898,009,003,186,108,207,186,0/',
    );
    expect(result.raw.maintenance.name).toBe(
      'Engine Mechanical Advisory Report',
    );
    expect(param(result, 'S0', 'N1')).toEqual({
      name: 'Selected N1 Actual',
      value: 84.1,
      unit: '% rpm',
      code: 'N1',
      line: 'S0',
    });
    expect(param(result, 'T1', 'N1')).toEqual({
      name: 'Selected N1 Actual',
      value: 84.5,
      unit: '% rpm',
      code: 'N1',
      line: 'T1',
      tentative: true,
    });
    expect(
      result.formatted.items.find(
        (i) => i.type === 'maintenance_parameter' && i.value === '84.5 % rpm',
      )?.label,
    ).toBe('Selected N1 Actual (T1 N1, tentative)');
  });

  test('reads an ECS report, with cabin temperatures in Celsius', () => {
    const result = decode(
      'A319,004312,1,1,TB000000/REP019,01,01,1/CC..1502,DEC03,132052,EDDB,EBBR,0837/' +
        'C0SI055065410001/C106,00000,8100,45,0010,0,0100,45,X/CEN334,34012,273,788,5544,266,I62041/' +
        'EC013178,06697,05082,73,15,012/EE015968,00068,00055,73/' +
        'E10763,0828,45,171,006,000,040,0/V1N332,N594,06032,00096,222,235,240,0/' +
        'X10481,00000,081,013,035,037,007,2/:',
    );
    expect(result.raw.maintenance.name).toBe('ECS Report');
    expect(param(result, 'E1', 'PF')).toMatchObject({
      value: 0.45,
      unit: 'kg/s',
    });
    expect(param(result, 'V1', 'SAT')?.value).toBe(-59.4);
    expect(param(result, 'V1', 'SC1')).toMatchObject({
      value: 22.2,
      unit: 'C',
    });
    expect(param(result, 'X1', 'OVP')?.value).toBe(7);
  });

  test('reads ECS reports on every engine type, from a unit set to pounds and Fahrenheit', () => {
    const result = decode(
      'A320,043429,1,1,TB000000/REP019,85,01,4/CCN385FR,DEC01,060740,KEWR,KATL,1157/' +
        'C0TFC04FFT2A0007/C106,47202,8100,10,0010,0,0100,10,X/CE-333,35992,264,796,1526,306,F22T2A/' +
        'EC59A432,03278,01687,73,15,012/E10815,0986,10,186,010,000,037,0/' +
        'V1-338,-608,06896,00992,712,703,705,0/:',
    );
    expect(param(result, 'E1', 'N1')?.value).toBe(81.5);
    expect(param(result, 'V1', 'TAT')?.value).toBe(-33.8);
    // pounds: pack flow in tenths of lb/s; Fahrenheit tenths
    expect(param(result, 'E1', 'PF')).toMatchObject({
      value: 1,
      unit: 'lb/s',
    });
    expect(param(result, 'V1', 'SC1')).toMatchObject({
      value: 71.2,
      unit: 'F',
    });
    // a serial number with a letter stays a string
    expect(param(result, 'EC', 'ESN')?.value).toBe('59A432');
    expect(result.remaining.text).toBe('TB000000,85,01,4/EC AP 73/:');
  });

  const ecs = (variant: string, software: string, body: string) =>
    decode(
      `A320,043429,1,1,TB000000/REP019,${variant},01,1/CCN385FR,DEC01,060740,KEWR,KATL,1157/` +
        `C0TFC04FFT2A0007/C106,47202,8100,10,0010,0,0100,10,X/CE-333,35992,264,796,6530,306,${software}/` +
        `${body}/:`,
    );

  test.each([
    ['64', 76.3],
    ['65', 152.6],
    ['84', 152.6],
  ])('scales burner pressure for REP block variant %s', (variant, psia) => {
    const result = ecs(variant, 'W22012', 'S10763,4380,014,014,190,42,33000,2');
    expect(param(result, 'S1', 'P3')?.value).toBe(psia);
  });

  test.each([
    ['W22012', '1481', 8],
    ['W22012', '3501', undefined],
    ['W22012', '2901', undefined],
    ['W52053', '3501', 8],
  ])(
    'reads cabin differential pressure from %s with status %s',
    (software, status, psi) => {
      const result = ecs(
        '64',
        software,
        `X1${status},00000,080,013,035,037,007,2`,
      );
      expect(param(result, 'X1', 'PDC')?.value).toBe(psi);
      expect(result.remaining.text.includes('X1 PDC 080')).toBe(
        psi === undefined,
      );
    },
  );

  // whole degrees or tenths by size; anything in between is left as sent
  test.each([
    ['067', 67],
    ['150', 150],
    ['151', undefined],
    ['319', undefined],
    ['320', 32],
    ['1500', 150],
    ['1501', undefined],
    ['000', undefined],
  ])('reads the Fahrenheit cabin temperature %s', (sent, degrees) => {
    const result = decode(
      'A320,043429,1,1,TB000000/REP019,85,01,4/CCN385FR,DEC01,060740,KEWR,KATL,1157/' +
        `V1-338,-608,06896,00992,${sent},703,705,0/:`,
    );
    expect(param(result, 'V1', 'SC1')?.value).toBe(degrees);
  });

  test('leaves a fan speed no engine reaches', () => {
    const result = ecs('64', 'W22012', 'E70783786,0849,46,137,006,000,044,0');
    expect(param(result, 'E7', 'N1')).toBeUndefined();
    expect(param(result, 'E7', 'N2')?.value).toBe(84.9);
    expect(result.remaining.text).toContain('E7 N1 0783786');
  });

  test('reads sample line 2S as a published layout', () => {
    const result = ecs('64', 'W22012', '2S2380,5122,013,011,190,41,35000,2');
    expect(param(result, '2S', 'P3')?.value).toBe(238);
    expect(param(result, '2S', 'P3')?.tentative).toBeUndefined();
  });

  test('applies the unit rules to tentative sample lines', () => {
    const result = ecs('65', 'W22012', '3S100,5122,013,011,190,41,35000,2');
    expect(param(result, '3S', 'P3')).toMatchObject({
      value: 20,
      tentative: true,
    });
  });

  test.each([
    ['4', '1.0 lb/s / 1.0 lb/s'],
    ['1', '0.10 kg/s / 0.10 kg/s'],
    ['0', '10 (unscaled) / 10 (unscaled)'],
  ])('takes pack flow from REP unit %s without a CE line', (unit, shown) => {
    const result = decode(
      `A320,043429,1,1,TB000000/REP019,85,01,${unit}/CCN385FR,DEC01,060740,KEWR,KATL,1157/` +
        'C106,47202,8100,10,0010,0,0100,10,X/:',
    );
    expect(result.formatted.items.find((i) => i.code === 'PACK')?.value).toBe(
      shown,
    );
  });

  test.each(['A12345', '12A456', 'N12345'])(
    'never reads the serial number %s as a negative number',
    (serial) => {
      const result = ecs('85', 'F22T2A', `EC${serial},03278,01687,73,15,012`);
      expect(param(result, 'EC', 'ESN')?.value).toBe(
        serial === 'A12345' ? undefined : serial,
      );
    },
  );

  test('does not read A330 reports with the A318-A321 layouts', () => {
    // the first lines of an A330 load report: report number 15, laid out otherwise
    const result = decode(
      '151091900101011525135\r\nR15/A33015,1,1\r\n' +
        'C1,.9M-MNK,26OCT28,08.46.21,WMKK,YSSY,MAS141    ,4000,936\r\n' +
        'C2,007,07.0,000000,D1733RN03C00000,000,008,008\r\n' +
        'C3,020.2,-0142,0.213,111,1.41,111,11,0,11,111,1.41,X\r\n' +
        'N1,-002,143,175086,19.5,022.3,023.8\r\n',
    );
    expect(result.decoder.name).toBe('label-h1-airbus-acms');
    expect(result.raw.maintenance.aircraft_type).toBe('A330');
    expect(result.raw.maintenance.parameters).toBeUndefined();
  });
});
