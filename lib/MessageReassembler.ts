import { Message } from './DecoderPluginInterface';

/**
 * Multi-block message reassembly.
 *
 * A long ACARS downlink (an H1 maintenance page, a weather report, a flight
 * plan) is sent in several blocks of at most 220 characters, and every block
 * arrives as its own message. Only the first block carries the report's
 * header, so the decoder can't read the others alone. The reassembler joins
 * the blocks of one message back together so the decoder sees the whole
 * report.
 *
 * How the blocks of one message are numbered (production data, 2026-12-01):
 *
 *  - acarsdec and libacars-based decoders: a 4-character message number whose
 *    last letter steps by one per block (`D52B`, `D52C`, ...). The block id
 *    steps too, and `block_end` (or `more: false`) marks the last block.
 *  - dumpvdl2 and dumphfdl send the 3-character number (`D74`) and the letter
 *    separately (`msg_num_seq`). Feeds that drop the letter leave only the
 *    block id, which steps by one (downlinks 0-9, then 0 again). Their
 *    `block_end` has been unreliable, so it is only trusted with a part letter.
 *  - libacars-based decoders (acarsdec, dumpvdl2, dumphfdl) and xng join the
 *    blocks themselves when they hear them all: they send each block as it
 *    comes, then the last block with the whole text. That last block replaces
 *    the blocks held so far, so the text isn't doubled.
 *  - Blocks join end to end, with no overlap. About one in ten "fragments" is
 *    the same block heard by a second station; it has a block id the message
 *    already has and is dropped.
 *
 * Messages without a message number, tail or block id (SATCOM, Iridium, most
 * HFDL) can't be matched and are passed through as they are.
 */

/** One received block, as a feed or the Airframes API delivers it. */
export interface MessageBlock extends Message {
  /** Message id, kept in the result's `message_ids`. */
  id?: string | number;
  /** Registration. Used to key the message when `airframe_id` is missing. */
  tail?: string;
  /** Airframes airframe id. */
  airframe_id?: string | number;
  /** `M01A` (acarsdec) or `M01` (dumpvdl2, with `message_number_seq`). */
  message_number?: string;
  /** The part letter dumpvdl2/dumphfdl send separately (`msg_num_seq`). */
  message_number_seq?: string;
  /** ACARS block id: `0`-`9` on downlinks, letters on uplinks. */
  block_id?: string;
  /** True on the last block (acarsdec `end`, Airframes `block_end`). */
  block_end?: boolean;
  /** True when more blocks follow (libacars `more`). Wins over block_end. */
  more?: boolean;
  /** Receive time: a Date, an ISO string, epoch milliseconds or seconds. */
  timestamp?: Date | string | number;
}

/** A whole message: the first block with the text of every block. */
export interface ReassembledMessage extends Message {
  /** The first block, as received. */
  head: MessageBlock;
  /** Number of blocks whose text was joined (1 for one block, or a block that held the whole text). */
  parts: number;
  /**
   * Ids of every block of the message, in order, including blocks a
   * whole-text block replaced (blocks without an id are left out).
   */
  message_ids: (string | number)[];
  /** Block ids of every block of the message, in the same order. */
  block_ids: string[];
  /**
   * True when every block up to the one that said it was the last arrived,
   * a block carried the whole text, or the block was handed on alone (no
   * message number, tail or block id; longer than one block; or said it was
   * the only block). False when the message was handed on because it went
   * quiet, got too old or too long, made room for another, or the
   * reassembler was drained.
   */
  complete: boolean;
}

/** Options. An option left out takes its default; zero or a negative value throws. */
export interface ReassemblerOptions {
  /** Hand a message on once no block arrived for this long. Default 20 s. */
  quietMs?: number;
  /** Hand a message on at the latest this long after its first block. Default 2 min. */
  maxAgeMs?: number;
  /** Hand a message on once it has this many blocks. Default 32. */
  maxParts?: number;
  /** Messages held at once; beyond that the oldest is handed on unfinished. Default 50,000. */
  maxOpen?: number;
  /** Only hold these labels (others pass through). Default: every label. */
  labels?: string[];
}

