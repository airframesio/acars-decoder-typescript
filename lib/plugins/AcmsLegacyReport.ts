import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  isCcFields,
  isCcFieldsPrefix,
  isCcTime,
  isMasked,
  parseCcFields,
  parseCutSegment,
} from '../utils/acms_cc';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';
import {
  dmuCodeItems,
  dmuMassUnit,
  DmuMassUnit,
  parseDmuC1,
} from '../utils/airbus_dmu';

/**
 * A field of a legacy ACMS block. `scale` is given only where the scaling is
 * settled; every other value is shown as sent, and `unscaled` marks the ones
 * whose scaling is still open so they are not read as finished numbers.
 */
export interface Field {
  key: string;
  label: string;
  scale?: Scale;
  unscaled?: true;
  /** a raw field with a single value (altitude, mach, gross weight): keep the first block's */
  first?: true;
}

export interface Scale {
  divisor?: number;
  multiplier?: number;
  decimals: number;
  unit: string;
}

export interface Group {
  blocks: string[];
  /** blocks laid out for CFM engines only; other engine makers use another layout */
  cfm?: true;
  /**
   * Fields by position. A hole (`undefined`) marks a position whose identity is
   * not established: its values go to `remaining`, never decoded blind.
   */
  fields: (Field | undefined)[];
}

// default unit configuration codes (C1 field 4): gross weight and fuel flow units
const POUNDS = ['09', '11'];
const KILOGRAMS = ['42', '45', '46'];

const NOT_AVAILABLE = /^[X-]+$/;
const NUMBER = /^[N-]?\d+$/;

const signed = (value: string) =>
  /^[N-]/.test(value) ? -Number(value.slice(1)) : Number(value);

/**
 * Shared decoder for the legacy Airbus ACMS reports sent on label H1, e.g.
 * `A01/A32001,1,1/CC…/C1…/CE…/…/`. The report is a header followed by
 * `/`-separated blocks; a block id not listed in `blockRegex` is never
 * decoded and stays in `remaining`.
 *
 * Subclasses provide the report number (`01`, `02`, …), the block set, the
 * field groups and the human-readable description. The flight (`CC`) block,
 * the 220-character truncation handling and the other-engine-maker fallback
 * are shared.
 */
