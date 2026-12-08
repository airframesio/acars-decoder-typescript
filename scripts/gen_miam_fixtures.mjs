#!/usr/bin/env node
// Builds lib/utils/testdata/miam-fixtures.json: label MA (MIAM, ARINC 841)
// single transfer frames around hand-written, anonymized ACARS texts.
// xng (crates/xng-acars/tests/fixtures) and microservice-event-digger
// (pkg/miam/testdata) test the same file; copy it there after a change.
//
//   node scripts/gen_miam_fixtures.mjs > lib/utils/testdata/miam-fixtures.json
//
// Frame layout as libacars (MIT) documents it: `T`, body pad, header pad,
// base85 header, `|`, base85 body. v1 data header: version/type, 24-bit PDU
// length (header + body bytes), 7-char registration, message number and
// ack option, compression/encoding/app type, app id, CRC-32 (ARINC 665) of
// the uncompressed body. v2: version/type, message number, compression/app type, app id, CRC-16 (CCITT).
import pako from 'pako';

const enc = new TextEncoder();

function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) {
    crc ^= b << 24;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
    }
    crc >>>= 0;
  }
  return ~crc >>> 0;
}

function crc16(buf) {
  let crc = 0xffff;
  for (const b of buf) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    }
    crc &= 0xffff;
  }
  return crc;
}

/** base85 ('!' = 0, no 'z'); returns the text and the zero bytes added. */
function b85(bytes) {
  const pad = (4 - (bytes.length % 4)) % 4;
  const b = new Uint8Array(bytes.length + pad);
  b.set(bytes);
  let out = '';
  for (let i = 0; i < b.length; i += 4) {
    let v = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const g = [];
    for (let k = 0; k < 5; k++) {
      g.unshift(String.fromCharCode(0x21 + (v % 85)));
      v = Math.floor(v / 85);
    }
    out += g.join('');
  }
  return { text: out, pad };
}

const APP_TYPE = { 2: 0, 4: 1, 6: 2 };

