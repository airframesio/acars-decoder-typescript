import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

describe('Label H1 #DFB sublabel', () => {
  const decoder = new MessageDecoder();

  test('decodes an Airbus ACMS report behind #DFB', () => {
    const message = {
      label: 'H1',
      text: '#DFBA321,121260,1,1,TB000000/REP019,01,01,4/CCN349DX,NOV30,160819,KMSP,KTPA,2301/C0TCF05005120004/',
    };
    const result = decoder.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-dfb-label-h1-airbus-acms');
    expect(result.message).toBe(message);
    expect(result.raw.tail).toBe('N349DX');
    expect(result.raw.maintenance?.report).toBe('REP019');
  });

  test('removes the sublabel repeated where blocks were joined', () => {
    const message = {
      label: 'H1',
      text:
        '#DFBA320,052046,2,2,TB000000/0,00000/J10140,17895,598/' +
        '#DFBJ4015,0820,0671,0000,146,0044,0958/:',
    };
    const result = decoder.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.raw.maintenance?.part).toBe(2);
    expect(result.remaining.text).not.toContain('#DFB');
  });

  test('leaves text that decodes to nothing undecoded', () => {
    const message = { label: 'H1', text: '#DFBCMISC,   20,162,0.245,171' };
    const result = decoder.decode(message);
    expect(result.decoded).toBe(false);
    expect(result.remaining.text).toBe(message.text);
  });

  test('does not loop on a repeated sublabel', () => {
    const message = { label: 'H1', text: '#DFB#DFB#DFB' };
    expect(decoder.decode(message).decoded).toBe(false);
  });
});
