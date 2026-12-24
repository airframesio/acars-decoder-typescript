import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  dmuAirItems,
  dmuCodeItems,
  DmuMassUnit,
  parseDmuC0,
  parseDmuC1,
  parseDmuCe,
} from '../utils/airbus_dmu';
import {
  DmuUnits,
  dmuRepUnits,
  dmuReportTitle,
  readDmuBody,
  DmuSource,
} from '../utils/airbus_dmu_reports';
import {
  apuFromTables,
  isHhmmss,
  MaintenanceParameter,
  MaintenanceReport,
  monthNumber,
  parseAirbusTables,
  reportLines,
  utcEpoch,
} from '../utils/maintenance';
import {
  isUnreadableButIntactCc,
  parseCcFields,
  repairSplitCc,
} from '../utils/acms_cc';
import { ResultFormatter } from '../utils/result_formatter';
import { reportItems } from './Label_H1_Maintenance';

// A320,016354,1,1,TB000000/REP021,00,00,4/<body>
// Aircraft type, report serial, part, parts, a fixed TB field, then the
// report number and three fields whose meaning is not known (kept in
// `remaining`). Later parts of a
// multi-part report carry no REP block. A350 reports end the REP block with
// `;` and carry H01/H02 blocks instead of CC:
//   A350,000354,1,1,TB000000/REP035,01,02;H01,035,01,02,4000,00066,.F-HREV,3,0,08,12,19,06,58,42,071/H02,KSFO LFPO,FBU711  ,...
// A380 reports put the serial right after the type and separate blocks with
// `;`, the header blocks in fixed width:
//   A380000064,1,1,TB000000;REP520,44;H0152044500300014.D-AIMK10301126152938080;
//   H02KSFO EDDMDLH459    S0586S0685A1ACC11C02;H03OIQ Consumption Exceedance Engine 3   ;...
// H01: report, counter, 9 digits, `.`, the tail, 2 digits, DDMMYYhhmmss and
// 3 digits. H02: 19 columns of route (`DEPT ARRV`) and flight (10, padded),
// or 19 dashes before they are entered, then the ACMS software. H03: what triggered the report, often blank.
// REP511 (takeoff path) has no H blocks: `02P010346OMDB GMMNN25262E055355...`.
// Parameter (`PRM`) and mode (`MODA`) messages carry no REP block.
const A380_HEADER =
  /^(A38\d)(\d{6}),(\d),(\d),([A-Z0-9]{8});(?:REP(\d{3}),(\d\d);)?/;
const A380_H01 =
  /^H01(\d{3})(\d\d)(\d{9})\.(.+?)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d{3})$/;

const HEADER =
  /^(A3[0-9A-Z]{2}),(\d{6}),(\d),(\d),([A-Z0-9]{8})\/(?:REP(\d{3}),(\d\d),(\d\d)(?:,(\d)\/|;))?/;

/**
 * Plugins whose formats appear as Airbus ACMS bodies. Other plugins that
 * happen to accept a body (wildcards such as C-Band, ARINC 702 or Loadsheet)
 * are not used: the CC block is read instead.
 */
const INNER_PLUGINS = new Set(['label-h1-76401', 'label-h1-wx02']);

/**
 * Bodies of the wrapped form (below) are also read by the maintenance
 * plugin (Delta 239 reports).
 */
const WRAPPED_INNER_PLUGINS = new Set([
  'label-h1-76401',
  'label-h1-maintenance',
]);

// Wrapped form: a line of digits, then `R<report>/<type><report>,<part>,<parts>`:
//   239025602001010156059\r\nR39/A33039,1,1\r\n239N820NW386 ...
//   001014800301010734166\r\nR01/A33001,1,1\r\nC1,F-UJCS ,26NOV30,...
// `A33` is the A330 and the report number is repeated. The digit line is
// not decoded (kept in remaining). Qantas, Lufthansa and China Eastern send
// the same reports without the digit line (`R86/A33086,1,1`).
// Lines may end CR LF, LF CR, LF or a bare CR (as reportLines splits them).
const NL = '(?:\\r\\n|\\n\\r|\\n|\\r)';
const WRAPPED = new RegExp(
  `^(?:#[A-Z]{3})?(?:(\\d{12,30})${NL}(?:${NL})?)?R(\\d\\d)\\/(A3\\d)(\\d{3}),(\\d),(\\d)[ \\t]*${NL}`,
);

// Qantas A330 APU usage report (R86) as a table:
//   ACID    FLT NO   TIME     DATE    FROM TO   FLT CNT SW VER
//   .VH-XQA QFA99    05:59:09 26DEC08 YMML WSSS 290     C00010
//   TAT   ASN   ACYC  APU USAGE
//   20.8  1234  16000 22042:43:55
// DATE is YYMMMDD. ASN is the APU serial, ACYC its cycles and APU USAGE its
// hours:minutes:seconds since new (about 1.35 hours a cycle). FLT CNT and
// SW VER are not read.
const QANTAS_APU_IDENT =
  /ACID\s+FLT NO\s+TIME\s+DATE\s+FROM\s+TO\s+FLT CNT\s+SW VER\s+\.?([A-Z0-9-]{3,8})\s+([A-Z0-9]{2,8})\s+(\d\d):(\d\d):(\d\d)\s+(\d\d)([A-Z]{3})(\d\d)\s+([A-Z]{4})\s+([A-Z]{4})\s+(\d+)\s+(\S+)/;
const QANTAS_APU_VALUES =
  /TAT\s+ASN\s+ACYC\s+APU USAGE\s+(-?\d+(?:\.\d+)?)\s+([A-Z0-9]+)\s+(\d+)(?:\s+(\d+):(\d\d):(\d\d))?/;

