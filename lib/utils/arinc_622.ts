/**
 * ARINC 622 ATS application envelope.
 *
 * FANS-1/A and the character-oriented ATS applications (D-ATIS, AFN logon,
 * departure and oceanic clearances) travel inside ACARS text as
 *
 *   [/]<ground address>.<IMI><rest>
 *
 * - The ground address is 7 characters (4 on some uplinks).
 * - The IMI (imbedded message identifier) is three characters.
 * - Binary applications (CPDLC `AT1`/`CR1`/`CC1`/`DR1`, ADS-C `ADS`/`DIS`)
 *   follow the IMI with the 7-character aircraft registration as sent
 *   (left padded with `.`, so `.N123AB`, `..9HVJR`, or `B-16710` with no dot)
 *   and a hex payload whose last two bytes are the CRC.
 * - Character applications (`TI2`, `AFN`, `DC1`, `OC1`, `FS1`) follow the IMI
 *   with `/` and plain text ending in the CRC as four hex digits.
 *
 * The CRC is CRC-16/IBM-3740 (poly 0x1021, init 0xFFFF, not reflected) over
 * the IMI and everything after it, then inverted for the text applications
 * (CRC-16/GENIBUS). For binary applications the CRC bytes are appended to the
 * payload and the whole leaves the residue 0x1D0F, as libacars checks it.
 *
 * H1 messages may carry a sublabel prefix (`- #M1B`) and drop the leading `/`.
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
  /** Ground station address, 7 characters (4 on some uplinks). */
  groundAddress: string;
  imi: Arinc622Imi;
  /** Plain name of the application, e.g. `D-ATIS`. */
  application: string;
  /**
   * CRC as sent. Undefined for a character application whose last four
   * characters are not a matching CRC (a multi-block message cut short, or
   * damaged): they are left in the text.
   */
  crc?: number;
  /** True when the CRC matches. A binary payload is returned either way. */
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
}

export interface Arinc622Text extends Arinc622Base {
  kind: 'text';
  imi: Arinc622TextImi;
  /** Application text after `<IMI>/`, without the CRC. Line breaks as sent. */
  text: string;
}

export type Arinc622Message = Arinc622Binary | Arinc622Text;

const ENVELOPE_REGEX =
  /^((?:- ?#[A-Z0-9]{2}B?)?)\/?([A-Z0-9]{7}|[A-Z0-9]{4})\.(AT1|CR1|CC1|DR1|ADS|DIS|AFN|TI2|DC1|OC1|FS1)/;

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

const TEXT_CRC_REGEX = /([0-9A-F]{4})\s*$/;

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
    const normalized = body.replace(/\r?\n\t/g, '\r\n');
    if ((arinc622Crc(normalized) ^ 0xffff) === crc) {
      return { body, crc, crcOk: true };
    }
  }
  // A message cut short (only the first blocks of a multi-block message) has
  // no CRC, and its last four characters may still look like hex (`1017`).
  // Without a match they are kept as text.
  return { body: signed.replace(/\s+$/, ''), crcOk: false };
}

/**
 * Parses the ARINC 622 envelope. Returns undefined when the text is not an
 * ARINC 622 message (or a binary payload is not hex).
 */
export function parseArinc622(text: string): Arinc622Message | undefined {
  const match = text.match(ENVELOPE_REGEX);
  if (!match) {
    return undefined;
  }
  const prefix = match[1];
  const groundAddress = match[2];
  const imi = match[3] as Arinc622Imi;
  const signed = text.substring(match[0].length - 3);

  if ((ARINC_622_BINARY_IMIS as readonly string[]).includes(imi)) {
    // IMI(3) + registration(7) + payload hex including the 2 CRC bytes.
    const tail = signed.substring(3, 10);
    const hexMatch = signed.substring(10).match(/^[0-9A-Fa-f]*/);
    const hex = hexMatch ? hexMatch[0] : '';
    if (tail.length !== 7 || hex.length < 4) {
      return undefined;
    }
    const all = hexToBytes(hex.length % 2 ? hex.slice(0, -1) : hex);
    const crcOk =
      arinc622Crc(all, arinc622Crc(signed.substring(0, 10))) ===
      ARINC_622_CRC_RESIDUE;
    const bytes = all.slice(0, all.length - 2);
    return {
      kind: 'binary',
      prefix,
      groundAddress,
      imi: imi as Arinc622BinaryImi,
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
    groundAddress,
    imi: imi as Arinc622TextImi,
    application: IMI_NAMES[imi],
    text: body.substring(4),
    crc,
    crcOk,
  };
}
