import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from './MessageDecoder';
import {
  MessageBlock,
  MessageReassembler,
  nextBlockId,
  reassembleMessages,
} from './MessageReassembler';

// A wind report three blocks long (from the Label H1 PWI tests).
const PWI =
  'PWI/WD390,COLZI,258070.AWYAT,252071.IPTAY,250065.CHOPZ,244069.MGMRY,234065.CATLN,230060/WD340,COLZI,256073,340M41.AWYAT,252070,340M41.IPTAY,244059,340M41.CHOPZ,240059,340M41.MGMRY,232056,340M41.CATLN,218053,340M40/WD300,COLZI,256065.AWYAT,254062.IPTAY,250051.CHOPZ,248050.MGMRY,232044.CATLN,222047/WD240,COLZI,260045.AWYAT,258048.IPTAY,254043.CHOPZ,256041.MGMRY,238035.CATLN,226034/DD300214059.240214040.180236024.100250018:,,,,/CB300246040.240246017.180226015.1002100080338';

function split(text: string, size = 220): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

const T0 = Date.parse('2026-12-01T12:00:00Z');

/** acarsdec style: part letters on a 4-character number, block_end on the last. */
function acarsdecBlocks(text: string, firstBlock = 2): MessageBlock[] {
  const parts = split(text);
  return parts.map((t, i) => ({
    id: 100 + i,
    label: 'H1',
    text: t,
    tail: 'N123AB',
    message_number: `D52${String.fromCharCode(65 + i)}`,
    block_id: String((firstBlock + i) % 10),
    block_end: i === parts.length - 1,
    timestamp: T0 + i * 6000,
  }));
}

/** Airframes dumpvdl2 style: same 3-character number, block_end can't be trusted. */
function vdl2Blocks(text: string, firstBlock = 8): MessageBlock[] {
  return split(text).map((t, i) => ({
    id: 200 + i,
    label: 'H1',
    text: t,
    airframe_id: 4242,
    message_number: 'D74',
    block_id: String((firstBlock + i) % 10),
    block_end: true,
    timestamp: T0 + i * 1500,
  }));
}

