import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

describe('Label H1 MDC continuation', () => {
  const decoder = new MessageDecoder();

  test('decodes the parameter lines of a headerless MDC page', () => {
    const text =
      ' C  \r\nR OB L/E TEMP             -0.5 C  \r\n' +
      'L OB WHEEL SPEED           0.0 KTS\r\n' +
      'APU TOTAL OPER HOURS   ------- HRS\r\n' +
      'L SELECTED T2             2.75 C  \r\n' +
      'APU TOT HOURS HISTORY  27136.0 HRS\r\n' +
      'LOB SLAT DIS PROX SFEC1      NEAR \r\n' +
      'LIB SLATDISPROX ';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance).toEqual({
      family: 'mdc',
      name: 'MDC Report (continued)',
      parameters: [
        { name: 'R OB L/E TEMP', value: -0.5, unit: 'C' },
        { name: 'L OB WHEEL SPEED', value: 0, unit: 'KTS' },
        { name: 'L SELECTED T2', value: 2.75, unit: 'C' },
        { name: 'APU TOT HOURS HISTORY', value: 27136, unit: 'HRS' },
      ],
    });
    expect(result.remaining.text).toBe(
      'C\nAPU TOTAL OPER HOURS   ------- HRS\n' +
        'LOB SLAT DIS PROX SFEC1      NEAR\nLIB SLATDISPROX',
    );
  });

  test('leaves pages without units alone', () => {
    const text =
      'MACH             0804\r\nCAS              2730\r\nTAT              -210\r\n' +
      'ALT              35012\r\nGS FMC           4899\r\nINIT GW         291200\r\n';
    expect(decoder.decode({ label: 'H1', text }).decoded).toBe(false);
  });

  test('leaves free text alone', () => {
    const text = 'PLS CALL OPS\r\nGATE 12 AT 1530\r\nTHANKS';
    expect(decoder.decode({ label: 'H1', text }).decoded).toBe(false);
  });
});