function frame({
  version = 1,
  tail = '',
  msgNum,
  appId,
  text,
  deflate = false,
  badCrc = false,
  keepBodyChars,
}) {
  const data = enc.encode(text);
  const body = deflate ? pako.deflateRaw(data) : data;
  let crc = version === 1 ? crc32(data) : crc16(data);
  if (badCrc) crc = (crc ^ 0x5a5a) >>> 0;
  const comp = deflate ? 1 : 0;
  const appType = APP_TYPE[appId.length];
  const h = [];
  if (version === 1) {
    h.push(0x01, 0, 0, 0, ...enc.encode(tail.padEnd(7, ' ').substring(0, 7)));
  } else {
    h.push(0x02);
  }
  h.push((msgNum << 1) | 1);
  h.push((comp >> 2) & 0x01, ((comp & 0x3) << 6) | appType);
  h.push(...enc.encode(appId));
  if (version === 1) {
    h.push((crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff);
    const len = h.length + body.length;
    h[1] = (len >> 16) & 0xff;
    h[2] = (len >> 8) & 0xff;
    h[3] = len & 0xff;
  } else {
    h.push((crc >> 8) & 0xff, crc & 0xff);
  }
  const hdr = b85(Uint8Array.from(h));
  const bdy = b85(body);
  let bodyText = bdy.text;
  let bpad = bdy.pad;
  if (keepBodyChars !== undefined) {
    // Received cut short: the rest of the frame never arrived.
    // The padding count stays as sent: it describes the whole body.
    bodyText = bodyText.substring(0, keepBodyChars);
  }
  return {
    text: `T${bpad}${hdr.pad}${hdr.text}|${bodyText}`,
    crc,
    pduLen: h.length + body.length,
  };
}

const REP216 =
  'A350,000123,1,1,TB000000/REP216,81,01;H01,216,81,01,2060,03728,.N500ZZ,3,0,08,12,26,05,58,41,010/H02,---------,----------,S0385,S0685,CDAU041024/H03,FAILURE: TOO MUCH WASTE IN LEFT HAND TANK/A01,0,XXXXX,00600,X,1,0,1,011,011,1,1/:';
const REP081 =
  'A350,000456,1,1,TB000000/REP081,01,01;A06/NX,KMCO LFPG/0,7,+143400,-259100,0626300,4100,-570,246,109,X,3,4,0,0,51,48,87,47,88/:';
const REP081_CPA =
  'A350,000022,1,1,TB000000/REP081,01,01;A06/NX,VHHH KORD/0,7,+082100,+428100,0626300,3300,-370,257,046,X,3,3,0,0,51,48,78,88,87/:';
const REP002 =
  'A350,000789,1,1,TB000000/REP002,02,04;H01,002,02,04,5000,00931,.D-AZZZ,3,0,08,12,26,05,58,06,080/H02,KJFK EDDM,DLH400  ,S0385,S0685,A1ACC11003/H03,Stable Frame/A10,08,12,26,03,28,29,+54044,-029095,+085,33,22332,044,003,12,0,1,1,0,0,3,X,X,X,X,X,X,X,X,X,X,X,X,X,X,X/A11,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0/:';
const LABEL80 =
  '3D01 RMPSRV 0812/02 LEMD/MMUN .EC-ZZZ\r\n/LAV Y/CAB Y/MEDA N/SEC N/WAS N/WAT N/FUEL N';

const FREE_TEXT =
  'GOOD MORNING PLEASE ADVISE THE STATION THAT WE NEED ONE WHEELCHAIR ON ARRIVAL AND A CATERING TOP UP FOR THE RETURN SECTOR THANK YOU VERY MUCH';
const SLASH_TEXT =
  'REQ/ONE WHEELCHAIR ON ARRIVAL/CATERING TOP UP FOR THE RETURN SECTOR/PLEASE CONFIRM WITH THE STATION BEFORE LANDING/THANK YOU VERY MUCH CREW';

const cases = [];
function add(name, note, opts, expected) {
  const f = frame(opts);
  cases.push({ name, note, text: f.text, expected: { ...expected, crc: f.crc } });
}

add(
  'v1_deflate_a350_rep216',
  'A350 ACMS report 216 (H03 trigger) behind sublabel DF, deflated, complete.',
  { tail: '.N500ZZ', msgNum: 103, appId: 'H1DF', text: REP216, deflate: true },
  { decoded: true, version: 1, msg_num: 103, compressed: true, crc_ok: true, complete: true, tail: 'N500ZZ', label: 'H1', sublabel: 'DF', inner_text: REP216 },
);
add(
  'v1_plain_a350_rep081',
  'A350 ACMS report 081 (A06/NX block), sent without compression.',
  { tail: '.F-HZZA', msgNum: 24, appId: 'H1DF', text: REP081 },
  { decoded: true, version: 1, msg_num: 24, compressed: false, crc_ok: true, complete: true, tail: 'F-HZZA', label: 'H1', sublabel: 'DF', inner_text: REP081 },
);
add(
  'v1_plain_two_dot_tail',
  'Registration field padded with two dots (`..B-LZZ`).',
  { tail: '..B-LZZ', msgNum: 52, appId: 'H1DF', text: REP081_CPA },
  { decoded: true, version: 1, msg_num: 52, compressed: false, crc_ok: true, complete: true, tail: 'B-LZZ', label: 'H1', sublabel: 'DF', inner_text: REP081_CPA },
);
{
  // Cut mid-stream: the deflate output up to the cut is still good, but the
  // CRC cannot be checked and the last field may be cut.
  const full = frame({ tail: '.D-AZZZ', msgNum: 38, appId: 'H1DF', text: REP002, deflate: true });
  const keep = 152;
  const f = frame({ tail: '.D-AZZZ', msgNum: 38, appId: 'H1DF', text: REP002, deflate: true, keepBodyChars: keep });
  // what inflating the cut stream gives
  const body = f.text.substring(f.text.indexOf('|') + 1);
  const partial = inflatePartialB85(body);
  cases.push({
    name: 'v1_deflate_truncated',
    note: 'Frame received cut short (base85 cut mid-group): PDU length larger than received, no CRC check, inner text is the inflated part.',
    text: f.text,
    expected: { decoded: true, version: 1, msg_num: 38, compressed: true, crc_ok: false, complete: false, tail: 'D-AZZZ', label: 'H1', sublabel: 'DF', inner_text: partial, crc: full.crc },
  });
}
function addCut(name, note, opts, keep, expected) {
  const full = frame(opts);
  const f = frame({ ...opts, keepBodyChars: keep });
  const partial = inflatePartialB85(f.text.substring(f.text.indexOf('|') + 1));
  cases.push({
    name,
    note,
    text: f.text,
    expected: { ...expected, inner_text: partial, crc: full.crc },
  });
}
addCut(
  'v1_deflate_truncated_no_slash',
  'Cut frame whose inflated text has no `/` yet: nothing to decode.',
  { tail: '.N500ZZ', msgNum: 7, appId: 'H1DF', text: FREE_TEXT, deflate: true },
  60,
  { decoded: true, version: 1, msg_num: 7, compressed: true, crc_ok: false, complete: false, tail: 'N500ZZ', label: 'H1', sublabel: 'DF' },
);
addCut(
  'v1_deflate_truncated_undecoded',
  'Cut frame on a label nothing decodes (free text with slashes).',
  { tail: '.N500ZZ', msgNum: 8, appId: 'Q9', text: SLASH_TEXT, deflate: true },
  70,
  { decoded: true, version: 1, msg_num: 8, compressed: true, crc_ok: false, complete: false, tail: 'N500ZZ', label: 'Q9' },
);
add(
  'v2_plain_label80',
  'v2 data PDU (CRC-16, no registration) carrying a label 80 message (2-char app id).',
  { version: 2, msgNum: 5, appId: '80', text: LABEL80 },
  { decoded: true, version: 2, msg_num: 5, compressed: false, crc_ok: true, complete: true, label: '80', inner_text: LABEL80 },
);
add(
  'v1_bad_crc',
  'Body intact but the CRC does not match: the inner text is not trusted.',
  { tail: '.N500ZZ', msgNum: 104, appId: 'H1DF', text: REP216, deflate: true, badCrc: true },
  { decoded: true, version: 1, msg_num: 104, compressed: true, crc_ok: false, complete: true, tail: 'N500ZZ', label: 'H1', sublabel: 'DF', inner_text: REP216 },
);
cases.push({
  name: 'continuation_block',
  note: 'A later block of a multi-block MIAM message received without its head: not a frame.',
  text: "bcbj$iu+_Cf.Ra>8PX(('6$)QBs@5W7eEFm/O!'Wa&iC_YACJBgI+OH6(oC\"TSN&",
  expected: { decoded: false },
});

process.stdout.write(
  JSON.stringify(
    {
      description:
        'Label MA (MIAM) single transfer frames around anonymized ACARS texts; generated by acars-decoder-typescript scripts/gen_miam_fixtures.mjs. Shared with xng and microservice-event-digger.',
      cases,
    },
    null,
    2,
  ) + '\n',
);

function inflatePartialB85(s) {
  // Adobe rule for a short last group: pad with 'u', keep n-1 bytes.
  const out = [];
  for (let i = 0; i < s.length; i += 5) {
    const g = s.substring(i, i + 5);
    const n = g.length;
    if (n < 2) break;
    const p = g.padEnd(5, 'u');
    let v = 0;
    for (const c of p) v = v * 85 + (c.charCodeAt(0) - 0x21);
    const bytes = [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
    out.push(...bytes.slice(0, n === 5 ? 4 : n - 1));
  }
  const chunks = [];
  const inf = new pako.Inflate({ raw: true });
  inf.onData = (c) => chunks.push(Buffer.from(c));
  inf.push(Uint8Array.from(out), 2);
  return Buffer.concat(chunks).toString('latin1');
}