describe('MessageReassembler', () => {
  test('a report decodes whole once its blocks are joined', () => {
    const decoder = new MessageDecoder();
    const blocks = acarsdecBlocks(PWI);
    expect(blocks.length).toBe(3);

    // The first block alone loses most of the report and its checksum.
    const alone = decoder.decode(blocks[0]);
    expect(alone.formatted.items.length).toBeLessThan(25);
    // The others don't decode at all.
    expect(decoder.decode(blocks[1]).decoded).toBe(false);

    const r = new MessageReassembler();
    expect(r.add(blocks[0])).toEqual([]);
    expect(r.add(blocks[1])).toEqual([]);
    const [whole] = r.add(blocks[2]);
    expect(whole.text).toBe(PWI);
    expect(whole.parts).toBe(3);
    expect(whole.complete).toBe(true);
    expect(whole.message_ids).toEqual([100, 101, 102]);
    expect(whole.block_ids).toEqual(['2', '3', '4']);
    expect(whole.head).toBe(blocks[0]);
    expect(r.size).toBe(0);

    const decoded = decoder.decode(whole);
    expect(decoded.decoded).toBe(true);
    expect(decoded.formatted.items.length).toBe(25);
    expect(decoded.formatted.items[24].value).toBe('0x0338');
  });

  test('dumpvdl2 blocks join by block id, wrapping 9 to 0, once quiet', () => {
    const blocks = vdl2Blocks(PWI, 9);
    expect(blocks.map((b) => b.block_id)).toEqual(['9', '0', '1']);
    const r = new MessageReassembler();
    for (const b of blocks) expect(r.add(b)).toEqual([]);
    expect(r.flush(T0 + 10_000)).toEqual([]);
    const [whole] = r.flush(T0 + 3000 + 20_000);
    expect(whole.text).toBe(PWI);
    expect(whole.parts).toBe(3);
    expect(whole.complete).toBe(false);
    expect(whole.message_ids).toEqual([200, 201, 202]);
  });

  test('dumpvdl2 part letters (msg_num_seq) are used like acarsdec ones', () => {
    const blocks = vdl2Blocks(PWI).map((b, i, all) => ({
      ...b,
      message_number_seq: String.fromCharCode(65 + i),
      block_end: undefined,
      more: i < all.length - 1,
    }));
    const r = new MessageReassembler();
    expect(r.add(blocks[0])).toEqual([]);
    expect(r.add(blocks[1])).toEqual([]);
    const [whole] = r.add(blocks[2]);
    expect(whole.text).toBe(PWI);
    expect(whole.complete).toBe(true);
  });

  test('the same block from another station is dropped', () => {
    const blocks = acarsdecBlocks(PWI);
    const r = new MessageReassembler();
    r.add(blocks[0]);
    // The head again, without its sublabel, from a second station.
    expect(r.add({ ...blocks[0], id: 900 })).toEqual([]);
    r.add(blocks[1]);
    expect(r.add({ ...blocks[1], id: 901 })).toEqual([]);
    const [whole] = r.add(blocks[2]);
    expect(whole.text).toBe(PWI);
    expect(whole.message_ids).toEqual([100, 101, 102]);

    // dumpvdl2 copies (no letters) are dropped by block id.
    const v = vdl2Blocks(PWI);
    const r2 = new MessageReassembler();
    r2.add(v[0]);
    r2.add(v[1]);
    expect(r2.add({ ...v[0], id: 999 })).toEqual([]);
    r2.add(v[2]);
    expect(r2.drain()[0].text).toBe(PWI);
  });

  test('a last block that already holds the whole text replaces the blocks', () => {
    // libacars-based decoders and xng send each block, then the last one
    // with the whole message.
    const blocks = acarsdecBlocks(PWI);
    const whole: MessageBlock = { ...blocks[2], id: 300, text: PWI };
    const r = new MessageReassembler();
    r.add(blocks[0]);
    r.add(blocks[1]);
    const [out] = r.add(whole);
    expect(out.text).toBe(PWI);
    expect(out.message_ids).toEqual([100, 101, 300]);
    expect(out.complete).toBe(true);

    // Same when a block in the middle was missed, and on dumpvdl2 numbering.
    const v = vdl2Blocks(PWI);
    const r2 = new MessageReassembler();
    r2.add(v[0]);
    const [out2] = r2.add({ ...v[2], text: PWI });
    expect(out2.text).toBe(PWI);
    expect(out2.parts).toBe(1);
    expect(out2.message_ids).toEqual([200, 202]);
    expect(r2.size).toBe(0);
  });

  test('a message longer than one block is not held', () => {
    const r = new MessageReassembler();
    const [out] = r.add({ ...vdl2Blocks(PWI)[2], text: PWI });
    expect(out.text).toBe(PWI);
    expect(r.size).toBe(0);
  });

  test('a single-block acarsdec message passes straight through', () => {
    const r = new MessageReassembler();
    const block: MessageBlock = {
      label: 'H1',
      text: 'POSN43312W123174,EASON,215754,370',
      tail: 'N123AB',
      message_number: 'M01A',
      block_id: '2',
      block_end: true,
    };
    const [out] = r.add(block, T0);
    expect(out.text).toBe(block.text);
    expect(out.parts).toBe(1);
    expect(r.size).toBe(0);
  });

  test('blocks without a message number, tail or block id pass through', () => {
    const r = new MessageReassembler();
    expect(r.add({ label: 'H1', text: 'A' }, T0)[0].parts).toBe(1);
    expect(
      r.add(
        { label: 'H1', text: 'B', message_number: 'M01', block_id: '1' },
        T0,
      )[0].parts,
    ).toBe(1);
    expect(
      r.add(
        { label: 'H1', text: 'C', tail: 'N1', message_number: 'M01' },
        T0,
      )[0].parts,
    ).toBe(1);
    expect(r.size).toBe(0);
  });

  test('labels limits what is held', () => {
    const r = new MessageReassembler({ labels: ['H1'] });
    const [c1] = r.add({ ...vdl2Blocks(PWI)[0], label: 'C1' });
    expect(c1.parts).toBe(1);
    expect(r.add(vdl2Blocks(PWI)[0])).toEqual([]);
  });

  test('a new first block under the same number ends the held message', () => {
    const r = new MessageReassembler();
    const a = acarsdecBlocks('FIRST-REPORT-HEAD');
    // Pretend the first report had more blocks that never came.
    r.add({ ...a[0], block_end: false });
    const next: MessageBlock = {
      ...a[0],
      id: 555,
      text: 'SECOND',
      block_id: '7',
      block_end: false,
      timestamp: T0 + 30_000,
    };
    const out = r.add(next);
    // The first went quiet (flush) before the second was held.
    expect(out.map((m) => m.text)).toEqual(['FIRST-REPORT-HEAD']);
    expect(r.size).toBe(1);

    // Without the quiet gap, 'A' again on a new block id also ends it.
    const r2 = new MessageReassembler();
    r2.add({ ...a[0], block_end: false });
    const out2 = r2.add({ ...next, timestamp: T0 + 1000 });
    expect(out2.map((m) => m.text)).toEqual(['FIRST-REPORT-HEAD']);
  });

  test('unrelated blocks from the same aircraft are not joined', () => {
    const v = vdl2Blocks(PWI);
    const r = new MessageReassembler();
    r.add(v[0]);
    const out = r.add({ ...v[1], block_id: '5', text: 'OTHER' });
    expect(out.map((m) => m.text)).toEqual([v[0].text]);
    expect(r.drain().map((m) => m.text)).toEqual(['OTHER']);
  });

  test('aircraft and labels are kept apart', () => {
    const a = vdl2Blocks('AAAA');
    const r = new MessageReassembler();
    r.add(a[0]);
    r.add({ ...a[0], airframe_id: 1, text: 'BBBB' });
    r.add({ ...a[0], label: 'C1', text: 'CCCC' });
    r.add({ ...a[0], block_id: '9', text: 'aaaa' });
    expect(r.drain().map((m) => m.text)).toEqual(['AAAAaaaa', 'BBBB', 'CCCC']);
  });

  test('a repeated sublabel prefix is removed from later blocks', () => {
    const r = new MessageReassembler();
    r.add(
      {
        label: 'H1',
        text: '- #M1BPOSN43312W123174,',
        tail: 'N1',
        message_number: 'M01A',
        block_id: '2',
        block_end: false,
      },
      T0,
    );
    const [whole] = r.add(
      {
        label: 'H1',
        text: '- #M1BEASON,215754',
        tail: 'N1',
        message_number: 'M01B',
        block_id: '3',
        block_end: true,
      },
      T0 + 1000,
    );
    expect(whole.text).toBe('- #M1BPOSN43312W123174,EASON,215754');
  });

  test('maxParts, maxAge and maxOpen bound what is held', () => {
    const r = new MessageReassembler({ maxParts: 2 });
    const v = vdl2Blocks(PWI);
    r.add(v[0]);
    expect(r.add(v[1])[0].parts).toBe(2);

    const r2 = new MessageReassembler({ maxAgeMs: 2000 });
    r2.add(v[0], T0);
    r2.add(v[1], T0 + 1500);
    expect(r2.flush(T0 + 2000)[0].parts).toBe(2);

    const r3 = new MessageReassembler({ maxOpen: 1 });
    r3.add(v[0]);
    const [alone] = r3.add({ ...v[0], airframe_id: 7 });
    expect(alone.parts).toBe(1);
    expect(r3.size).toBe(1);
  });

  test('timestamps may be dates, ISO strings without a zone, or seconds', () => {
    const r = new MessageReassembler();
    const v = vdl2Blocks(PWI);
    r.add({ ...v[0], timestamp: new Date(T0) });
    r.add({ ...v[1], timestamp: '2026-12-01T12:00:01.5' });
    r.add({ ...v[2], timestamp: T0 / 1000 + 3 });
    expect(r.flush(T0 + 22_000)).toEqual([]);
    expect(r.flush(T0 + 23_000)[0].parts).toBe(3);
  });

  test('nextBlockId', () => {
    expect(nextBlockId('0')).toBe('1');
    expect(nextBlockId('9')).toBe('0');
    expect(nextBlockId('A')).toBe('B');
    expect(nextBlockId('Z')).toBe('');
    expect(nextBlockId('')).toBe('');
  });
});

