import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_A01 } from './Label_H1_A01';

describe('Label H1 A01', () => {
  let plugin: Label_H1_A01;
  const message = { label: 'H1', text: '' };
  const item = (result: ReturnType<Label_H1_A01['decode']>, label: string) =>
    result.formatted.items.find((i) => i.label === label)?.value;

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_H1_A01(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-a01');
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: ['A01/A'],
    });
  });

  test('decodes a full CFM report with QE and no QA', () => {
    // EI-DES, A320, EIDW-EBBR (corpus id 8027855896)
    message.text =
      'A01/A32001,1,4/CCEI-DES,NOV05,161829,EIDW,EBBR,0636/\r\nC106,37901,5000,44,0010,0,0100,44,X/\r\nCE-258,32960,268,757,6379,300,C31I84/\r\nEC577288,02881,11435,01437,73,99/\r\nEE577448,02881,16287,01437,73/\r\nN10820,0821,0918,5821,1246,-----/\r\nN20820,0821,0920,6011,1278,-----/\r\nS1-----,0602,1294,4106,----,033,000/\r\nS2-----,0601,1315,4173,----,029,000/\r\nT1099,100,027,37,081,05662,0050/\r\nT2099,100,019,45,057,05570,0050/\r\nV106,02,059,302,03,00,00000/\r\nV203,10,122,267,02,01,00000/\r\nV307,05,200,221,0620/\r\nV403,02,147,324,0620/\r\nV505,10,003,282,0935/\r\nV608,01,300,241,0935/\r\nV7043,085,00081,22222222222011/\r\nV8043,084,00081,22222222222G11/\r\n';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Engine Cruise Report');
    expect(decodeResult.raw.aircraft_type).toBe('A320');
    expect(decodeResult.raw.tail).toBe('EI-DES');
    expect(decodeResult.raw.report_date).toBe('NOV05');
    expect(item(decodeResult, 'Report Time')).toBe('16:18:29');
    expect(decodeResult.raw.departure_icao).toBe('EIDW');
    expect(decodeResult.raw.arrival_icao).toBe('EBBR');
    expect(decodeResult.raw.flight_number).toBe('0636');
    expect(decodeResult.raw.engine_serial).toEqual(['577288', '577448']);
    expect(decodeResult.raw.n1).toEqual([82, 82]);
    // A01 EC = ESN, EHRS, ERT, ECYC, AP, QE (no QA)
    expect(decodeResult.raw.quality_engine).toBe('99');
    expect(decodeResult.raw.quality_aircraft).toBeUndefined();
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('decodes the short CC/C1/CE/EC/EE variant', () => {
    // N815AW, A319, KBOS-KDCA (corpus id 7903580818), IAE engines
    message.text =
      'A01/A31901,1,1/CCN815AW,OCT23,003334,KBOS,KDCA,1004/C106,35538,5000,XX,0010,0,0100,XX,X/CEN152,32012,283,780,1263,299,I83018/EC010626,00115,00071,73,23/EE011037,00115,00071,73/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.aircraft_type).toBe('A319');
    expect(decodeResult.raw.tail).toBe('N815AW');
    expect(decodeResult.raw.departure_icao).toBe('KBOS');
    expect(decodeResult.raw.arrival_icao).toBe('KDCA');
    // IAE engine blocks are shown as sent, not mapped field-by-field
    expect(decodeResult.raw.undecoded_ec).toBe('010626,00115,00071,73,23');
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('leaves CN and X blocks in remaining (A01 has neither)', () => {
    message.text =
      'A01/A32001,1,1/CCN757UW,OCT30,014329,KORD,KDCA,2769/C106,80038,5000,11,0010,0,0100,11,X/CEN340,36996,244,758,1163,270,C83014/CNX,1,2/X1386,W0822,N410,073,289,0169,XXXX/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.tail).toBe('N757UW');
    expect(decodeResult.remaining.text).toContain('CNX,1,2');
    expect(decodeResult.remaining.text).toContain(
      'X1386,W0822,N410,073,289,0169,XXXX',
    );
  });

  test('recovers the complete fields of a cut final block', () => {
    message.text =
      'A01/A32001,1,1/CCN757UW,OCT30,014329,KORD,KDCA,2769/C106,80038,5000,11,0010,0,0100,11,X/CE-258,32960,268,757,6379,300,C31I84/EC577288,02881,114';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    // a cut report is never 'full', even when every complete field was decoded
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.engine_serial).toBe('577288');
    expect(decodeResult.raw.engine_hours).toBe('02881');
    expect(decodeResult.raw.truncated_last_value).toBe('114');
    expect(item(decodeResult, 'EC last value (possibly cut mid-field)')).toBe(
      '114',
    );
    expect(decodeResult.raw.report_truncated).toBe(true);
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('rejoins a registration dash sent as / (EI-DEI)', () => {
    message.text =
      'A01/A32001,1,4/CCEI/DEI,NOV27,175711,EIDW,LEBL,0000/C106,74601,5000,44,0010,0,0100,44,X/CE-285,34975,264,779,6254,301,C31I84/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('EI-DEI');
    expect(decodeResult.raw.departure_icao).toBe('EIDW');
    expect(decodeResult.raw.arrival_icao).toBe('LEBL');
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('does not decode an A02 report', () => {
    message.text =
      'A02/A32002,1,1/CCN757UW,OCT30,014329,KORD,KDCA,2769/C106,80038,5000,11,0010,0,0100,11,X/';
    expect(plugin.decode(message).decoded).toBe(false);
  });

  test('is picked by the message decoder', () => {
    const decoder = new MessageDecoder();
    const decodeResult = decoder.decode({
      label: 'H1',
      text: 'A01/A32001,1,1/CCN757UW,OCT30,014329,KORD,KDCA,2769/C106,80038,5000,11,0010,0,0100,11,X/',
    });
    expect(decodeResult.decoder.name).toBe('label-h1-a01');
  });
});
