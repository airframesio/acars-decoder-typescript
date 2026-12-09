/**
 * LZMA decoder for the "alone" format (13-byte header: properties,
 * dictionary size, unpacked size), as MIAM compression 2 carries it. Pure
 * TypeScript, no dependencies.
 */

class Truncated extends Error {}

const N_STATES = 12;
const POS_BITS_MAX = 4;
const END_POS_MODEL = 14;
const FULL_DISTANCES = 128;
const ALIGN_BITS = 4;

/** Most bytes a stream may unpack to; message bodies are a few kilobytes. */
export const LZMA_MAX_OUTPUT = 1 << 20;

/**
 * Decompresses LZMA-alone data. `complete` is false when the input stops before the stream ends, or the
 * stream ends before the size its header gives; `data` then holds what was decoded so far. Throws on data
 * that is not LZMA, and on a stream that would unpack to more than `maxOutput` bytes.
 */
export function lzmaAlone(
  src: Uint8Array,
  maxOutput: number = LZMA_MAX_OUTPUT,
): {
  data: Uint8Array;
  complete: boolean;
} {
  if (src.length < 13) throw new Error('short header');
  let d = src[0];
  if (d >= 9 * 5 * 5) throw new Error('bad properties');
  const lc = d % 9;
  d = Math.floor(d / 9);
  const lp = d % 5;
  const pb = Math.floor(d / 5);
  const dictSize = Math.max(
    (src[1] | (src[2] << 8) | (src[3] << 16) | (src[4] << 24)) >>> 0,
    1 << 12,
  );
  let sizeKnown = false;
  let unpack = 0;
  for (let i = 0; i < 8; i++) if (src[5 + i] !== 0xff) sizeKnown = true;
  if (sizeKnown) {
    if (src[11] || src[12] || src[10] > 0x1f) throw new Error('size too large');
    for (let i = 7; i >= 0; i--) unpack = unpack * 256 + src[5 + i];
    if (unpack > maxOutput) throw new Error('size too large');
  }

  let pos = 13;
  const next = (): number => {
    if (pos >= src.length) throw new Truncated();
    return src[pos++];
  };
  const out: number[] = [];
  try {
    if (next() !== 0) throw new Error('bad stream start');
    let range = 0xffffffff;
    let code = 0;
    for (let i = 0; i < 4; i++) code = ((code << 8) | next()) >>> 0;
    if (code === range) throw new Error('bad stream start');

    const norm = () => {
      if (range < 0x1000000) {
        range = (range << 8) >>> 0;
        code = ((code << 8) | next()) >>> 0;
      }
    };
    const bit = (p: Uint16Array, i: number): number => {
      const v = p[i];
      const bound = (range >>> 11) * v;
      let b: number;
      if (code < bound) {
        p[i] = v + ((2048 - v) >> 5);
        range = bound >>> 0;
        b = 0;
      } else {
        p[i] = v - (v >> 5);
        code = (code - bound) >>> 0;
        range = (range - bound) >>> 0;
        b = 1;
      }
      norm();
      return b;
    };
    const direct = (n: number): number => {
      let r = 0;
      for (; n > 0; n--) {
        range = range >>> 1;
        let t = 0;
        if (code >= range) {
          code = (code - range) >>> 0;
          t = 1;
        }
        norm();
        r = r * 2 + t;
      }
      return r;
    };
    const probs = (n: number) => new Uint16Array(n).fill(1024);
    const tree = (p: Uint16Array, off: number, bits: number): number => {
      let m = 1;
      for (let i = 0; i < bits; i++) m = (m << 1) + bit(p, off + m);
      return m - (1 << bits);
    };
    const rtree = (p: Uint16Array, off: number, bits: number): number => {
      let m = 1,
        s = 0;
      for (let i = 0; i < bits; i++) {
        const b = bit(p, off + m);
        m = (m << 1) + b;
        s |= b << i;
      }
      return s;
    };
    const lenCoder = () => ({
      choice: probs(2),
      low: probs(16 << 3),
      mid: probs(16 << 3),
      high: probs(256),
    });
    const lenDecode = (c: ReturnType<typeof lenCoder>, ps: number): number => {
      if (!bit(c.choice, 0)) return tree(c.low, ps << 3, 3);
      if (!bit(c.choice, 1)) return 8 + tree(c.mid, ps << 3, 3);
      return 16 + tree(c.high, 0, 8);
    };

    const lit = probs(0x300 << (lc + lp));
    const isMatch = probs(N_STATES << POS_BITS_MAX);
    const isRep = probs(N_STATES),
      isRepG0 = probs(N_STATES),
      isRepG1 = probs(N_STATES),
      isRepG2 = probs(N_STATES);
    const isRep0Long = probs(N_STATES << POS_BITS_MAX);
    const posSlot = probs(4 << 6);
    const posDec = probs(1 + FULL_DISTANCES - END_POS_MODEL);
    const align = probs(1 << ALIGN_BITS);
    const lenC = lenCoder(),
      repLenC = lenCoder();

    let state = 0,
      rep0 = 0,
      rep1 = 0,
      rep2 = 0,
      rep3 = 0;
    const pbMask = (1 << pb) - 1,
      lpMask = (1 << lp) - 1;
    const back = (dist: number) => out[out.length - dist - 1];
    const put = (b: number) => {
      if (out.length >= maxOutput) throw new Error('output too large');
      out.push(b);
    };

    for (;;) {
      if (sizeKnown && out.length >= unpack) break;
      const ps = out.length & pbMask;
      if (!bit(isMatch, (state << POS_BITS_MAX) + ps)) {
        const prev = out.length ? out[out.length - 1] : 0;
        const base =
          0x300 * (((out.length & lpMask) << lc) + (prev >> (8 - lc)));
        let sym = 1;
        if (state >= 7) {
          let mb = back(rep0);
          do {
            const m = (mb >> 7) & 1;
            mb <<= 1;
            const b = bit(lit, base + ((1 + m) << 8) + sym);
            sym = (sym << 1) | b;
            if (m !== b) break;
          } while (sym < 0x100);
        }
        while (sym < 0x100) sym = (sym << 1) | bit(lit, base + sym);
        put(sym - 0x100);
        state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
        continue;
      }
      let len: number;
      if (bit(isRep, state)) {
        if (!out.length) throw new Error('rep at start');
        if (!bit(isRepG0, state)) {
          if (!bit(isRep0Long, (state << POS_BITS_MAX) + ps)) {
            state = state < 7 ? 9 : 11;
            put(back(rep0));
            continue;
          }
        } else {
          let dist: number;
          if (!bit(isRepG1, state)) dist = rep1;
          else {
            if (!bit(isRepG2, state)) dist = rep2;
            else {
              dist = rep3;
              rep3 = rep2;
            }
            rep2 = rep1;
          }
          rep1 = rep0;
          rep0 = dist;
        }
        len = lenDecode(repLenC, ps);
        state = state < 7 ? 8 : 11;
      } else {
        rep3 = rep2;
        rep2 = rep1;
        rep1 = rep0;
        len = lenDecode(lenC, ps);
        state = state < 7 ? 7 : 10;
        const ls = len < 3 ? len : 3;
        const slot = tree(posSlot, ls << 6, 6);
        if (slot < 4) rep0 = slot;
        else {
          const nb = (slot >> 1) - 1;
          let dist = (2 | (slot & 1)) * 2 ** nb;
          if (slot < END_POS_MODEL) dist += rtree(posDec, dist - slot, nb);
          else
            dist += direct(nb - ALIGN_BITS) * 16 + rtree(align, 0, ALIGN_BITS);
          rep0 = dist;
        }
        if (rep0 === 0xffffffff) {
          // end marker: the stream is whole only if it gave the declared size
          return {
            data: Uint8Array.from(out),
            complete: !sizeKnown || out.length === unpack,
          };
        }
        if (rep0 >= dictSize || rep0 >= out.length)
          throw new Error('bad distance');
      }
      len += 2;
      for (let i = 0; i < len && !(sizeKnown && out.length >= unpack); i++)
        put(back(rep0));
    }
    return { data: Uint8Array.from(out), complete: true };
  } catch (e) {
    if (e instanceof Truncated)
      return { data: Uint8Array.from(out), complete: false };
    throw e;
  }
}
