import { describe, expect, test } from '@jest/globals';
import {
  isCcDate,
  isCcFields,
  isCcFieldsPrefix,
  isCcTime,
  isCcTimeShape,
  isMasked,
  isTail,
  isUnreadableButIntactCc,
  parseCcFields,
  parseCutSegment,
  repairSplitCc,
  rejoinSplitCc,
} from './acms_cc';

// Same block set as Label_H1_A02, kept local so this test exercises the helper
// without importing the plugin.
const BLOCK = /^(CC|C1|CE|CN|EC|EE|N1|N2|S1|S2|T1|T2|V[1-8]|X[1-7])(.*)$/;

describe('ACMS CC helpers', () => {
  describe('field predicates', () => {
    test('isCcDate accepts month-day dates only', () => {
      expect(isCcDate('OCT24')).toBe(true);
      expect(isCcDate('JAN01')).toBe(true);
      expect(isCcDate('DEC31')).toBe(true);
      // unknown month, wrong length, numeric date
      expect(isCcDate('XYZ12')).toBe(false);
      expect(isCcDate('OCT2')).toBe(false);
      expect(isCcDate('2024')).toBe(false);
      expect(isCcDate('OCT24X')).toBe(false);
    });

    test('isCcTimeShape accepts any six digits', () => {
      expect(isCcTimeShape('072926')).toBe(true);
      expect(isCcTimeShape('256148')).toBe(true); // shape only, not a value
      expect(isCcTimeShape('07292')).toBe(false);
      expect(isCcTimeShape('07292A')).toBe(false);
    });

    test('isCcTime rejects out-of-range times', () => {
      expect(isCcTime('072926')).toBe(true);
      expect(isCcTime('235959')).toBe(true);
      expect(isCcTime('256148')).toBe(false);
      expect(isCcTime('240000')).toBe(false);
      expect(isCcTime('076060')).toBe(false);
    });

    test('isMasked accepts X and dash runs only', () => {
      expect(isMasked('XXXXXX')).toBe(true);
      expect(isMasked('------')).toBe(true);
      expect(isMasked('X-X')).toBe(true);
      expect(isMasked('')).toBe(false);
      expect(isMasked('EI-DEI')).toBe(false);
    });

    test('isTail rejects dates, masked fields and the split prefix EI', () => {
      expect(isTail('EI-DEI')).toBe(true);
      expect(isTail('N757UW')).toBe(true);
      expect(isTail('G-ABCD')).toBe(true);
      expect(isTail('OCT26')).toBe(false); // date-like
      expect(isTail('XXXXXX')).toBe(false); // masked
      expect(isTail('------')).toBe(false); // masked
      expect(isTail('EI')).toBe(false); // two-char split prefix
      expect(isTail('')).toBe(false);
      expect(isTail('-DEI')).toBe(false); // must start alphanumeric
    });
  });

  describe('isCcFields (strict six-field flight shape)', () => {
    test('accepts a full valid block', () => {
      expect(
        isCcFields(['EI-DEI', 'NOV10', '072926', 'EIDW', 'EDDM', '0000']),
      ).toBe(true);
    });

    test('rejects each invalid position', () => {
      expect(
        isCcFields(['OCT26', 'NOV10', '072926', 'EIDW', 'EDDM', '0000']),
      ).toBe(false);
      expect(
        isCcFields(['EI-DEI', 'XXXXXX', '072926', 'EIDW', 'EDDM', '0000']),
      ).toBe(false);
      expect(
        isCcFields(['EI-DEI', 'NOV10', '07292', 'EIDW', 'EDDM', '0000']),
      ).toBe(false);
      expect(
        isCcFields(['EI-DEI', 'NOV10', '072926', 'EID', 'EDDM', '0000']),
      ).toBe(false);
      expect(
        isCcFields(['EI-DEI', 'NOV10', '072926', 'EIDW', 'EDDM', '']),
      ).toBe(false);
      expect(isCcFields(['EI-DEI', 'NOV10', '072926', 'EIDW', 'EDDM'])).toBe(
        false,
      );
    });
  });

  describe('isCcFieldsPrefix (cut split-CC continuation)', () => {
    test('accepts a registration+date prefix', () => {
      expect(isCcFieldsPrefix(['EI-DEI', 'NOV10'])).toBe(true);
    });

    test('accepts any longer complete prefix up to six fields', () => {
      expect(isCcFieldsPrefix(['EI-DEI', 'NOV10', '072926'])).toBe(true);
      expect(
        isCcFieldsPrefix(['EI-DEI', 'NOV10', '072926', 'EIDW', 'EDDM']),
      ).toBe(true);
      expect(
        isCcFieldsPrefix(['EI-DEI', 'NOV10', '072926', 'EIDW', 'EDDM', '0000']),
      ).toBe(true);
    });

    test('rejects too-short, too-long and invalid prefixes', () => {
      expect(isCcFieldsPrefix(['EI-DEI'])).toBe(false); // no date
      expect(isCcFieldsPrefix([])).toBe(false);
      expect(
        isCcFieldsPrefix([
          'EI-DEI',
          'NOV10',
          '072926',
          'EIDW',
          'EDDM',
          '0000',
          'EXTRA',
        ]),
      ).toBe(false);
      expect(isCcFieldsPrefix(['OCT26', 'NOV10'])).toBe(false); // date-like tail
      expect(isCcFieldsPrefix(['EI-DEI', 'XXXXXX'])).toBe(false); // masked date
      expect(isCcFieldsPrefix(['EI-DEI', 'NOV10', '07292'])).toBe(false); // bad time
      expect(isCcFieldsPrefix(['EI-DEI', 'NOV10', '072926', 'EID'])).toBe(
        false,
      ); // bad ICAO
    });
  });

  describe('parseCcFields', () => {
    test('decodes the six-field registration shape', () => {
      expect(
        parseCcFields(['EI-DEI', 'NOV10', '072926', 'EIDW', 'EDDM', '0000']),
      ).toEqual({
        registration: 'EI-DEI',
        firstField: undefined,
        date: 'NOV10',
        time: '072926',
        origin: 'EIDW',
        destination: 'EDDM',
        flight: '0000',
        invalid: [],
      });
    });

    test('strips a leading dot from the registration', () => {
      expect(
        parseCcFields(['.EI-DEI', 'NOV10', '072926', 'EIDW', 'EDDM', '0000'])
          .registration,
      ).toBe('EI-DEI');
    });

    test('decodes the five-field no-registration shape without a tail', () => {
      expect(
        parseCcFields(['OCT26', '152643', 'KDCA', 'KBOS', '1015']),
      ).toEqual({
        registration: undefined,
        firstField: undefined,
        date: 'OCT26',
        time: '152643',
        origin: 'KDCA',
        destination: 'KBOS',
        flight: '1015',
        invalid: [],
      });
    });

    test('never accepts a date-like first field as a tail', () => {
      // 6 fields starting with a date: not the documented no-registration
      // shape, so it falls through to the registration shape.
      const block = parseCcFields([
        'OCT26',
        'NOV10',
        '072926',
        'EIDW',
        'EDDM',
        '0000',
      ]);
      expect(block.registration).toBeUndefined();
      expect(block.firstField).toBe('OCT26');
      expect(block.date).toBe('NOV10');
    });

    test('never accepts a masked first field as a tail', () => {
      const block = parseCcFields([
        'XXXXXX',
        'OCT26',
        '152643',
        'KDCA',
        'KBOS',
        '1015',
      ]);
      expect(block.registration).toBeUndefined();
      expect(block.firstField).toBe('XXXXXX');
      expect(block.date).toBe('OCT26');
      expect(block.destination).toBe('KBOS');
    });

    test('never accepts a lone split prefix as a tail', () => {
      const block = parseCcFields(['EI']);
      expect(block.registration).toBeUndefined();
      expect(block.firstField).toBe('EI');
    });

    test('keeps the tail of a CC cut just after the registration', () => {
      const block = parseCcFields(['N108UW']);
      expect(block.registration).toBe('N108UW');
      expect(block.firstField).toBeUndefined();
    });

    test('keeps complete fields of a truncated block and flags bad ones', () => {
      const block = parseCcFields(['N757UW', 'OCT30', '014329', 'KORD']);
      expect(block.registration).toBe('N757UW');
      expect(block.date).toBe('OCT30');
      expect(block.time).toBe('014329');
      expect(block.origin).toBe('KORD');
      expect(block.destination).toBeUndefined();
      expect(block.flight).toBeUndefined();
      expect(block.invalid).toEqual([]);
    });

    test('reports fields that were present but invalid', () => {
      const block = parseCcFields([
        'N157UW',
        'BAD',
        '256148',
        'MMSD',
        'KORD',
        '2636',
      ]);
      expect(block.registration).toBe('N157UW');
      expect(block.date).toBeUndefined();
      expect(block.time).toBe('256148'); // six digits, but not a valid time
      expect(block.invalid).toEqual(['BAD']);
    });

    test('returns an empty classification for no fields', () => {
      expect(parseCcFields([])).toEqual({ invalid: [] });
    });
  });

  describe('rejoinSplitCc', () => {
    test('repairs the EI-DEI dash sent as /', () => {
      expect(rejoinSplitCc('CCEI', 'DEI,NOV10,072926,EIDW,EDDM,0000')).toBe(
        'CCEI-DEI,NOV10,072926,EIDW,EDDM,0000',
      );
    });

    test('rejects a repair that does not form a strict CC', () => {
      expect(rejoinSplitCc('CCEI', 'FOO,BAR')).toBeUndefined();
      expect(rejoinSplitCc('CCEI', 'DEI,NOV10')).toBeUndefined();
    });

    test('rejects a date-like registration', () => {
      expect(
        rejoinSplitCc('CCOCT', '26,152643,KDCA,KBOS,1015'),
      ).toBeUndefined();
    });

    test('rejects a segment that already carries a block id (full-CC guard)', () => {
      expect(rejoinSplitCc('CCEI', 'DEI,NOV10,072926,EIDW,EDDM,0000')).toBe(
        'CCEI-DEI,NOV10,072926,EIDW,EDDM,0000',
      );
      expect(
        rejoinSplitCc('CCEI-DEI,NOV10,072926,EIDW,EDDM,0000', 'CE,1,2'),
      ).toBeUndefined();
    });
  });

  describe('repairSplitCc (cut-aware)', () => {
    test('complete report: strict six-field repair', () => {
      expect(
        repairSplitCc('CCEI', 'DEI,NOV10,072926,EIDW,EDDM,0000', false),
      ).toEqual({ section: 'CCEI-DEI,NOV10,072926,EIDW,EDDM,0000' });
    });

    test('cut continuation: keeps the complete prefix, flags the last value', () => {
      expect(repairSplitCc('CCEI', 'DEI,NOV10,07292', true)).toEqual({
        section: 'CCEI-DEI,NOV10',
        truncatedLastValue: '07292',
      });
    });

    test('cut right after a comma: all present fields complete, no partial value', () => {
      expect(
        repairSplitCc('CCEI', 'DEI,NOV10,072926,EIDW,EDDM,', true),
      ).toEqual({ section: 'CCEI-DEI,NOV10,072926,EIDW,EDDM' });
    });

    test('rejects invalid shapes in both modes', () => {
      expect(repairSplitCc('CCEI', 'FOO,BAR', false)).toBeUndefined();
      expect(repairSplitCc('CCEI', 'FOO,BAR', true)).toBeUndefined();
      expect(
        repairSplitCc('CCOCT', '26,152643,KDCA,KBOS,1015', true),
      ).toBeUndefined();
    });
  });

  describe('isUnreadableButIntactCc', () => {
    test.each([
      ['XXXXXX,XXXXX,170902,XXXX,XXXX,XXXX'],
      ['XXXXXX,XXXXX,------,XXXX,XXXX,XXXX'],
      ['XXXXXX,XXXXX,183109,XXXX,XXXX,0900'],
      ['N4,62J,NOV05,000825,KBOS,EGLL,1620'],
      ['9H,EUC,OCT15,104247,EDDR,LEPA,0053'],
      ['N4,62J,XXXXX,000825,KBOS,EGLL,1620'],
      ['N4,ABCDE,NOV05,000825,KBOS,EGLL,1620'],
    ])('accepts %s', (line) => {
      expect(isUnreadableButIntactCc(line.split(','))).toBe(true);
    });

    test.each([
      ['B....R,52,000068,A.'],
      ['C7,.2,...38,930678,A...,XXXX,XXXX'],
      ['XXXXXX,---03,000400,....,....,0000'],
      ['XXXXXX,XXXXX,246060,XXXX,XXXX,XXXX'],
      ['N4,62J,NOV05,246060,KBOS,EGLL,1620'],
      ['N4,62J,NOV05,000825,KB0S,EGLL,1620'],
      ['N4,62J,NOV05,000825,KBOS,EGLL'],
      ['N4,ABCDEF,NOV05,000825,KBOS,EGLL,1620'],
      [',N4062J,NOV05,000825,KBOS,EGLL,1620'],
      ['EI'],
      [''],
    ])('refuses %s', (line) => {
      expect(isUnreadableButIntactCc(line.split(','))).toBe(false);
    });
  });

  describe('parseCutSegment', () => {
    test('keeps both fields when the cut landed on a comma', () => {
      expect(parseCutSegment('EE779833,03259,', BLOCK)).toEqual({
        id: 'EE',
        fields: ['779833', '03259'],
        truncatedLastValue: undefined,
      });
    });

    test('never decodes the last field when cut mid-value', () => {
      expect(parseCutSegment('X101609,-001', BLOCK)).toEqual({
        id: 'X1',
        fields: ['01609'],
        truncatedLastValue: '-001',
      });
    });

    test('returns undefined when the block id is not known', () => {
      expect(parseCutSegment('N', BLOCK)).toBeUndefined();
      expect(parseCutSegment('C0ABC,1,2', BLOCK)).toBeUndefined();
    });

    test('returns undefined when the block id is bare (no value at all)', () => {
      expect(parseCutSegment('EE', BLOCK)).toBeUndefined();
    });

    test('reports a recognized block whose only value was cut mid-field', () => {
      expect(parseCutSegment('EE779833', BLOCK)).toEqual({
        id: 'EE',
        fields: [],
        truncatedLastValue: '779833',
      });
    });
  });
});
