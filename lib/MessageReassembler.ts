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
  /** Number of blocks joined (1 when the message was one block). */
  parts: number;
  /** Ids of the joined blocks, in order (blocks without an id are left out). */
  message_ids: (string | number)[];
  /** Block ids of the joined blocks, in order. */
  block_ids: string[];
  /**
   * True when the last block said it was the last. False when the message
   * was handed on because it went quiet, got too old or too long, or the
   * reassembler was drained.
   */
  complete: boolean;
}

export interface ReassemblerOptions {
  /** Hand a message on once no block arrived for this long. Default 20 s. */
  quietMs?: number;
  /** Hand a message on at the latest this long after its first block. Default 2 min. */
  maxAgeMs?: number;
  /** Hand a message on once it has this many blocks. Default 32. */
  maxParts?: number;
  /** Messages held at once; beyond that a new message is passed on alone. Default 50,000. */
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
  text: string;
  id?: string | number;
}

interface Held {
  head: MessageBlock;
  parts: Part[];
  /** Part letter of the last block, '' when the feed sends none. */
  letter: string;
  started: number;
  last: number;
  done: boolean;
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
 * // Every few seconds, and at the end:
 * for (const message of reassembler.flush()) decoder.decode(message);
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
      quietMs: positive(options.quietMs, DEFAULTS.quietMs),
      maxAgeMs: positive(options.maxAgeMs, DEFAULTS.maxAgeMs),
      maxParts: positive(options.maxParts, DEFAULTS.maxParts),
      maxOpen: positive(options.maxOpen, DEFAULTS.maxOpen),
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
    const out = this.flush(at);
    if (this.opts.labels && !this.opts.labels.has(block.label)) {
      out.push(single(block));
      return out;
    }
    const k = blockKey(block);
    if (!k) {
      out.push(single(block));
      return out;
    }
    const last = isLastBlock(block, k.letter);

    const held = this.open.get(k.key);
    if (held) {
      if (isWholeOf(held, block)) {
        // The decoder already joined the message (libacars-based decoders
        // and xng send each block as it comes, then the last block with the
        // whole text): it replaces the blocks held so far.
        for (const p of held.parts) p.text = '';
        held.parts.push({
          block: block.block_id as string,
          text: block.text,
          id: block.id,
        });
        held.last = at;
        if (k.letter) held.letter = k.letter;
        if (last !== false) {
          held.done = true;
          this.open.delete(k.key);
          out.push(build(held));
        }
        return out;
      }
      const verdict = this.continues(held, block, k.letter);
      if (verdict === 'duplicate') {
        held.last = at;
        return out;
      }
      if (verdict === 'next') {
        held.parts.push(continuation(held, block));
        held.last = at;
        if (k.letter) held.letter = k.letter;
        if (last === true) held.done = true;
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
      last === true ||
      (block.text ?? '').length > MAX_BLOCK_TEXT ||
      this.open.size >= this.opts.maxOpen
    ) {
      out.push(single(block));
      return out;
    }
    this.open.set(k.key, {
      head: block,
      parts: [
        {
          block: block.block_id as string,
          text: block.text ?? '',
          id: block.id,
        },
      ],
      letter: k.letter,
      started: at,
      last: at,
      done: false,
    });
    return out;
  }

