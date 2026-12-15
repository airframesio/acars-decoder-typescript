/**
 * ARINC 622 ATS application envelope.
 *
 * FANS-1/A and the character-oriented ATS applications (D-ATIS, AFN logon,
 * departure and oceanic clearances) travel inside ACARS text as
 *
 *   [/]<ground address>.<IMI><rest>
 *
 * - On H1 a sublabel comes first: `#M1B` on downlinks (`#M2B` for the next
 *   block), `- #M1` or `- #M1B` on uplinks. The 10-character message number
 *   and flight ID may precede it (C-Band usually strips them first), and an
 *   MFI naming the application's own label may follow (`#M1B/B6 `).
 * - The ground address is 7 characters (4 on some uplinks).
 * - The IMI (imbedded message identifier) is three characters.
 * - Binary applications (CPDLC `AT1`/`CR1`/`CC1`/`DR1`, ADS-C `ADS`/`DIS`)
 *   follow the IMI with the 7-character aircraft registration as sent
 *   (left padded with `.`, so `.N123AB`, `..9HVJR`, or `B-16710` with no dot)
 *   and a hex payload whose last two bytes are the CRC.
 * - Character applications (`TI2`, `AFN`, `DC1`, `OC1`, `FS1`) follow the IMI
 *   with `/` and plain text ending in the CRC as four hex digits.
 *
 * The CRC on the wire is CRC-16/GENIBUS over the IMI and everything after it,
 * for both kinds: CRC-16/IBM-3740 (poly 0x1021, init 0xFFFF, not reflected,
 * no final xor; `arinc622Crc`, check value 0x29B1 for "123456789") xored with
 * 0xFFFF. Text applications send it as four hex digits. Binary applications
 * append its two bytes to the payload; running `arinc622Crc` over IMI,
 * registration, payload and those two bytes then ends at the GENIBUS residue
 * 0x1D0F (libacars `LA_CRC_ARINC_GOOD`, also what xng checks).
 */

/** Binary (bit-oriented) applications: payload is hex. */
export const ARINC_622_BINARY_IMIS = [
  'AT1',
  'CR1',
  'CC1',
  'DR1',
  'ADS',
  'DIS',
] as const;

/** Character-oriented applications: payload is text. */
export const ARINC_622_TEXT_IMIS = ['AFN', 'TI2', 'DC1', 'OC1', 'FS1'] as const;

export type Arinc622BinaryImi = (typeof ARINC_622_BINARY_IMIS)[number];
export type Arinc622TextImi = (typeof ARINC_622_TEXT_IMIS)[number];
export type Arinc622Imi = Arinc622BinaryImi | Arinc622TextImi;

const IMI_NAMES: Record<Arinc622Imi, string> = {
  AT1: 'CPDLC',
  CR1: 'CPDLC Connect Request',
  CC1: 'CPDLC Connect Confirm',
  DR1: 'CPDLC Disconnect Request',
  ADS: 'ADS-C',
  DIS: 'ADS-C Disconnect',
  AFN: 'ATS Facilities Notification',
  TI2: 'D-ATIS',
  DC1: 'Departure Clearance',
  OC1: 'Oceanic Clearance',
  FS1: 'Flight System Message',
};

interface Arinc622Base {
  /** Text before the envelope, e.g. an H1 sublabel prefix `- #M1B`. Empty when none. */
  prefix: string;
  /**
   * The MFI after an H1 sublabel: the label the application would use on its
   * own (`BA`/`AA` CPDLC, `B6`/`A6` ADS-C, `A0` AFN), e.g. `/BA ` in
   * `#M1B/BA USADCXA.AT1...`. Absent when not sent.
   */
  mfi?: string;
  /** Ground station address, 7 characters (4 on some uplinks). */
  groundAddress: string;
  imi: Arinc622Imi;
  /** Plain name of the application, e.g. `D-ATIS`. */
  application: string;
  /** True when the CRC matches. The message is returned either way. */
  crcOk: boolean;
}

