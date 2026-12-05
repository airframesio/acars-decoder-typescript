/**
 * Southwest Airlines (SWA) compressed ACARS bodies, labels 37 (downlink) and 40 (uplink).
 *
 * Each body is written in one of nine substitution tables, picked by a two-digit code 01-09:
 *   label 37: <code><5-char type, in that table>\n<body in that table>
 *   label 40: <TYPE>,<code><body in that table>   (the type name is in clear)
 *
 * The tables are the SWA set in aoc_cipher_tables.ts, decoded by aoc_cipher.ts: the code is the
 * two-digit header those messages use, with a step of 0, and label 40 reads the tables
 * backwards, as uplinks there do. A few characters outside the set are literals; anything else
 * is printed as UNREAD.
 */
import { AOC_CIPHER_UNREAD } from './aoc_cipher_tables';
import { decodeAocCipherText } from './aoc_cipher';

/** Printed for a raw character no table or literal covers (usually a reception error). */
export const SWA_UNREAD = AOC_CIPHER_UNREAD;

const CODE_RE = /^0[1-9]$/;

/** A decoded body: the type name and the text, with line breaks as '|'. */
export interface SwaDecoded {
  type: string;
  text: string;
}

function plain(kind: 'downlink' | 'uplink', code: string, body: string) {
  return decodeAocCipherText('SWA', kind, Number(code[1]), body).text;
}

/** Decode a label 37 body, or return undefined if it is not in the SWA layout. */
export function decodeSwaLabel37(body: string): SwaDecoded | undefined {
  const b = body.replace(/\r/g, '');
  const code = b.substring(0, 2);
  if (!CODE_RE.test(code)) return undefined;
  let nl = b.indexOf('\n');
  // TAR02 ends its header with the field separator instead of a line break.
  if (nl !== 7 && b.length > 7 && plain('downlink', code, b[7]) === ',') nl = 7;
  // The header line is the code and the type, 7 characters (a few carry one more). Longer first
  // lines are other airlines' text, such as a DDHHMM stamp that starts with 01-09.
  if (nl < 0 || nl > 8) return undefined;
  const type = plain('downlink', code, b.substring(2, Math.min(nl, 7)));
  return {
    type,
    text: plain('downlink', code, b.substring(nl + 1)).replace(/\n/g, '|'),
  };
}

/** Decode a label 40 body, or return undefined if it is not in the SWA layout. */
export function decodeSwaLabel40(body: string): SwaDecoded | undefined {
  const b = body.replace(/\r/g, '');
  if (b.startsWith('POS01,')) {
    // Not compressed: `POS01,Y,05` turns position reporting on, every 05 minutes.
    return { type: 'POS01', text: b.trim() };
  }
  const code = b[5] === ',' ? b.substring(6, 8) : '';
  if (code === '00') {
    // Table code 00 is plain text (seen on GEN01 PDC acknowledgements).
    return {
      type: b.substring(0, 5),
      text: b.substring(8).replace(/\n/g, '|'),
    };
  }
  if (!CODE_RE.test(code)) return undefined;
  return {
    type: b.substring(0, 5),
    text: plain('uplink', code, b.substring(8)).replace(/\n/g, '|'),
  };
}

/**
 * Type names seen from Southwest aircraft in a year of airframes traffic. Another airline's label
 * 37 text can decode to a name of the same shape (TRF04, YYY41), so only these are decoded.
 */
const SWA_TYPES: Record<'37' | '40', Set<string>> = {
  '37': new Set([
    'ADV01',
    'CLB02',
    'DIV02',
    'DVC01',
    'ETA03',
    'FCM01',
    'FCR03',
    'FFD01',
    'FHD04',
    'FLI01',
    'FTD02',
    'GAM02',
    'GSR02',
    'HGD03',
    'HLD01',
    'INN03',
    'INR04',
    'MXR03',
    'OFF02',
    'OFP01',
    'ONN02',
    'OUT03',
    'PFR03',
    'PFR04',
    'PJS01',
    'PNS01',
    'POS01',
    'POS02',
    'PRM01',
    'RRR01',
    'RTG03',
    'RTG04',
    'RTG05',
    'TAR02',
    'TDM01',
    'TOD03',
    'TRB02',
    'TXI02',
    'VXR02',
  ]),
  '40': new Set([
    'ASR01',
    'DVP01',
    'FTX01',
    'GAR03',
    'GEN01',
    'PIC01',
    'POS01',
    'WFC01',
  ]),
};

/** True for a type name Southwest sends on that label (POS01, FTX01). */
export function isSwaType(type: string, label: '37' | '40'): boolean {
  return SWA_TYPES[label].has(type);
}