  /** Returns the held messages that are due at `now` (epoch ms, default the clock). */
  flush(now: number = Date.now()): ReassembledMessage[] {
    const out: ReassembledMessage[] = [];
    for (const [key, held] of this.open) {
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

  /** Returns every held message, oldest first, and empties the reassembler. */
  drain(): ReassembledMessage[] {
    const out = [...this.open.values()]
      .sort((a, b) => a.started - b.started)
      .map(build);
    this.open.clear();
    return out;
  }

  private continues(
    held: Held,
    block: MessageBlock,
    letter: string,
  ): 'next' | 'duplicate' | 'other' {
    const blockId = block.block_id as string;
    const lastBlock = held.parts[held.parts.length - 1].block;
    // The next block first: ids wrap after 9, so a message longer than ten
    // blocks reuses the first block's id.
    let next = nextBlockId(lastBlock) === blockId;
    if (held.letter && letter) {
      // With part letters the letter decides: the next letter continues,
      // an earlier one is a copy, 'A' starts a new message.
      if (letter === nextLetter(held.letter)) return 'next';
      if (letter <= held.letter && letter !== 'A') return 'duplicate';
      if (letter === 'A' && held.parts[0].block === blockId) return 'duplicate';
      if (letter === 'A') return 'other';
      next = false;
    }
    if (next) return 'next';
    if (held.parts.some((p) => p.block === blockId)) return 'duplicate';
    return 'other';
  }
}

/**
 * Joins a list of blocks (for example a flight's stored messages) into whole
 * messages, ordered by their first block's time. Blocks are taken in time
 * order when they carry timestamps.
 */
export function reassembleMessages(
  blocks: MessageBlock[],
  options: ReassemblerOptions = {},
): ReassembledMessage[] {
  const timed = blocks.map((block, index) => ({
    block,
    index,
    at: toMillis(block.timestamp),
  }));
  timed.sort((a, b) =>
    a.at !== undefined && b.at !== undefined && a.at !== b.at
      ? a.at - b.at
      : a.index - b.index,
  );
  const reassembler = new MessageReassembler(options);
  const out: { message: ReassembledMessage; order: number }[] = [];
  let clock = 0;
  for (const { block, at } of timed) {
    clock = at ?? clock;
    for (const message of reassembler.add(block, clock)) {
      out.push({ message, order: out.length });
    }
  }
  for (const message of reassembler.drain()) {
    out.push({ message, order: out.length });
  }
  // Order by the first block's time; messages handed on later (a held head
  // returned after singles that came after it) go back to their place.
  const pos = new Map(timed.map((t, i) => [t.block, i]));
  return out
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

function nextLetter(l: string): string {
  return l >= 'A' && l < 'Z' ? String.fromCharCode(l.charCodeAt(0) + 1) : '';
}

function positive(v: number | undefined, d: number): number {
  return v !== undefined && Number.isFinite(v) && v > 0 ? v : d;
}

/** Key (label, airframe, 3-character message number) and the part letter. */
function blockKey(
  block: MessageBlock,
): { key: string; letter: string } | undefined {
  let mn = (block.message_number ?? '').trim().toUpperCase();
  const blockId = (block.block_id ?? '').trim();
  if (!mn || !blockId) return undefined;
  const airframe =
    block.airframe_id !== undefined &&
    block.airframe_id !== null &&
    block.airframe_id !== ''
      ? `#${block.airframe_id}`
      : (block.tail ?? '').trim().replace(/^\.+/, '').toUpperCase();
  if (!airframe) return undefined;
  let letter = '';
  if (mn.length === 4 && /[A-Z]$/.test(mn)) {
    letter = mn[3];
    mn = mn.slice(0, 3);
  } else {
    const seq = (block.message_number_seq ?? '').trim().toUpperCase();
    if (/^[A-Z]$/.test(seq)) letter = seq;
  }
  return { key: `${block.label}|${airframe}|${mn}`, letter };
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
 * Whether the block is the whole message: it starts with the held text and is
 * longer. A block alone can't be: every block after the first carries new text.
 */
function isWholeOf(held: Held, block: MessageBlock): boolean {
  const text = block.text ?? '';
  const sofar = held.parts.map((p) => p.text).join('');
  if (!sofar || text.length <= sofar.length) return false;
  if (text.startsWith(sofar)) return true;
  // Some blocks may have been missed: the first block's text is enough.
  const first = held.parts[0].text;
  return first.length >= 20 && text.startsWith(first);
}

// `- #M1B`, `#DFB`, `- #MD`: the sublabel header some blocks repeat.
const SUBLABEL_PREFIX = /^(?:- )?#[A-Z0-9]{2}B?/;

/** A continuation block's part, without a repeated `- #M1` style prefix. */
function continuation(held: Held, block: MessageBlock): Part {
  let text = block.text ?? '';
  const headPrefix = SUBLABEL_PREFIX.exec(held.head.text ?? '')?.[0];
  if (headPrefix && text.startsWith(headPrefix)) {
    text = text.slice(headPrefix.length);
  }
  return { block: block.block_id as string, text, id: block.id };
}

function single(block: MessageBlock): ReassembledMessage {
  return {
    label: block.label,
    sublabel: block.sublabel,
    text: block.text,
    head: block,
    parts: 1,
    message_ids: block.id !== undefined ? [block.id] : [],
    block_ids: block.block_id ? [block.block_id] : [],
    complete: true,
  };
}

function build(held: Held): ReassembledMessage {
  const { head, parts } = held;
  return {
    label: head.label,
    sublabel: head.sublabel,
    text: parts.map((p) => p.text).join(''),
    head,
    parts: parts.length,
    message_ids: parts.filter((p) => p.id !== undefined).map((p) => p.id!),
    block_ids: parts.map((p) => p.block),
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