/** The most text one ACARS block carries. */
const MAX_BLOCK_TEXT = 220;

const DEFAULTS = {
  quietMs: 20_000,
  maxAgeMs: 120_000,
  maxParts: 32,
  maxOpen: 50_000,
};

interface Part {
  block: string;
  /** Part letter ('' when the feed sends none). */
  letter: string;
  text: string;
  id?: string | number;
}

interface Held {
  head: MessageBlock;
  /** Parts in message order (by letter when the feed sends letters). */
  parts: Part[];
  /** Ids and block ids of blocks a whole-text block replaced. */
  replaced: Part[];
  /** Letter of the block that said it was the last, '' until one did. */
  endLetter: string;
  /** True once a block ended the message (or carried its whole text). */
  done: boolean;
  started: number;
  last: number;
}

/**
 * Joins the blocks of multi-block messages.
 *
 * ```ts
 * const decoder = new MessageDecoder();
 * const reassembler = new MessageReassembler();
 * for (const block of feed) {
 *   for (const message of reassembler.add(block)) decoder.decode(message);
 * }
 * // Every few seconds, on the same clock as the blocks, and at the end:
 * for (const message of reassembler.flush(feedClock)) decoder.decode(message);
 * for (const message of reassembler.drain()) decoder.decode(message);
 * ```
 *
 * `add` returns the messages that are ready: a block that can't be matched
 * (returned alone, `parts: 1`), or a message whose last block just arrived.
 * Other blocks are held until the message ends or goes quiet; `flush` returns
 * those that are due. Duplicate blocks return nothing.
 */
export class MessageReassembler {
  private readonly opts: typeof DEFAULTS & { labels?: Set<string> };
  private readonly open = new Map<string, Held>();

  constructor(options: ReassemblerOptions = {}) {
    this.opts = {
      quietMs: positive('quietMs', options.quietMs, DEFAULTS.quietMs),
      maxAgeMs: positive('maxAgeMs', options.maxAgeMs, DEFAULTS.maxAgeMs),
      maxParts: positive('maxParts', options.maxParts, DEFAULTS.maxParts),
      maxOpen: positive('maxOpen', options.maxOpen, DEFAULTS.maxOpen),
      labels: options.labels ? new Set(options.labels) : undefined,
    };
  }

  /** Number of messages being held. */
  get size(): number {
    return this.open.size;
  }