describe('MessageReassembler review cases', () => {
  const base = { label: 'H1', tail: 'N1', block_end: false };

  test('blocks delivered A, C, B join in letter order', () => {
    const decoder = new MessageDecoder();
    const [a, b, c] = acarsdecBlocks(PWI);
    const r = new MessageReassembler();
    expect(r.add(a)).toEqual([]);
    expect(r.add(c)).toEqual([]); // last, but B is missing
    const [whole] = r.add(b);
    expect(whole.text).toBe(PWI);
    expect(whole.complete).toBe(true);
    expect(whole.message_ids).toEqual([100, 101, 102]);
    expect(decoder.decode(whole).formatted.items.length).toBe(25);
  });

  test('a late copy of a held letter is a duplicate, never a new message', () => {
    const [a, b, c] = acarsdecBlocks(PWI);
    const r = new MessageReassembler();
    r.add(a);
    r.add(c);
    expect(r.add({ ...c, id: 9 })).toEqual([]);
    expect(r.add(b)[0].text).toBe(PWI);
  });

  test('an out-of-order duplicate does not move the quiet-time clock backward', () => {
    const r = new MessageReassembler({ quietMs: 20_000 });
    const a = {
      ...base,
      text: 'FIRST',
      message_number: 'M01A',
      block_id: '1',
      timestamp: T0,
    };
    const c = {
      ...base,
      text: 'LAST',
      message_number: 'M01C',
      block_id: '3',
      timestamp: T0 + 12_000,
      block_end: true,
    };
    r.add(a, T0);
    r.add(c, T0 + 12_000);
    expect(r.add({ ...a, id: 99 }, T0)).toEqual([]);
    expect(r.flush(T0 + 25_000)).toEqual([]);
    expect(r.flush(T0 + 32_000)).toHaveLength(1);
  });

  test('continuation headers #M2B and -#DFB are removed', () => {
    const r = new MessageReassembler();
    r.add(
      { ...base, text: '#M1BPOS1,', message_number: 'M01A', block_id: '2' },
      T0,
    );
    const [m] = r.add(
      {
        ...base,
        text: '#M2BPOS2',
        message_number: 'M01B',
        block_id: '3',
        block_end: true,
      },
      T0 + 1000,
    );
    expect(m.text).toBe('#M1BPOS1,POS2');

    const r2 = new MessageReassembler();
    r2.add(
      { ...base, text: '- #DFB20590,', message_number: 'M02A', block_id: '4' },
      T0,
    );
    const [m2] = r2.add(
      {
        ...base,
        text: '-#DFB18.5',
        message_number: 'M02B',
        block_id: '5',
        block_end: true,
      },
      T0 + 1000,
    );
    expect(m2.text).toBe('- #DFB20590,18.5');
  });

  test('a block that repeats the start but not the middle is not taken as whole', () => {
    const first = 'X'.repeat(200);
    const r = new MessageReassembler();
    r.add({ ...base, text: first, message_number: 'M03A', block_id: '1' }, T0);
    r.add(
      { ...base, text: 'MIDDLE', message_number: 'M03B', block_id: '2' },
      T0 + 1,
    );
    const [m] = r.add(
      {
        ...base,
        text: first + 'OTHER'.repeat(10),
        message_number: 'M03C',
        block_id: '3',
        block_end: true,
      },
      T0 + 2,
    );
    // Over 220 characters but without the middle: appended, not a replacement.
    expect(m.text.startsWith(first + 'MIDDLE')).toBe(true);
    expect(m.parts).toBe(3);
  });

  test('a short held prefix never makes the next block a replacement', () => {
    const r = new MessageReassembler();
    r.add({ ...base, text: 'N', message_number: 'M04A', block_id: '1' }, T0);
    const [m] = r.add(
      {
        ...base,
        text: 'N42.1W071',
        message_number: 'M04B',
        block_id: '2',
        block_end: true,
      },
      T0 + 1,
    );
    expect(m.text).toBe('NN42.1W071');
  });

  test('numeric and padded block ids, tail and airframe id copies', () => {
    const r = new MessageReassembler();
    r.add(
      {
        label: 'H1',
        text: 'AAA',
        tail: 'N1',
        airframe_id: 7,
        message_number: 'M05',
        block_id: 2 as unknown as string,
      },
      T0,
    );
    // A copy from a station that only sends the tail.
    expect(
      r.add(
        {
          label: 'H1',
          text: 'AAA',
          tail: 'N1',
          message_number: 'M05',
          block_id: '2 ',
        },
        T0 + 1,
      ),
    ).toEqual([]);
    r.add(
      {
        label: 'H1',
        text: 'BBB',
        tail: 'n1',
        message_number: 'M05',
        block_id: '3',
      },
      T0 + 2,
    );
    const [m] = r.drain();
    expect(m.text).toBe('AAABBB');
    expect(m.block_ids).toEqual(['2', '3']);
  });

  test('at maxOpen the oldest message is handed on unfinished', () => {
    const r = new MessageReassembler({ maxOpen: 1 });
    r.add({ ...base, text: 'OLD', message_number: 'M06A', block_id: '1' }, T0);
    const out = r.add(
      {
        ...base,
        tail: 'N2',
        text: 'NEW',
        message_number: 'M07A',
        block_id: '1',
      },
      T0 + 1,
    );
    expect(out.map((m) => [m.text, m.complete])).toEqual([['OLD', false]]);
    const [m] = r.add(
      {
        ...base,
        tail: 'N2',
        text: '+MORE',
        message_number: 'M07B',
        block_id: '2',
        block_end: true,
      },
      T0 + 2,
    );
    expect(m.text).toBe('NEW+MORE');
    expect(m.complete).toBe(true);
  });

  test('a continuation right at the quiet limit still joins', () => {
    const v = vdl2Blocks(PWI);
    const r = new MessageReassembler();
    r.add(v[0], T0);
    expect(r.add(v[1], T0 + 20_000)).toEqual([]);
    r.add(v[2], T0 + 21_000);
    expect(r.drain()[0].text).toBe(PWI);
  });

  test('options must be positive', () => {
    expect(() => new MessageReassembler({ quietMs: 0 })).toThrow(RangeError);
    expect(() => new MessageReassembler({ maxOpen: -1 })).toThrow(RangeError);
  });
});