// Slashed form (American, United, Delta, JetBlue, Aer Lingus):
//   A01/A32001,1,1/CCN112US,NOV30,231533,KSAT,KPHX,2252/C106,...
// The report number, then the aircraft type (A320, A319, A321) with the
// report number again, part and parts. `A02` and the `C1TRP` weather
// reports (`A38`, `A39`) are read by their own plugins.
const SLASHED = /^A(\d\d)\/(A3\d[0-9A-Z])(\d\d),(\d),(\d)\//;

const TYPES = [
  'A318',
  'A319',
  'A320',
  'A321',
  'A330',
  'A332',
  'A333',
  'A338',
  'A339',
  'A340',
  'A343',
  'A346',
  'A350',
  'A359',
  'A35K',
  'A380',
  'A388',
];

/** Length of a transport block that was cut, in characters (Airbus ACMS). */
const FIRST_BLOCK_LENGTH = 206;
/** Same block with the 4-character `#DFB` prefix. */
const FIRST_BLOCK_LENGTH_DFB = 210;

/**
 * Whether the transport block limit cut this H1 ACMS message.
 *
 * A complete report ends with `/` or `:`. A message ending in a line break is
 * complete too, except when its length is exactly the first-block size: the
 * block limit then falls right after a line break (REP048 cuts observed).
 * Any other ending that is not `/` or `:` is a cut.
 *
 * @param raw - Full message text as received, before any station prefix is
 *   removed (the block sizes are measured on that text). Must be a string;
 *   may be empty (an empty message counts as cut).
 * @returns `true` when the message was cut by the transport block limit.
 */
export function isTransportCut(raw: string): boolean {
  if (/[/:]\s*$/.test(raw)) return false;
  if (!/\n$/.test(raw)) return true;
  if (raw.length === FIRST_BLOCK_LENGTH) return true;
  return raw.length === FIRST_BLOCK_LENGTH_DFB && raw.startsWith('#DFB');
}

/**
 * Airbus ACMS/AIDS reports (A320 family, A330, A350, A380) sent on H1.
 *
 * The header gives the aircraft type, report number and part. When the body
 * is a format another plugin reads (WX02 and TRP weather, 76401 positions,
 * ...) that plugin decodes it; otherwise the `CC` block gives the tail, date,
 * time, route and flight number, and a report title in the body
 * (`APU USAGE REPORT <230>`, `HYDRAULIC,REPORT`) names the report. APU
 * usage and start reports give the APU run (hours, cycles, start and stop,
 * fuel burn). The bodies of the standard A318-A321 reports (engine, APU, load
 * and ECS reports) are read with their layouts into `maintenance.parameters`
 * (`lib/utils/airbus_dmu_reports.ts`); other engine and system data is left
 * undecoded.
 */