export interface Arinc622Binary extends Arinc622Base {
  kind: 'binary';
  imi: Arinc622BinaryImi;
  /** Aircraft registration field as sent (7 characters, e.g. `.N123AB`). */
  tail: string;
  /** Payload without the CRC, upper case hex. */
  payloadHex: string;
  /** Payload without the CRC. */
  bytes: Uint8Array;
  /** The last two payload bytes as sent (the CRC; see crcOk). */
  crc: number;
}

export interface Arinc622Text extends Arinc622Base {
  kind: 'text';
  imi: Arinc622TextImi;
  /**
   * Application text after `<IMI>/`, without the CRC when it matched. Line
   * breaks are as sent, except that JAERO's `\n\t` is given back as the `\r\n`
   * the CRC was computed over when that is what made it match.
   */
  text: string;
  /**
   * The last four hex digits as a number, when the text ends in four hex
   * digits. When they are not a matching CRC (crcOk false: damaged, or a
   * multi-block message cut short whose text happens to end in hex, like
   * `QNH 1017`) they are left in the text.
   */
  crc?: number;
}

export type Arinc622Message = Arinc622Binary | Arinc622Text;

const ALL_IMIS: readonly string[] = [
  ...ARINC_622_BINARY_IMIS,
  ...ARINC_622_TEXT_IMIS,
];

function isBinaryImi(imi: string): imi is Arinc622BinaryImi {
  return (ARINC_622_BINARY_IMIS as readonly string[]).includes(imi);
}

// Sublabel: `#M1B` on downlinks (the B is required there, as in libacars, so
// `#M1BPOS...` ARINC 702 reports never match), `- #M1` / `- #M1B` / `- #MD`
// on uplinks. A downlink sublabel may still carry the 10-character message
// number and flight ID in front (`F44AUP0024#M1B`), as may an uplink one.
// After a sublabel, an MFI (the application's own label, e.g. `/BA ` or
// `/A6 `) may follow.
const ENVELOPE_REGEX = new RegExp(
  '^(?:(?<prefix>(?:[A-Z0-9]{10})?(?:#[A-Z0-9]{2}B|- ?#[A-Z0-9]{2}B?))(?:\\/(?<mfi>[A-Z0-9]{2}) )?)?' +
    '\\/?(?<ground>[A-Z0-9]{7}|[A-Z0-9]{4})\\.(?<imi>' +
    ALL_IMIS.join('|') +
    ')',
);

const CRC_TABLE: Uint16Array = (() => {
  const table = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    table[i] = crc;
  }
  return table;
})();

/** CRC-16/IBM-3740 (poly 0x1021, init 0xFFFF, not reflected, no final xor). */
export function arinc622Crc(
  data: Uint8Array | string,
  init: number = 0xffff,
): number {
  let crc = init;
  const len = data.length;
  for (let i = 0; i < len; i++) {
    const byte = typeof data === 'string' ? data.charCodeAt(i) & 0xff : data[i];
    crc = ((crc << 8) & 0xffff) ^ CRC_TABLE[((crc >> 8) ^ byte) & 0xff];
  }
  return crc;
}

/** Valid data followed by its CRC leaves this residue. */
export const ARINC_622_CRC_RESIDUE = 0x1d0f;

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return out;
}

const TEXT_CRC_REGEX = /([0-9A-Fa-f]{4})\s*$/;

/**
 * Checks the CRC of a character application. `signed` is the IMI and
 * everything after it, CRC included. Some decoders (JAERO) rewrite the line
 * breaks to `\n\t`; the CRC was computed over `\r\n`, so that form is tried
 * too.
 */
function textCrc(signed: string): {
  body: string;
  crc?: number;
  crcOk: boolean;
} {
  const match = signed.match(TEXT_CRC_REGEX);
  if (!match || match.index === undefined) {
    return { body: signed.replace(/\s+$/, ''), crcOk: false };
  }
  const crc = parseInt(match[1], 16);
  const body = signed.substring(0, match.index);
  if ((arinc622Crc(body) ^ 0xffff) === crc) {
    return { body, crc, crcOk: true };
  }
  if (body.includes('\n\t')) {
    // Return the bytes the CRC covered, so text and crcOk agree.
    const normalized = body.replace(/\r?\n\t/g, '\r\n');
    if ((arinc622Crc(normalized) ^ 0xffff) === crc) {
      return { body: normalized, crc, crcOk: true };
    }
  }
  // A message cut short (only the first blocks of a multi-block message) has
  // no CRC, and its last four characters may still look like hex (`1017`).
  // Without a match they are kept as text, and reported as the candidate.
  return { body: signed.replace(/\s+$/, ''), crc, crcOk: false };
}