  /**
   * Offers a block. `now` (epoch ms) defaults to the block's timestamp, else
   * the clock. Returns the messages that are ready.
   */
  add(block: MessageBlock, now?: number): ReassembledMessage[] {
    const at = now ?? toMillis(block.timestamp) ?? Date.now();
    if (this.opts.labels && !this.opts.labels.has(block.label)) {
      return [...this.flush(at), single(block)];
    }
    const k = blockKey(block);
    if (!k) return [...this.flush(at), single(block)];

    // Other messages first; this block's own message is judged below, so a
    // continuation that arrives right at the quiet limit still joins it.
    const out = this.flushExcept(at, k.key);
    const text = String(block.text ?? '');
    const last = isLastBlock(block, k.letter);
    const part: Part = {
      block: k.blockId,
      letter: k.letter,
      text,
      id: block.id,
    };

    let held = this.open.get(k.key);
    if (
      held &&
      (at - held.started >= this.opts.maxAgeMs ||
        at - held.last > this.opts.quietMs)
    ) {
      this.open.delete(k.key);
      out.push(build(held));
      held = undefined;
    }
    if (held) {
      if (isWholeOf(held, text)) {
        // The decoder already joined the message (libacars-based decoders
        // and xng send each block as it comes, then the last block with the
        // whole text): it replaces the blocks held so far.
        held.replaced.push(...held.parts);
        held.parts = [part];
        held.last = Math.max(held.last, at);
        if (last !== false) {
          held.done = true;
          this.open.delete(k.key);
          out.push(build(held));
        }
        return out;
      }
      const verdict = continues(held, part);
      if (verdict !== 'other') {
        // Parts keep their text as received; headers of later blocks are
        // dropped when the message is built, once the order is known.
        if (verdict === 'next') held.parts.push(part);
        else if (verdict === 'insert') {
          insertByLetter(held.parts, part);
          if (held.parts[0] === part) held.head = block;
        }
        held.last = Math.max(held.last, at);
        // A copy of a block adds no text but may be the one that says it
        // is the last.
        if (last === true) {
          if (part.letter) held.endLetter = part.letter;
          else held.done = true;
        }
        if (held.endLetter && lettersComplete(held)) held.done = true;
        if (held.done || held.parts.length >= this.opts.maxParts) {
          this.open.delete(k.key);
          out.push(build(held));
        }
        return out;
      }
      // A new message under the same number: the held one is over.
      this.open.delete(k.key);
      out.push(build(held));
    }

    // A first block. When it says it's the only one, or is longer than one
    // block can be (already joined by the decoder), there is nothing to hold.
    if (
      (last === true && (!k.letter || k.letter === 'A')) ||
      text.length > MAX_BLOCK_TEXT
    ) {
      out.push(single(block));
      return out;
    }
    if (this.open.size >= this.opts.maxOpen) {
      // Give up on the oldest message rather than on this one.
      let oldestKey = '';
      let oldest: Held | undefined;
      for (const [key, h] of this.open) {
        if (!oldest || h.started < oldest.started) {
          oldest = h;
          oldestKey = key;
        }
      }
      if (oldest) {
        this.open.delete(oldestKey);
        out.push(build(oldest));
      }
    }
    const fresh: Held = {
      head: block,
      parts: [part],
      replaced: [],
      endLetter: last === true && k.letter ? k.letter : '',
      done: false,
      started: at,
      last: at,
    };
    if (this.opts.maxParts <= 1) {
      out.push(build(fresh));
      return out;
    }
    this.open.set(k.key, fresh);
    return out;
  }

  /**
   * Returns the held messages that are due at `now`: pass the same clock as
   * the blocks' timestamps (epoch ms; default the machine clock).
   */
  flush(now: number = Date.now()): ReassembledMessage[] {
    return this.flushExcept(now, undefined);
  }

  /** Returns every held message, oldest first, and empties the reassembler. */
  drain(): ReassembledMessage[] {
    const out = [...this.open.values()]
      .sort((a, b) => a.started - b.started)
      .map(build);
    this.open.clear();
    return out;
  }

  private flushExcept(
    now: number,
    except: string | undefined,
  ): ReassembledMessage[] {
    const out: ReassembledMessage[] = [];
    for (const [key, held] of this.open) {
      if (key === except) continue;
      if (
        now - held.last >= this.opts.quietMs ||
        now - held.started >= this.opts.maxAgeMs
      ) {
        this.open.delete(key);
        out.push(build(held));
      }
    }
    return out;
  }
}

/**
 * How a block relates to a held message: the next block, a block that fills
 * a gap ('insert', part letters only), a copy of a block already held, or
 * none of these (a new message under the same number).
 */