export class Label_H1_Airbus_ACMS extends DecoderPlugin {
  name = 'label-h1-airbus-acms';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: [
        ...TYPES.map((t) => `${t},`),
        // A380 serials follow the type without a comma (`A380000064,`).
        ...'0123456789'.split('').map((d) => `A38${d}`),
        // the wrapped form starts with its digit line
        ...'0123456789'.split(''),
        '#DFB',
        '#CFB',
        ...Array.from(
          { length: 100 },
          (_, i) => `A${String(i).padStart(2, '0')}/`,
        ),
        // wrapped A330 reports sent without their digit line
        ...Array.from(
          { length: 100 },
          (_, i) => `R${String(i).padStart(2, '0')}/A3`,
        ),
        // ground-station prefix (`/QUKAXBA HFDPWCR.…`): stripped in decode()
        // before parsing; non-ACMS slash messages fail here and fall through
        // to the other plugins
        '/',
      ],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'Airbus ACMS Report');
    const rawText = message.text;
    // a leading ground-station prefix `/QUKAXBA HFDPWCR.` is transport, not
    // content: strip it for parsing, keep it visible in `remaining`
    const stationPrefix = /^\/[A-Z0-9]{5,8} [A-Z0-9]{5,8}\./.exec(rawText)?.[0];
    if (stationPrefix)
      message = { ...message, text: rawText.substring(stationPrefix.length) };
    // a complete report ends with `/` or `:`; otherwise its last part was cut
    // by the transport block limit
    const cut = isTransportCut(rawText);
    const a380 = A380_HEADER.exec(message.text);
    if (a380) {
      const a380Result = this.decodeA380(result, message.text, a380);
      if (stationPrefix)
        ResultFormatter.unknown(a380Result, stationPrefix, '/');
      return a380Result;
    }
    let h: (string | undefined)[] | null = HEADER.exec(message.text);
    let inner_plugins = INNER_PLUGINS;
    const s = h ? null : SLASHED.exec(message.text);
    if (
      s &&
      s[1] === s[3] &&
      /^\r?\n?C[C1][.A-Z0-9-]/.test(message.text.substring(s[0].length)) &&
      !message.text
        .substring(s[0].length)
        .replace(/^\r?\n/, '')
        .startsWith('C1TRP')
    ) {
      // Same groups as HEADER; no serial or TB field.
      h = [
        s[0],
        s[2],
        undefined,
        s[4],
        s[5],
        undefined,
        `0${s[1]}`,
        undefined,
        undefined,
      ];
    }
    if (!h) {
      const w = WRAPPED.exec(message.text);
      if (!w || Number(w[2]) !== Number(w[4]) % 100) {
        return this.failUnknown(result, message.text, options);
      }
      // Same groups as HEADER: type, serial, part, parts, TB field,
      // report, two counters, one more field. The digit line takes the TB
      // field's place in remaining.
      h = [
        w[0],
        `${w[3]}0`,
        undefined,
        w[5],
        w[6],
        w[1],
        w[4],
        undefined,
        undefined,
      ];
      inner_plugins = WRAPPED_INNER_PLUGINS;
    }
    const report: MaintenanceReport = {
      family: 'airbus_acms',
      ...(h[6] ? { report: `REP${h[6]}` } : {}),
      ...(h[2] ? { serial: h[2] } : {}),
      aircraft_type: h[1]!,
      part: Number(h[3]),
      parts: Number(h[4]),
    };
    // The TB field and the REP block counters are not named fields yet.
    const headerRest = [h[5], h[7], h[8], h[9]]
      .filter((v) => v !== undefined)
      .join(',');
    let body = message.text.substring(h[0]!.length);
    // A wrapped report sent behind a sublabel (`#DFB`) repeats it where
    // blocks were joined (`C1,F-#DFBUJCS ,...`): remove the copies.
    const sublabel = /^#[A-Z]{3}/.exec(message.text);
    if (sublabel) body = body.split(sublabel[0]).join('');
    // Slashed headers may be followed by a line break before the block.
    if (s && h[0] === s[0]) body = body.replace(/^\r?\n/, '');
    // Some airframes send the registration dash as `/` (`CCEI/DEI,…`): rejoin
    // the split CC on the segment immediately after the bare prefix, accepted
    // only when the joined fields validate (strict six-field shape; cut-aware
    // prefix when the continuation itself was cut)
    let ccTruncated: string | undefined;
    let ccMalformed = false;
    {
      const parts = body.split('/');
      // the CC block is the first body segment (slashed form), or the one
      // right after the REP block (modern form); a bare CC-looking segment
      // further down is just a body line and must not trigger the repair
      const at = parts[0]?.startsWith('REP') ? 1 : 0;
      const bare = at < parts.length && /^CC[^,/]*$/.test(parts[at]) ? at : -1;
      if (bare >= 0 && bare + 1 < parts.length) {
        const continuationIsCut =
          cut && parts.slice(bare + 2).every((p) => p === '');
        const repair = repairSplitCc(
          parts[bare],
          parts[bare + 1],
          continuationIsCut,
        );
        if (repair) {
          parts.splice(bare, 2, repair.section);
          body = parts.join('/');
          ccTruncated = repair.truncatedLastValue;
        } else {
          // unrepaired bare CC prefix: malformed when it holds neither a
          // registration nor a date (e.g. `CCEI` left over from a failed join)
          // (REP051 has a line of its own named `CC`, followed by numbers:
          // `CC/ 28.50/ 28.50/`)
          const cc = parseCcFields([parts[bare].substring(2)]);
          const number = h[6] ?? /^REP(\d{3})/.exec(parts[0])?.[1];
          const isRep051Line =
            number === '051' &&
            parts[bare] === 'CC' &&
            /^ *\d+\.\d+ *$/.test(parts[bare + 1]);
          ccMalformed = !isRep051Line && !cc.registration && !cc.date;
        }
      }
    }
    // A few reports repeat the REP block at the start of the body; a bare
    // one gives the report number when the header has none.
    const bareRep = /^REP(\d{3})\//.exec(body);
    if (bareRep) {
      body = body.substring(bareRep[0].length);
      if (!h[6]) {
        h[6] = bareRep[1];
        report.report = `REP${bareRep[1]}`;
      }
    }

    const inner = this.decodeBody(message, body, options, inner_plugins);
    if (inner) {
      report.name = h[6] ? `Airbus ACMS Report ${h[6]}` : undefined;
      result.decoder.name = `${this.name}-${inner.decoder.name}`;
      result.formatted.description = inner.formatted.description;
      reportItems(result, report);
      result.raw = { ...result.raw, ...inner.raw, maintenance: report };
      result.formatted.items.push(...inner.formatted.items);
      result.remaining = { text: headerRest };
      if (inner.remaining.text) {
        ResultFormatter.unknown(result, inner.remaining.text, '/');
      }
      if (stationPrefix) ResultFormatter.unknown(result, stationPrefix, '/');
      // The TB field and the counters stay in remaining, so this is never
      // more than partial.
      this.setDecodeLevel(result, true, 'partial');
      return result;
    }

    // A318-A321 reports: the standard report numbers have known layouts.
    const narrowBody = /^A3(?:1[89]|2[01])$/.test(h[1]!);
    const title =
      /([A-Z][A-Z ]*[A-Z])\s*<(\d{2,3})>/.exec(body) ??
      /^([A-Z]+),REPORT,/.exec(body);
    if (title) {
      const name = title[1].includes('REPORT')
        ? title[1]
        : `${title[1]} REPORT`;
      report.name = titleCase(name);
    } else if (h[6]) {
      // standard reports are 001-027; REP101, REP701 and the like are the airline's own
      report.name =
        (narrowBody &&
          /^0\d\d$/.test(h[6]) &&
          dmuReportTitle(h[6].substring(1))) ||
        `Airbus ACMS Report ${h[6]}`;
    } else {
      report.name = `Airbus ACMS Report (part ${h[3]} of ${h[4]})`;
    }

    const a350 = this.a350Blocks(result, report, body);
    if (a350) {
      reportItems(result, report);
      ResultFormatter.unknown(result, headerRest, '/');
      if (a350.unread.length) {
        ResultFormatter.unknown(result, a350.unread.join(','), '/');
      }
      if (a350.rest) ResultFormatter.unknown(result, a350.rest, '/');
      if (stationPrefix) ResultFormatter.unknown(result, stationPrefix, '/');
      this.setDecodeLevel(result, true, 'partial');
      return result;
    }

    const qantas = this.qantasApu(result, report, body);
    if (qantas !== undefined) {
      body = qantas;
      reportItems(result, report);
      ResultFormatter.unknown(result, headerRest, '/');
      if (body) ResultFormatter.unknown(result, body, '/');
      if (stationPrefix) ResultFormatter.unknown(result, stationPrefix, '/');
      this.setDecodeLevel(result, true, 'partial');
      return result;
    }

    // the message's last part, before header lines are taken out of the body
    const lastPart = body.split('/').pop();
    const header = this.headerBlock(result, body);
    // a damaged CC block (no registration, no date, not just masked) is malformed:
    // reject the whole report rather than publish fields from an unreadable
    // flight line
    if (header?.malformed || ccMalformed)
      return this.failUnknown(result, rawText, options);
    if (header?.table !== undefined) {
      body = this.readTables(report, body, header.table, title?.[0]);
    }
    if (header?.section !== undefined) {
      body = this.dropSection(body, header.section);
    }
    const dmu = this.readDmuLines(result, body, h[6], dmuRepUnits(h[9]).mass);
    body = dmu.body;
    let bodyUnread: string[] = [];
    if (narrowBody && !title && h[6] && /^0\d\d$/.test(h[6])) {
      // the gross weight shows the mass unit; the REP block's unit code is the fallback
      const units = dmuRepUnits(h[9]);
      if (dmu.unit) units.mass = dmu.unit;
      const read = this.readBody(
        body,
        h[6].substring(1),
        dmu.engine,
        units,
        cut,
        lastPart,
        { variant: h[7], software: dmu.software },
      );
      body = read.body;
      bodyUnread = read.unread;
      if (read.parameters.length) report.parameters = read.parameters;
      // a cut report is flagged; a cut CC block keeps its last value aside
      if (cut) {
        ResultFormatter.raw(
          result,
          'report_truncated',
          'TRUNCATED',
          'Report Truncated',
          'yes',
          true,
        );
        if (ccTruncated !== undefined)
          ResultFormatter.raw(
            result,
            'truncated_last_value',
            'TRUNC',
            'Last value (possibly cut mid-field)',
            ccTruncated,
          );
      }
    }
    reportItems(result, report);
    if (stationPrefix) ResultFormatter.unknown(result, stationPrefix, '/');
    ResultFormatter.unknown(result, headerRest, '/');
    if (header?.unread.length) {
      ResultFormatter.unknown(result, header.unread.join(','), '/');
    }
    if (dmu.unread.length) ResultFormatter.unknownArr(result, dmu.unread, '/');
    if (bodyUnread.length) ResultFormatter.unknownArr(result, bodyUnread, '/');
    if (body) ResultFormatter.unknown(result, body, '/');
    this.setDecodeLevel(result, true, 'partial');
    return result;
  }

  private decodeA380(
    result: DecodeResult,
    text: string,
    h: RegExpExecArray,
  ): DecodeResult {
    const report: MaintenanceReport = {
      family: 'airbus_acms',
      ...(h[6] ? { report: `REP${h[6]}` } : {}),
      serial: h[2],
      aircraft_type: h[1],
      part: Number(h[3]),
      parts: Number(h[4]),
    };
    // The TB field and the REP counter are not named fields yet.
    const unread = [h[5], ...(h[7] ? [h[7]] : [])];
    const blocks = text.substring(h[0].length).split(';');
    const rest: string[] = [];
    let trigger = '';
    for (const block of blocks) {
      const h01 = A380_H01.exec(block);
      if (h01) {
        const ts = utcEpoch(
          Number(h01[8]),
          Number(h01[7]),
          Number(h01[6]),
          Number(h01[9]),
          Number(h01[10]),
          Number(h01[11]),
        );
        const tail = h01[4].trim();
        if (/^[A-Z0-9-]{3,8}$/.test(tail)) ResultFormatter.tail(result, tail);
        else unread.push(tail);
        // The REP number and counter again, then digits not read.
        unread.push(h01[1], h01[2], h01[3], h01[5]);
        if (!isNaN(ts)) ResultFormatter.timestamp(result, ts);
        else unread.push(h01.slice(6, 12).join(''));
        unread.push(h01[12]);
        continue;
      }
      if (block.startsWith('H02') && block.length >= 22) {
        const field = block.substring(3, 22);
        const route = /^([A-Z]{4}) ([A-Z]{4})$/.exec(field.substring(0, 9));
        const flight = field.substring(9).trim();
        if (route && /^[A-Z0-9]*$/.test(flight)) {
          ResultFormatter.departureAirport(result, route[1]);
          ResultFormatter.arrivalAirport(result, route[2]);
          if (/^0+$/.test(flight)) unread.push(flight);
          else if (flight) ResultFormatter.flightNumber(result, flight);
        } else if (!/^-{19}$/.test(field)) {
          unread.push(field);
        }
        const software = block.substring(22).trim();
        if (software) {
          ResultFormatter.raw(
            result,
            'software_version',
            'SWVER',
            'Software Version',
            software,
          );
        }
        continue;
      }
      if (block.startsWith('H03')) {
        trigger = block.substring(3).trim();
        continue;
      }
      const path = /^(\d\d[A-Z]\d\d\d{4})([A-Z]{4}) ([A-Z]{4})/.exec(block);
      if (path && report.report === 'REP511') {
        ResultFormatter.departureAirport(result, path[2]);
        ResultFormatter.arrivalAirport(result, path[3]);
        // The prefix (`02P010346`) is not read yet.
        rest.push(path[1] + block.substring(path[0].length));
        continue;
      }
      if (block.trim() && block !== ':') rest.push(block.trim());
    }
    if (trigger) {
      report.name = trigger;
    } else if (h[6]) {
      report.name = `Airbus ACMS Report ${h[6]}`;
    } else {
      const kind = /^(PRM|MODA);/.exec(text.substring(h[0].length));
      report.name =
        kind?.[1] === 'PRM'
          ? 'Airbus ACMS Parameters'
          : kind?.[1] === 'MODA'
            ? 'Airbus ACMS Modes'
            : `Airbus ACMS Report (part ${h[3]} of ${h[4]})`;
    }
    reportItems(result, report);
    ResultFormatter.unknown(result, unread.join(','), '/');
    if (rest.length) ResultFormatter.unknown(result, rest.join(';'), '/');
    this.setDecodeLevel(result, true, 'partial');
    return result;
  }

  /**
   * Titled reports with a C1 table line: reads the C2, C3, ... tables (the
   * APU run) and returns the body without the lines that were read (the
   * title, the C1 line and its column titles, and the tables whose every
   * value was read).
   */
  private readTables(
    report: MaintenanceReport,
    body: string,
    c1: string,
    title: string | undefined,
  ): string {
    const lines = reportLines(body);
    const { cells, tables } = parseAirbusTables(lines);
    const { apu, read } = apuFromTables(cells);
    if (apu) report.apu = apu;
    const drop = new Set<number>();
    for (const t of read) for (const n of tables.get(t) ?? []) drop.add(n);
    lines.forEach((line, n) => {
      const l = line.trim();
      if (l === c1.trim()) {
        drop.add(n);
        if (
          n > 0 &&
          /^A\/?C ?ID\s+DATE\s+UTC\s+FROM\s+TO\s+FLT$/.test(lines[n - 1].trim())
        ) {
          drop.add(n - 1);
        }
      } else if (title !== undefined && l === title.trim()) {
        drop.add(n);
      }
    });
    return lines
      .filter((l, n) => !drop.has(n) && l.trim() !== '')
      .map((l) => l.trimEnd())
      .join('\n');
  }

  /** Decodes the body with the other plugins, for bodies in a known format. */
  private decodeBody(
    message: Message,
    body: string,
    options: Options,
    allowed: Set<string> = INNER_PLUGINS,
  ): DecodeResult | undefined {
    const candidates = new Set<string>([body]);
    candidates.add(body.replace(/^\/+/, ''));
    candidates.add(body.replace(/^[\r\n]+/, ''));
    // Only the allowlisted plugins are asked, so a wildcard plugin that
    // accepts the body cannot take it from them.
    const plugins = this.decoder.plugins.filter((p) => allowed.has(p.name));
    for (const text of candidates) {
      if (text.length === 0 || /^A3[0-9A-Z]{2},/.test(text)) continue;
      for (const plugin of plugins) {
        const preambles = plugin.qualifiers().preambles ?? [];
        if (
          preambles.length > 0 &&
          !preambles.some((p) => text.startsWith(p))
        ) {
          continue;
        }
        let inner: DecodeResult;
        try {
          inner = plugin.decode({ label: message.label, text }, options);
        } catch {
          continue;
        }
        if (inner.decoded) return inner;
      }
    }
    return undefined;
  }

  /**
   * A350 reports: `/` blocks after the REP block. H01 (report, two
   * counters, two numbers, `.`tail, two digits, DD,MM,YY,hh,mm,ss, three
   * digits), H02 (`DEPT ARRV`, flight padded to 8, then the ACMS software
   * fields; dashes before route and flight are entered) and H03 (what
   * triggered the report, the name when sent). Report 081 has no H blocks
   * but names the route in an `NX,DEPT ARRV` block. Returns undefined for
   * other bodies; otherwise the fields not read and the blocks left.
   */
  private a350Blocks(
    result: DecodeResult,
    report: MaintenanceReport,
    body: string,
  ): { unread: string[]; rest: string } | undefined {
    if (
      report.aircraft_type !== 'A350' &&
      report.aircraft_type !== 'A359' &&
      report.aircraft_type !== 'A35K'
    ) {
      return undefined;
    }
    const blocks = body.split('/');
    const h01 =
      /^H01,(\d{3}),(\d\d),(\d\d),(\d+),(\d+),\.*([A-Z0-9-]{2,8}),(\d+),(\d+),(\d\d),(\d\d),(\d\d),(\d\d),(\d\d),(\d\d),(\d+)$/;
    const route = /^NX,([A-Z]{4}) ([A-Z]{4})$/;
    // Only report 081 is known to carry the route this way.
    if (
      !h01.test(blocks[0]) &&
      !(report.report === 'REP081' && blocks.some((b) => route.test(b)))
    ) {
      return undefined;
    }
    const unread: string[] = [];
    const rest: string[] = [];
    for (const block of blocks) {
      const h = h01.exec(block);
      if (h) {
        // dashes: not entered yet
        if (/[A-Z0-9]/.test(h[6])) ResultFormatter.tail(result, h[6]);
        else unread.push(h[6]);
        const ts = utcEpoch(
          2000 + Number(h[11]),
          Number(h[10]),
          Number(h[9]),
          Number(h[12]),
          Number(h[13]),
          Number(h[14]),
        );
        if (!isNaN(ts)) {
          ResultFormatter.month(result, Number(h[10]));
          ResultFormatter.day(result, Number(h[9]));
          ResultFormatter.timestamp(result, ts);
        } else {
          unread.push(h.slice(9, 15).join(','));
        }
        // The report and counters repeat the REP block (kept, like the
        // A380's, so a disagreement stays visible); the numbers between
        // them and the tail, and after it, are not known.
        unread.push(h[1], h[2], h[3], h[4], h[5], h[7], h[8], h[15]);
        continue;
      }
      if (block.startsWith('H02,')) {
        const f = block.substring(4).split(',');
        const r = /^([A-Z]{4}) ([A-Z]{4})$/.exec(f[0] ?? '');
        const flight = (f[1] ?? '').trim();
        if (r) {
          ResultFormatter.departureAirport(result, r[1]);
          ResultFormatter.arrivalAirport(result, r[2]);
        } else if (f[0] !== '-'.repeat(9)) {
          // nine dashes (the width of `KSFO LFPO`): not entered yet
          unread.push(f[0]);
        }
        if (/^[A-Z0-9]{2,8}$/.test(flight) && !/^0+$/.test(flight)) {
          ResultFormatter.flightNumber(result, flight);
        } else if (flight !== '' && flight !== '-'.repeat(10)) {
          // ten dashes: not entered yet
          unread.push(flight);
        }
        const software = f
          .slice(2)
          .map((v) => v.trim())
          .filter((v) => v);
        if (software.length) {
          ResultFormatter.raw(
            result,
            'software_version',
            'SWVER',
            'Software Version',
            software.join(','),
          );
        }
        continue;
      }
      if (block.startsWith('H03,') || block === 'H03') {
        const trigger = block.substring(4).trim();
        // what triggered the report (`Stable Frame`); a number is kept
        if (/[A-Za-z]/.test(trigger)) report.name = trigger;
        else if (trigger) rest.push(block);
        continue;
      }
      const nx = report.report === 'REP081' ? route.exec(block) : null;
      if (nx) {
        ResultFormatter.departureAirport(result, nx[1]);
        ResultFormatter.arrivalAirport(result, nx[2]);
        continue;
      }
      if (block !== '' && block !== ':') rest.push(block);
    }
    return { unread: unread.filter((v) => v !== ''), rest: rest.join('/') };
  }

  /**
   * Reads the Qantas APU usage table (QANTAS_APU_IDENT); returns the body
   * without what was read, or undefined when the table is not there.
   */
  private qantasApu(
    result: DecodeResult,
    report: MaintenanceReport,
    body: string,
  ): string | undefined {
    const id = QANTAS_APU_IDENT.exec(body);
    if (!id) return undefined;
    report.name = 'APU Usage Report';
    ResultFormatter.tail(result, id[1]);
    ResultFormatter.flightNumber(result, id[2]);
    const ts = utcEpoch(
      2000 + Number(id[6]),
      monthNumber(id[7]),
      Number(id[8]),
      Number(id[3]),
      Number(id[4]),
      Number(id[5]),
    );
    const unread: string[] = [];
    if (!isNaN(ts)) ResultFormatter.timestamp(result, ts);
    else unread.push(`${id[6]}${id[7]}${id[8]} ${id[3]}:${id[4]}:${id[5]}`);
    ResultFormatter.departureAirport(result, id[9]);
    ResultFormatter.arrivalAirport(result, id[10]);
    unread.push(id[11], id[12]);
    let rest = body.replace(/^\s*APU USAGE\s*/, '');
    rest = rest.replace(id[0], '');
    const v = QANTAS_APU_VALUES.exec(rest);
    if (v) {
      report.apu = { serial: v[2], cycles: Number(v[3]) };
      if (v[4] !== undefined) {
        report.apu.hours = Number(v[4]);
        // hours only: the minutes and seconds stay readable as sent.
        unread.push(`${v[4]}:${v[5]}:${v[6]}`);
      }
      report.parameters = [{ name: 'TAT', value: Number(v[1]), unit: 'C' }];
      rest = rest.replace(v[0], '');
    }
    return [...unread, rest.trim()].filter((x) => x).join('/');
  }

  /**
   * The CC (or C1) block: tail, then the date (MMMDD), time (HHMMSS),
   * departure, arrival and flight number, each of which may be blank or
   * missing.
   */
  private headerBlock(
    result: DecodeResult,
    body: string,
  ): HeaderRead | undefined {
    const h01 =
      /^H01,\d{3},\d\d,\d\d,\d+,\d+,\.?([A-Z0-9-]{2,8}),\d+,\d+,(\d\d),(\d\d),(\d\d),(\d\d),(\d\d),(\d\d),/.exec(
        body,
      );
    if (h01) {
      // DD,MM,YY,hh,mm,ss after the tail; a tail of dashes is not entered yet.
      if (/[A-Z0-9]/.test(h01[1])) ResultFormatter.tail(result, h01[1]);
      const ts = utcEpoch(
        Number(h01[4]),
        Number(h01[3]),
        Number(h01[2]),
        Number(h01[5]),
        Number(h01[6]),
        Number(h01[7]),
      );
      if (!isNaN(ts)) {
        ResultFormatter.month(result, Number(h01[3]));
        ResultFormatter.day(result, Number(h01[2]));
        ResultFormatter.timestamp(result, ts);
      }
      const h02 = /\/H02,([A-Z]{4}) ([A-Z]{4}),([A-Z0-9]+)\s*,/.exec(body);
      if (h02) {
        ResultFormatter.departureAirport(result, h02[1]);
        ResultFormatter.arrivalAirport(result, h02[2]);
        ResultFormatter.flightNumber(result, h02[3]);
      }
      return;
    }

    // Titled reports print the block as a table line instead:
    //   C1 VH-OYD DEC01 02.04.50 YPPH WADD 0110
    // Airports and flight are dashes or blank when the report was taken at
    // the gate before they were entered.
    const table =
      /^C1 (\S+) ([A-Z]{3})(\d\d) (\d\d)\.(\d\d)\.(\d\d)(?: +([A-Z]{4}|-{4}) +([A-Z]{4}|-{4}))?(?: +(\d{1,4}|-{1,4}))?[ \t]*$/m.exec(
        body,
      );
    if (table) {
      ResultFormatter.tail(result, table[1]);
      this.date(result, table[2], table[3]);
      const clock = `${table[4]}${table[5]}${table[6]}`;
      if (isHhmmss(clock)) {
        ResultFormatter.timestamp(
          result,
          DateTimeUtils.convertHHMMSSToTod(clock),
        );
      } else {
        // The C1 line is dropped from the body once read; an impossible
        // clock (24.00.00) stays unread.
        ResultFormatter.unknown(
          result,
          `${table[4]}.${table[5]}.${table[6]}`,
          '/',
        );
      }
      if (table[7] && !table[7].startsWith('-')) {
        ResultFormatter.departureAirport(result, table[7]);
      }
      if (table[8] && !table[8].startsWith('-')) {
        ResultFormatter.arrivalAirport(result, table[8]);
      }
      if (table[9] && !table[9].startsWith('-')) {
        this.flight(result, table[9]);
      }
      return { table: table[0], unread: [] };
    }

    // Wrapped A330 reports send it comma separated with a full date:
    //   C1,F-UJCS ,26NOV30,15.34.24,EHEH,EHEH,FAF4135   ,7000,379
    const comma =
      /^C1,\.?([A-Z0-9-]{2,8}) *,(\d\d)([A-Z]{3})(\d\d),(\d\d)\.(\d\d)\.(\d\d),([A-Z]{4})?,([A-Z]{4})?,([A-Z0-9]*) *,/m.exec(
        body,
      );
    if (comma && !isNaN(monthNumber(comma[3]))) {
      ResultFormatter.tail(result, comma[1]);
      const ts = utcEpoch(
        Number(comma[2]),
        monthNumber(comma[3]),
        Number(comma[4]),
        Number(comma[5]),
        Number(comma[6]),
        Number(comma[7]),
      );
      this.date(result, comma[3], comma[4]);
      if (!isNaN(ts)) ResultFormatter.timestamp(result, ts);
      if (comma[8]) ResultFormatter.departureAirport(result, comma[8]);
      if (comma[9]) ResultFormatter.arrivalAirport(result, comma[9]);
      if (comma[10]) this.flight(result, comma[10]);
      return;
    }

    const section = body
      .split('/')
      // dots allowed in the registration so a malformed CC (e.g. `CCB....R,…`)
      // is still found here and can be rejected by the validation below
      .find((s) => /^C[C1]\.?[A-Z0-9.-]{2,8},/.test(s));
    if (!section) return;
    const f = section.split(',');
    const unread: string[] = [];
    const isC1 = f[0].startsWith('C1');
    // CC hardening: a CC block that yields neither a registration nor a date
    // is malformed (the caller rejects the report); a date-like or masked
    // first field is never emitted as a tail
    const cc = parseCcFields(
      f.map((v, i) => (i === 0 ? v.substring(2).replace(/^\./, '') : v)),
    );
    if (!isC1 && !cc.registration && !cc.date) {
      // masked, or a comma inside the registration: the line stays unread and
      // the report below it is still read
      if (isUnreadableButIntactCc([f[0].substring(2), ...f.slice(1)]))
        return { section, unread: [section] };
      return { malformed: true, unread: [] };
    }
    let i = 1;
    let monthName: string | undefined;
    let day: string | undefined;
    const date = /^([A-Z]{3})(\d\d)$/.exec(f[i] ?? '');
    if (date && !isNaN(monthNumber(date[1]))) {
      [monthName, day] = [date[1], date[2]];
      i++;
    } else if (
      !isNaN(monthNumber(f[i] ?? '')) &&
      /^\d\d$/.test(f[i + 1] ?? '')
    ) {
      [monthName, day] = [f[i], f[i + 1]];
      i += 2;
    } else if (
      /^\d{6}$/.test(f[i] ?? '') &&
      /^\d{6}$/.test(f[i + 1] ?? '') &&
      isDdmmyy(f[i])
    ) {
      // A date with the year (DDMMYY) before the clock: Brussels Airlines sends
      // `CCOO-SNE,301126,054055,ESSA,EBBR,0007,1`.
      const [d, m, y] = [0, 2, 4].map((n) => Number(f[i].substring(n, n + 2)));
      ResultFormatter.day(result, d);
      ResultFormatter.month(result, m);
      ResultFormatter.raw(
        result,
        'year',
        'YEAR',
        'Year',
        `${2000 + y}`,
        2000 + y,
      );
      i++;
    } else if (isC1) {
      // C1 starts other blocks too (C14001,63736 ...).
      return;
    }
    if (isC1) {
      ResultFormatter.tail(result, f[0].substring(2).replace(/^\./, ''));
    } else if (cc.registration) {
      ResultFormatter.tail(result, cc.registration);
    } else if (cc.firstField !== undefined) {
      ResultFormatter.raw(
        result,
        'cc_first_field',
        'CC0',
        'CC First Field (not a tail)',
        cc.firstField,
      );
    }
    // date-first CC (`CCOCT26,152643,…`): the date is the first field, which
    // the reader above does not look at
    if (!monthName && cc.date) {
      monthName = cc.date.substring(0, 3);
      day = cc.date.substring(3);
    }
    if (monthName && day) this.date(result, monthName, day);
    if (/^\d{6}$/.test(f[i] ?? '')) {
      // A clock-shaped field is consumed even when out of range, so the
      // route and flight that follow stay in place.
      if (isHhmmss(f[i])) {
        ResultFormatter.timestamp(
          result,
          DateTimeUtils.convertHHMMSSToTod(f[i]),
        );
      } else {
        unread.push(f[i]);
      }
      i++;
    }
    const rest = f.slice(i).map((v) => v.trim());
    // Departure and arrival are the first two fields; either may be blank.
    // Both must be an airport or blank (other blocks start with C1 too).
    const slot = (v: string | undefined) =>
      v !== undefined && (v === '' || /^[A-Z]{4}$/.test(v));
    let next = 0;
    if (slot(rest[0]) && slot(rest[1]) && (rest[0] || rest[1])) {
      if (rest[0]) ResultFormatter.departureAirport(result, rest[0]);
      if (rest[1]) ResultFormatter.arrivalAirport(result, rest[1]);
      next = 2;
    }
    // The flight follows the airports. Some airlines add fields after it
    // (TAP `...,LPPT,LSZH,0932,10`, Brussels `...,EBBR,0007,1`), so it is not
    // the last field.
    const flight = next === 2 ? rest[2] : rest[rest.length - 1];
    if (
      flight !== undefined &&
      rest.length >= 3 &&
      /^\d{1,4}[A-Z]?$/.test(flight)
    ) {
      this.flight(result, flight);
      // with the airports read, the fields after the flight; otherwise the ones before it
      unread.push(...(next === 2 ? rest.slice(3) : rest.slice(0, -1)));
    } else {
      unread.push(...rest.slice(next));
    }
    return { section, unread: unread.filter((v) => v !== '') };
  }

  /** The body without one of its `/` sections. */
  private dropSection(body: string, section: string): string {
    const parts = body.split('/');
    const at = parts.indexOf(section);
    if (at >= 0) parts.splice(at, 1);
    return parts.join('/');
  }

  /**
   * The C0, C1 and CE lines that A318-A321 reports share: decodes each one found and returns
   * the body without them and the fields that were not read. `report` is the report number as
   * sent (`015`).
   */
  private readDmuLines(
    result: DecodeResult,
    body: string,
    report: string | undefined,
    repUnit: DmuMassUnit | undefined,
  ): DmuLinesRead {
    // Reports every operator's unit sends: <01>-<19>, and <20>, <22>, <26> and <27> of newer
    // units. Other numbers are the airline's own, whose trigger codes are its own too.
    const standard =
      report && /^0(?:[01]\d|2[0267])$/.test(report)
        ? report.substring(1)
        : undefined;
    const parts = body.split('/');
    const keep: string[] = [];
    const unread: string[] = [];
    let unit: DmuMassUnit | undefined;
    let engine: string | undefined;
    let software: string | undefined;
    const ce = parts.find((p) => parseDmuCe(p.trim()));
    if (ce) {
      const air = parseDmuCe(ce.trim())!;
      unit = air.gross_weight_unit;
      engine = air.dmu_software?.substring(0, 1);
      software = air.dmu_software;
      dmuAirItems(result, air);
      unread.push(...(air.unread ?? []));
    }
    for (const part of parts) {
      const line = part.trim();
      if (part === ce) continue;
      const codes = parseDmuC1(line, standard);
      if (codes) {
        // without a CE line, the ECS report's pack flow takes the REP unit
        const flowUnit = unit ?? (standard === '19' ? repUnit : undefined);
        unread.push(...dmuCodeItems(result, codes, flowUnit, standard));
        continue;
      }
      const c0 = parseDmuC0(line);
      if (c0) {
        ResultFormatter.raw(
          result,
          'dmu_unit',
          'C0',
          'DMU',
          `${c0.vendor}, ${c0.engine} engines, software ${c0.software}`,
          c0,
        );
        continue;
      }
      keep.push(part);
    }
    return { body: keep.join('/'), unread, unit, engine, software };
  }

  /**
   * The body lines of a standard report (`report` is two digits), read with its layouts:
   * returns the body without the lines that were read, the values that were read, and the
   * values of read lines that could not be.
   */
  private readBody(
    body: string,
    report: string,
    engine: string | undefined,
    units: DmuUnits,
    cut: boolean,
    lastPart: string | undefined,
    source: DmuSource,
  ): {
    body: string;
    parameters: MaintenanceParameter[];
    unread: string[];
  } {
    const parts = body.split('/');
    // body lines: a two-character identifier, then values
    const at: number[] = [];
    parts.forEach((p, n) => {
      if (/^[A-Z0-9]{2}[-N0-9X_,]/.test(p)) at.push(n);
    });
    // The last line is only cut when it is the message's last part: when that part was a
    // header line (CE) taken out above, the body line before it is complete.
    const lastIsEnd =
      at.length > 0 &&
      at[at.length - 1] === parts.length - 1 &&
      parts[parts.length - 1] === lastPart;
    const read = readDmuBody(
      report,
      at.map((n) => parts[n]),
      engine,
      units,
      cut && lastIsEnd,
      source,
    );
    const done = new Set(at.filter((_, i) => read.read[i]));
    const keep = parts.filter((_, n) => !done.has(n));
    return {
      body: keep.join('/'),
      parameters: read.parameters,
      unread: read.unread,
    };
  }

  private date(result: DecodeResult, month: string, day: string) {
    const m = monthNumber(month);
    if (!isNaN(m)) ResultFormatter.month(result, m);
    ResultFormatter.day(result, Number(day));
  }

  private flight(result: DecodeResult, value: string) {
    if (/^0+$/.test(value)) return;
    ResultFormatter.flightNumber(result, value);
  }
}

interface DmuLinesRead {
  body: string;
  unread: string[];
  /** Mass unit, from the gross weight on the CE line. */
  unit?: DmuMassUnit;
  /** First letter of the DMU software id: the engine maker. */
  engine?: string;
  software?: string;
}

interface HeaderRead {
  /** The C1 table line of a titled report. */
  table?: string;
  /** The CC or C1 `/` section that was read. */
  section?: string;
  /** Fields of the section that were not read. */
  unread: string[];
  /** The CC section yields neither a registration nor a date: malformed. */
  malformed?: boolean;
}

/** A plausible DDMMYY date. */
function isDdmmyy(value: string): boolean {
  const d = Number(value.substring(0, 2));
  const m = Number(value.substring(2, 4));
  return d >= 1 && d <= 31 && m >= 1 && m <= 12;
}

function titleCase(value: string): string {
  return (
    value
      .toLowerCase()
      .split(/\s+/)
      // Short words are acronyms (APU, ECS).
      .map((w) =>
        w.length <= 3 ? w.toUpperCase() : w[0].toUpperCase() + w.substring(1),
      )
      .join(' ')
  );
}