/**
 * Parses the ARINC 622 envelope. Returns undefined when the text is not an
 * ARINC 622 message (or a binary payload is not hex).
 */
export function parseArinc622(text: string): Arinc622Message | undefined {
  // Some ADS-C downlinks retain the nine- or ten-character ACARS message/flight
  // prefix before the slash. It is outside the signed ARINC 622 envelope.
  const numbered = text.match(
    /^((?:[A-Z]?\d{2}[A-Z])[A-Z0-9]{6})(\/[A-Z0-9]{7}\.(?:ADS|DIS)[\s\S]*)$/,
  );
  if (numbered) {
    const envelope = parseArinc622(numbered[2]);
    return envelope
      ? { ...envelope, prefix: numbered[1] + envelope.prefix }
      : undefined;
  }
  const match = text.match(ENVELOPE_REGEX);
  if (!match) {
    return undefined;
  }
  const groups = match.groups ?? {};
  const prefix = groups.prefix ?? '';
  const mfi = groups.mfi;
  const groundAddress = groups.ground;
  const imi = groups.imi as Arinc622Imi;
  const signed = text.substring(match[0].length - 3);

  if (isBinaryImi(imi)) {
    // IMI(3) + registration(7) + payload hex including the 2 CRC bytes.
    const tail = signed.substring(3, 10);
    const hexMatch = signed.substring(10).match(/^([0-9A-Fa-f]*)(\s*)$/);
    // Anything but trailing whitespace after the hex (a wrapped line, junk)
    // would make the last two bytes read before it look like the CRC.
    if (!hexMatch || tail.length !== 7 || hexMatch[1].length < 4) {
      return undefined;
    }
    // An odd trailing nibble is dropped, as libacars and xng do.
    const hex = hexMatch[1];
    const all = hexToBytes(hex.length % 2 ? hex.slice(0, -1) : hex);
    const crcOk =
      arinc622Crc(all, arinc622Crc(signed.substring(0, 10))) ===
      ARINC_622_CRC_RESIDUE;
    const bytes = all.slice(0, all.length - 2);
    return {
      kind: 'binary',
      prefix,
      ...(mfi ? { mfi } : {}),
      groundAddress,
      imi,
      application: IMI_NAMES[imi],
      tail,
      payloadHex: Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase(),
      bytes,
      crc: (all[all.length - 2] << 8) | all[all.length - 1],
      crcOk,
    };
  }

  // Character application: `<IMI>/text<CRC>`.
  if (signed[3] !== '/') {
    return undefined;
  }
  const { body, crc, crcOk } = textCrc(signed);
  return {
    kind: 'text',
    prefix,
    ...(mfi ? { mfi } : {}),
    groundAddress,
    imi: imi as Arinc622TextImi,
    application: IMI_NAMES[imi],
    text: body.substring(4),
    crc,
    crcOk,
  };
}

/**
 * A character application sent without the `/<ground address>.` in front
 * (`TI2/024MCI AA09B`, D-ATIS requests on label B9). The CRC covers the IMI
 * and what follows, so it can still be checked; only a good CRC is
 * accepted. The ground address is empty. Only D-ATIS (TI2) has been seen
 * this way.
 */
export function parseArinc622Bare(text: string): Arinc622Text | undefined {
  const imi = text.substring(0, 3);
  if (text[3] !== '/' || imi !== 'TI2') {
    return undefined;
  }
  const { body, crc, crcOk } = textCrc(text);
  if (!crcOk) {
    return undefined;
  }
  return {
    kind: 'text',
    prefix: '',
    groundAddress: '',
    imi: imi as Arinc622TextImi,
    application: IMI_NAMES[imi as Arinc622TextImi],
    text: body.substring(4),
    crc,
    crcOk,
  };
}