function continues(
  held: Held,
  part: Part,
): 'next' | 'insert' | 'duplicate' | 'other' {
  const lettered = part.letter !== '' && held.parts.every((p) => p.letter);
  if (lettered) {
    const same = held.parts.find((p) => p.letter === part.letter);
    // 'A' again on a block id the message doesn't have: a new message.
    if (
      same &&
      part.letter === 'A' &&
      !held.parts.some((p) => p.block === part.block)
    ) {
      return 'other';
    }
    if (same) {
      keepLonger(same, part);
      return 'duplicate';
    }
    const lastLetter = held.parts[held.parts.length - 1].letter;
    return part.letter > lastLetter ? 'next' : 'insert';
  }
  // No part letters: the block id steps by one (0-9, then 0 again).
  const lastBlock = held.parts[held.parts.length - 1].block;
  if (nextBlockId(lastBlock) === part.block) return 'next';
  const same = held.parts.find((p) => p.block === part.block);
  if (same) {
    keepLonger(same, part);
    return 'duplicate';
  }
  return 'other';
}

/** Of two copies of a block, keeps the longer text (the one with its header). */
function keepLonger(kept: Part, copy: Part): void {
  if (copy.text.length > kept.text.length) kept.text = copy.text;
}

function insertByLetter(parts: Part[], part: Part): void {
  const i = parts.findIndex((p) => p.letter > part.letter);
  if (i < 0) parts.push(part);
  else parts.splice(i, 0, part);
}

/** Every letter from A to the end letter is held. */
function lettersComplete(held: Held): boolean {
  const end = held.endLetter.charCodeAt(0);
  const have = new Set(held.parts.map((p) => p.letter));
  for (let c = 'A'.charCodeAt(0); c <= end; c++) {
    if (!have.has(String.fromCharCode(c))) return false;
  }
  return true;
}

/**
 * Joins a list of blocks (for example a flight's stored messages) into whole
 * messages, ordered by their first block's time. A block without a timestamp
 * takes the time of the block before it in the list.
 */
export function reassembleMessages(
  blocks: MessageBlock[],
  options: ReassemblerOptions = {},
): ReassembledMessage[] {
  const known = blocks.map((b) => toMillis(b.timestamp));
  let clock = known.find((t) => t !== undefined) ?? 0;
  const timed = blocks.map((block, index) => {
    clock = known[index] ?? clock;
    return { block, index, at: clock };
  });
  timed.sort((a, b) => a.at - b.at || a.index - b.index);
  const reassembler = new MessageReassembler(options);
  const out: ReassembledMessage[] = [];
  for (const { block, at } of timed) out.push(...reassembler.add(block, at));
  out.push(...reassembler.drain());
  // Order by the first block's place; a held message comes back after
  // blocks that arrived later.
  const pos = new Map(timed.map((t, i) => [t.block, i]));
  return out
    .map((message, order) => ({ message, order }))
    .sort(
      (a, b) =>
        (pos.get(a.message.head) ?? 0) - (pos.get(b.message.head) ?? 0) ||
        a.order - b.order,
    )
    .map((o) => o.message);
}

/** The block id after `b`: downlinks run 0-9 and wrap, uplinks step through letters. */
export function nextBlockId(b: string): string {
  if (b.length !== 1) return '';
  const c = b.charCodeAt(0);
  if (b === '9') return '0';
  if ((b >= '0' && b < '9') || (b >= 'A' && b < 'Z') || (b >= 'a' && b < 'z')) {
    return String.fromCharCode(c + 1);
  }
  return '';
}

function positive(name: string, v: number | undefined, d: number): number {
  if (v === undefined) return d;
  if (!Number.isFinite(v) || v <= 0) {
    throw new RangeError(`${name} must be a positive number`);
  }
  return v;
}

/**
 * Key (label, aircraft, 3-character message number), the block id and the
 * part letter. The aircraft is the registration when the block has one (so a
 * copy from a station that only sends the tail still matches), else the
 * Airframes airframe id.
 */