describe('reassembleMessages', () => {
  test('joins a stored list in time order, out-of-order input included', () => {
    const v = vdl2Blocks(PWI);
    const other: MessageBlock = {
      id: 1,
      label: '5Z',
      text: 'OS KJFK',
      tail: 'N9',
      timestamp: T0 + 2000,
    };
    const messages = reassembleMessages([v[2], other, v[0], v[1]]);
    expect(messages.map((m) => m.parts)).toEqual([3, 1]);
    expect(messages[0].text).toBe(PWI);
    expect(messages[1].text).toBe('OS KJFK');
  });

  test('a block without a timestamp takes the time of the block before it', () => {
    const v = vdl2Blocks(PWI);
    const messages = reassembleMessages([
      v[0],
      { ...v[1], timestamp: undefined },
      v[2],
    ]);
    expect(messages.map((m) => m.text)).toEqual([PWI]);
  });
});

describe('MessageReassembler second review', () => {
  const base = { label: 'H1', tail: 'N1' };

  test('a later block arriving before the first keeps the first block header', () => {
    const r = new MessageReassembler();
    const b = {
      ...base,
      text: '#M2BTAIL',
      message_number: 'M01B',
      block_id: '3',
      block_end: true,
    };
    const a = {
      ...base,
      text: '#M1BHEAD,',
      message_number: 'M01A',
      block_id: '2',
      block_end: false,
    };
    expect(r.add(b, T0)).toEqual([]);
    const [whole] = r.add(a, T0 + 1000);
    expect(whole.text).toBe('#M1BHEAD,TAIL');
    expect(whole.complete).toBe(true);
    expect(whole.head).toBe(a);
  });

  test('a copy that says it is the last block completes the message', () => {
    const [a, b] = acarsdecBlocks(PWI);
    const r = new MessageReassembler();
    r.add(a);
    r.add(b);
    // Station one heard B without block_end; station two's copy says it ends.
    const [whole] = r.add({ ...b, id: 9, block_end: true });
    expect(whole.complete).toBe(true);
    expect(whole.text).toBe(PWI.slice(0, 440));
  });

  test('a continuation after the quiet time starts over', () => {
    const v = vdl2Blocks(PWI);
    const r = new MessageReassembler({ quietMs: 20_000 });
    r.add(v[0], T0);
    const out = r.add(v[1], T0 + 60_000);
    expect(out).toHaveLength(1);
    expect(out[0].parts).toBe(1);
    expect(out[0].complete).toBe(false);
    expect(r.size).toBe(1);
  });

  test('maxParts 1 hands every block on alone', () => {
    const [a] = acarsdecBlocks(PWI);
    const r = new MessageReassembler({ maxParts: 1 });
    const out = r.add(a);
    expect(out).toHaveLength(1);
    expect(out[0].complete).toBe(false);
    expect(r.size).toBe(0);
  });
});