export abstract class AcmsLegacyReport extends DecoderPlugin {
  /** Two-digit report number taken from the header, e.g. `01` or `02`. */
  protected abstract reportNumber: string;
  /** Human-readable report description used as the formatted description. */
  protected abstract description: string;
  /** Block ids this report may carry; anything else goes to `remaining`. */
  protected abstract blockRegex: RegExp;
  /** Field groups, in transfer order. */
  protected abstract groups: Group[];
  /**
   * Unit-configuration codes (C1 field 4) read as pounds / kilograms for
   * `gross_weight` and `fuel_flow`. Reports may use other code sets; subclasses
   * override with the codes that apply to their report.
   */
  protected readonly poundConfigs: string[] = POUNDS;
  protected readonly kilogramConfigs: string[] = KILOGRAMS;
  /**
   * Modern envelope header, when the report also exists in the
   * `A3xx,<serial>,<part>,<parts>,TB…/REP<nnn>,…/body` form: captures type,
   * serial, part, parts, report number and the REP fields. A match whose
   * report number differs from `reportNumber` is left untouched. Undefined by
   * default (legacy-only reports).
   */
  protected modernHeader?: RegExp;

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, this.description);

    let text = message.text.replace(/\r?\n/g, '');
    let headerRest: string | undefined;
    let serial: string | undefined;
    let maintenance: Record<string, unknown> | undefined;
    if (this.modernHeader) {
      const modern = this.modernHeader.exec(text);
      if (modern && Number(modern[5]) === Number(this.reportNumber)) {
        serial = modern[2];
        headerRest = `REP${modern[5]},${modern[6]}`;
        maintenance = {
          family: 'airbus_acms',
          report: `REP${modern[5]}`,
          serial: modern[2],
          aircraft_type: `A${modern[1]}`,
          part: Number(modern[3]),
          parts: Number(modern[4]),
        };
        // rewrite as the legacy shape so the same header regex applies; the
        // modern body may end with ':' instead of '/', which also marks a
        // complete report
        text = `A${this.reportNumber}/A${modern[1]}${this.reportNumber},${modern[3]},${modern[4]}/${text
          .slice(modern[0].length)
          .replace(/:$/, '/')}`;
      }
    }
    const parts = text.split('/');
    // A02/A31902,1,1: aircraft type (digits or letters, e.g. A32N), report
    // number again, page and pages
    const header = parts[1]?.match(
      new RegExp(`^A([0-9A-Z]{3})${this.reportNumber},(\\d+),(\\d+)$`),
    );
    if (parts[0] !== `A${this.reportNumber}` || !header) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    // A complete report ends with '/'. Without it the final segment was cut by
    // the 220-character ARINC 618 block limit, and its last field may be a
    // partial value.
    const cut = !text.endsWith('/');
    const segments = parts.slice(2);
    const cutIndex = cut
      ? segments.reduce((last, s, i) => (s === '' ? last : i), -1)
      : -1;
    const blocks: Record<string, string[]> = {};
    const unknown: string[] = [];
    let ccRaw: string | undefined;
    let ccIndex = -1;
    let truncatedLastValue: string | undefined;
    let truncatedLastBlockId: string | undefined;
    let reportTruncated = false;

    segments.forEach((part, i) => {
      if (part === '') return;

      // A CC registration whose dash was sent as '/' (EI-DEI emits
      // `CCEI/DEI,…`) is repaired only on the segment immediately after the
      // bare CC prefix, and before block dispatch: the continuation may start
      // with a block-like id (e.g. `CEAB,…`). In a complete report the joined
      // fields must pass the strict six-field shape, so a date-like value is
      // never accepted. When the continuation is the cut final segment, only
      // the fields proven complete are kept and the report is flagged
      // truncated; the last value may be partial.
      if (
        ccRaw !== undefined &&
        blocks['CC'] &&
        blocks['CC'].length < 6 &&
        i === ccIndex + 1
      ) {
        const joined = `${ccRaw}/${part}`;
        const jm = joined.match(/^CC(.*)$/);
        if (jm) {
          const f = jm[1].split(',');
          if (f[f.length - 1] === '') f.pop();
          if (f.length > 0) f[0] = f[0].replace('/', '-');
          // A complete report needs the strict six-field shape. A cut
          // continuation (final segment of a report not ending with '/')
          // keeps only the fields proven complete: all but the last one,
          // or all of them when the cut fell right after a comma.
          const cutHere = i === cutIndex;
          const body = cutHere && !part.endsWith(',') ? f.slice(0, -1) : f;
          const valid = cutHere
            ? isCcFieldsPrefix(body)
            : f.length === 6 && isCcFields(f);
          if (valid) {
            blocks['CC'] = this.fields(body.join(','));
            ccRaw = `CC${body.join(',')}`;
            if (cutHere) {
              // the repair consumes the cut segment: the report is truncated
              // even when every field present is complete
              reportTruncated = true;
              truncatedLastBlockId = 'CC';
              if (!part.endsWith(',')) {
                truncatedLastValue = f[f.length - 1];
              }
            }
            return;
          }
        }
        // not a valid repair: fall through to normal dispatch
      }

      const m = part.match(this.blockRegex);

      // Final segment of a cut report: decode only fields proven complete.
      if (m && !blocks[m[1]] && i === cutIndex) {
        const cutSegment = parseCutSegment(part, this.blockRegex);
        if (!cutSegment || blocks[cutSegment.id]) {
          unknown.push(part);
          return;
        }
        blocks[cutSegment.id] = cutSegment.fields;
        if (cutSegment.id === 'CC') {
          ccRaw = part;
          ccIndex = i;
        }
        reportTruncated = true;
        if (cutSegment.truncatedLastValue !== undefined) {
          truncatedLastValue = cutSegment.truncatedLastValue;
          truncatedLastBlockId = cutSegment.id;
        }
        return;
      }

      if (m) {
        // a block sent twice keeps its first copy
        if (blocks[m[1]]) {
          unknown.push(part);
          return;
        }
        blocks[m[1]] = this.fields(m[2]);
        if (m[1] === 'CC') {
          ccRaw = part;
          ccIndex = i;
        }
        return;
      }

      unknown.push(part);
    });
    if (Object.keys(blocks).length === 0 && unknown.length === 0) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    // a CC block that yields neither a registration nor a date is malformed
    if (blocks['CC']) {
      const cc = parseCcFields(blocks['CC']);
      if (!cc.registration && !cc.date) {
        return this.failUnknown(decodeResult, message.text, options);
      }
    }

    ResultFormatter.raw(
      decodeResult,
      'aircraft_type',
      'ACTYPE',
      'Aircraft Type',
      `A${header[1]}`,
    );
    if (serial) {
      ResultFormatter.raw(
        decodeResult,
        'aircraft_serial',
        'SER',
        'Aircraft Serial',
        serial,
      );
    }
    if (maintenance) {
      // keep the structured envelope metadata that the generic ACMS plugin
      // emitted before this report got its own field-level decoder
      ResultFormatter.raw(
        decodeResult,
        'maintenance',
        'MAINT',
        'ACMS Report',
        `${maintenance.report} serial ${maintenance.serial}`,
        maintenance,
      );
    }
    if (headerRest) unknown.push(headerRest);
    ResultFormatter.raw(
      decodeResult,
      'page',
      'PAGE',
      'Page',
      `${header[2]} of ${header[3]}`,
      Number(header[2]),
    );

    this.flight(decodeResult, blocks['CC']);
    // mass unit from the gross-weight value when it reads, else from the C1 unit code
    const c1 = blocks['C1'];
    const configUnit: DmuMassUnit | undefined = this.poundConfigs.includes(
      c1?.[3] ?? '',
    )
      ? 'lb'
      : this.kilogramConfigs.includes(c1?.[3] ?? '')
        ? 'kg'
        : undefined;
    const massUnit = dmuMassUnit(blocks['CE']?.[4] ?? '') ?? configUnit;
    unknown.push(...this.codes(decodeResult, c1, massUnit));
    // engine blocks follow the CFM layout only when the DMU software id names
    // a CFM56 engine (letter 'C'); every other engine maker (I, W, F, …) sends
    // a different layout, shown as sent
    const engineLetter = blocks['CE']?.[6]?.[0];
    // CFM layout only on a confirmed 'C'; an absent id or another maker means
    // a different layout, shown as sent
    const otherEngineMaker = engineLetter !== 'C';

    for (const group of this.groups) {
      const present = group.blocks.filter((b) => blocks[b]);
      if (present.length === 0) continue;
      if (group.cfm && otherEngineMaker) {
        for (const b of present) {
          ResultFormatter.raw(
            decodeResult,
            `undecoded_${b.toLowerCase()}`,
            b,
            `${b} (not decoded engine-maker layout)`,
            blocks[b].join(','),
          );
        }
        continue;
      }
      const width = Math.max(...present.map((b) => blocks[b].length));
      for (let i = 0; i < width; i++) {
        const field = group.fields[i];
        const values = present
          .map((b) => blocks[b][i])
          .filter((v) => v !== undefined);
        if (!field) {
          unknown.push(values.join(','));
          continue;
        }
        if (field.key === 'gross_weight' || field.key === 'fuel_flow') {
          this.unitField(decodeResult, field, values, massUnit);
        } else if (field.key === 'longitude' || field.key === 'latitude') {
          // the pair of position fields is shown once, as a position
          if (field.key === 'latitude')
            this.position(decodeResult, present, blocks);
        } else {
          this.field(decodeResult, field, values);
        }
      }
    }

    if (truncatedLastValue !== undefined) {
      ResultFormatter.raw(
        decodeResult,
        'truncated_last_value',
        'TRUNC',
        `${truncatedLastBlockId ?? 'Block'} last value (possibly cut mid-field)`,
        truncatedLastValue,
      );
    }
    if (reportTruncated) {
      ResultFormatter.raw(
        decodeResult,
        'report_truncated',
        'TRUNCATED',
        'Report Truncated',
        'yes',
        true,
      );
    }

    if (unknown.length > 0)
      ResultFormatter.unknownArr(decodeResult, unknown, '/');
    // a cut report is never 'full', even when every complete field was decoded
    this.setDecodeLevel(
      decodeResult,
      true,
      reportTruncated ? 'partial' : undefined,
    );
    return decodeResult;
  }

  /** Splits a block payload on `,`, dropping one trailing empty field. */
  private fields(value: string): string[] {
    const fields = value.split(',');
    if (fields[fields.length - 1] === '') fields.pop();
    return fields;
  }

  private flight(decodeResult: DecodeResult, cc: string[] | undefined) {
    if (!cc || cc.length === 0) return;
    const block = parseCcFields(cc);

    // Never emit a date-like, masked or invalid first field as a tail.
    if (block.registration) {
      ResultFormatter.tail(decodeResult, block.registration);
    } else if (block.firstField !== undefined) {
      ResultFormatter.raw(
        decodeResult,
        'cc_first_field',
        'CC0',
        'CC First Field (not a tail)',
        block.firstField,
      );
    }
    if (block.date) {
      ResultFormatter.raw(
        decodeResult,
        'report_date',
        'DATE',
        'Report Date',
        block.date,
      );
    }
    if (block.time !== undefined) {
      if (isCcTime(block.time)) {
        ResultFormatter.raw(
          decodeResult,
          'report_time',
          'TIME',
          'Report Time',
          `${block.time.slice(0, 2)}:${block.time.slice(2, 4)}:${block.time.slice(4, 6)}`,
          block.time,
        );
      } else {
        ResultFormatter.unknown(decodeResult, block.time, '/');
      }
    }
    if (block.origin) {
      ResultFormatter.departureAirport(decodeResult, block.origin);
    }
    if (block.destination) {
      ResultFormatter.arrivalAirport(decodeResult, block.destination);
    }
    if (block.flight) {
      ResultFormatter.flightNumber(decodeResult, block.flight);
    }
    for (const value of block.invalid) {
      ResultFormatter.unknown(decodeResult, value, '/');
    }
  }

  /**
   * C1 report codes, read with the shared DMU parser (phase, counter, trigger
   * and its meaning per report, pack flows, bleed/APU valves). Returns the
   * fields that did not read, to be kept in `remaining`.
   */
  private codes(
    decodeResult: DecodeResult,
    c1: string[] | undefined,
    unit: DmuMassUnit | undefined,
  ): string[] {
    if (!c1 || c1.length === 0) return [];
    const parsed = parseDmuC1(`C1${c1.join(',')}`, this.reportNumber);
    if (!parsed) return [`C1${c1.join(',')}`];
    return dmuCodeItems(decodeResult, parsed, unit);
  }

  private field(decodeResult: DecodeResult, field: Field, values: string[]) {
    const shown = values.map((v) => this.value(v, field));
    ResultFormatter.raw(
      decodeResult,
      field.key,
      field.key.toUpperCase(),
      field.unscaled ? `${field.label} (unscaled)` : field.label,
      shown.map((s) => s.text).join(' / '),
      shown.length === 1 || field.first
        ? shown[0].value
        : shown.map((s) => s.value),
    );
  }

  private value(value: string, field: Field): { text: string; value: unknown } {
    if (NOT_AVAILABLE.test(value))
      return { text: 'not available', value: undefined };
    const scale = field.scale;
    if (!scale || !NUMBER.test(value)) return { text: value, value };
    const n = (signed(value) * (scale.multiplier ?? 1)) / (scale.divisor ?? 1);
    return { text: `${n.toFixed(scale.decimals)}${scale.unit}`, value: n };
  }

  /**
   * Gross weight (x100 lb or x10 kg) and fuel flow per engine (x10 lb/h or x1 kg/h): the mass
   * unit picks the scale. Without a known one the values are shown as sent.
   */
  private unitField(
    decodeResult: DecodeResult,
    field: Field,
    values: string[],
    unit: DmuMassUnit | undefined,
  ) {
    const weight = field.key === 'gross_weight';
    const scale: Scale | undefined =
      unit === 'lb'
        ? weight
          ? { multiplier: 100, decimals: 0, unit: ' lb' }
          : { multiplier: 10, decimals: 0, unit: ' lb/h' }
        : unit === 'kg'
          ? weight
            ? { multiplier: 10, decimals: 0, unit: ' kg' }
            : { decimals: 0, unit: ' kg/h' }
          : undefined;
    if (scale) {
      this.field(decodeResult, { ...field, scale }, values);
    } else {
      this.field(
        decodeResult,
        {
          ...field,
          label: `${field.label} (unscaled, unit configuration not sent)`,
        },
        values,
      );
    }
  }

  /** X6/X7 fields 2 and 3: longitude W0822 and latitude N410, tenths of a degree */
  private position(
    decodeResult: DecodeResult,
    present: string[],
    blocks: Record<string, string[]>,
  ) {
    // Each coordinate pair is classified independently: a masked pair is
    // information sent by the aircraft ("not available"), an out-of-range or
    // unreadable pair is invalid and stays in remaining, and a complete valid
    // pair is decoded even when its sibling pair is cut or masked.
    const valid: { latitude: number; longitude: number }[] = [];
    let masked = false;
    const invalid: string[] = [];
    for (const b of present) {
      const lonRaw = blocks[b][1] ?? '';
      const latRaw = blocks[b][2] ?? '';
      if (isMasked(lonRaw) || isMasked(latRaw)) {
        masked = true;
        continue;
      }
      const lon = lonRaw.match(/^([EW])(\d{4})$/);
      const lat = latRaw.match(/^([NS])(\d{3})$/);
      if (!lon || !lat) {
        invalid.push(`${lonRaw},${latRaw}`);
        continue;
      }
      const latitude = (lat[1] === 'S' ? -1 : 1) * (Number(lat[2]) / 10);
      const longitude = (lon[1] === 'W' ? -1 : 1) * (Number(lon[2]) / 10);
      if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        invalid.push(`${lonRaw},${latRaw}`);
        continue;
      }
      valid.push({ latitude, longitude });
    }
    if (valid.length > 0) {
      ResultFormatter.raw(
        decodeResult,
        'position',
        'POS',
        'Aircraft Position',
        valid.map((p) => CoordinateUtils.coordinateString(p)).join(' / '),
        valid[0],
      );
    } else if (masked) {
      decodeResult.raw.position = undefined;
      decodeResult.formatted.items.push({
        type: 'aircraft_position',
        code: 'POS',
        label: 'Aircraft Position',
        value: 'not available (masked by aircraft)',
      });
    }
    for (const v of invalid) ResultFormatter.unknown(decodeResult, v, '/');
  }
}