function blockKey(
  block: MessageBlock,
): { key: string; blockId: string; letter: string } | undefined {
  let mn = String(block.message_number ?? '')
    .trim()
    .toUpperCase();
  const blockId = String(block.block_id ?? '').trim();
  if (!mn || !blockId) return undefined;
  const tail = String(block.tail ?? '')
    .trim()
    .replace(/^\.+/, '')
    .toUpperCase();
  const airframeId = String(block.airframe_id ?? '').trim();
  const aircraft = tail || (airframeId ? `#${airframeId}` : '');
  if (!aircraft) return undefined;
  let letter = '';
  if (mn.length === 4 && /[A-Z]$/.test(mn)) {
    letter = mn[3];
    mn = mn.slice(0, 3);
  } else {
    const seq = String(block.message_number_seq ?? '')
      .trim()
      .toUpperCase();
    if (/^[A-Z]$/.test(seq)) letter = seq;
  }
  return { key: `${block.label}|${aircraft}|${mn}`, blockId, letter };
}

/**
 * Whether the block says it is the last one: `more` when present, else
 * `block_end`, which is only trusted when the feed sends part letters.
 * Undefined when it can't be told.
 */
function isLastBlock(block: MessageBlock, letter: string): boolean | undefined {
  if (typeof block.more === 'boolean') return !block.more;
  if (letter && typeof block.block_end === 'boolean') return block.block_end;
  return undefined;
}

/**
 * Whether the text is the whole message, joined by the decoder: longer than
 * one block can be, and holding every held block's text in order.
 */
function isWholeOf(held: Held, text: string): boolean {
  if (text.length <= MAX_BLOCK_TEXT) return false;
  let from = 0;
  const texts = partTexts(held);
  for (let n = 0; n < texts.length; n++) {
    const t = texts[n];
    if (!t) continue;
    const i = text.indexOf(t, from);
    if (i < 0 || (n === 0 && i !== 0)) return false;
    from = i + t.length;
  }
  return from > 0;
}

/** The parts' texts in message order: the first as received, later ones without their header. */
function partTexts(held: Held): string[] {
  return held.parts.map((p, i) =>
    i === 0 ? p.text : stripMarker(held, p.text),
  );
}

// The sublabel header a later block may start with: `- #M2B`, `#M2B`,
// `-#DFB`, `#DFB`.
const CONTINUATION_MARKER = /^(?:- ?)?#[A-Z0-9]{2}B/;
const HEAD_MARKER = /^(?:- ?)?#[A-Z0-9]{2}B?/;

/** A later block's text without its sublabel header. */
function stripMarker(held: Held, text: string): string {
  const own = CONTINUATION_MARKER.exec(text)?.[0];
  if (own) return text.slice(own.length);
  const head = HEAD_MARKER.exec(held.head.text ?? '')?.[0];
  return head && text.startsWith(head) ? text.slice(head.length) : text;
}

/** A block handed on alone: as far as can be told, the whole message. */
function single(block: MessageBlock): ReassembledMessage {
  const blockId = String(block.block_id ?? '').trim();
  return {
    label: block.label,
    sublabel: block.sublabel,
    text: block.text,
    head: block,
    parts: 1,
    message_ids: block.id !== undefined ? [block.id] : [],
    block_ids: blockId ? [blockId] : [],
    complete: true,
  };
}

function build(held: Held): ReassembledMessage {
  const { head, parts, replaced } = held;
  const all = [...replaced, ...parts];
  return {
    label: head.label,
    sublabel: head.sublabel,
    text: partTexts(held).join(''),
    head,
    parts: parts.length,
    message_ids: all.filter((p) => p.id !== undefined).map((p) => p.id!),
    block_ids: all.map((p) => p.block),
    complete: held.done,
  };
}

function toMillis(t: Date | string | number | undefined): number | undefined {
  if (t === undefined || t === null || t === '') return undefined;
  if (t instanceof Date) {
    const ms = t.getTime();
    return Number.isNaN(ms) ? undefined : ms;
  }
  if (typeof t === 'number') {
    if (!Number.isFinite(t)) return undefined;
    return t < 1e12 ? t * 1000 : t; // seconds or milliseconds
  }
  // Airframes timestamps without a zone are UTC.
  const s = /[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? undefined : ms;
}
