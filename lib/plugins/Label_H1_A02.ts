import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  isCcTime,
  isMasked,
  parseCcFields,
  parseCutSegment,
  rejoinSplitCc,
} from '../utils/acms_cc';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

/**
 * A field of an A02 block. `scale` is given only where the scaling is settled; every other
 * value is shown as sent, and `unscaled` marks the ones whose scaling is still open so they are
 * not read as finished numbers.
 */
interface Field {
  key: string;
  label: string;
  scale?: Scale;
  unscaled?: true;
  /** a raw field with a single value (altitude, mach, gross weight): keep the first block's */
  first?: true;
}

interface Scale {
  divisor?: number;
  multiplier?: number;
  decimals: number;
  unit: string;
}

interface Group {
  blocks: string[];
  /** blocks laid out for CFM engines only; IAE engines send them in another layout */
  cfm?: true;
  fields: Field[];
}

const tenths = (unit: string) => ({ divisor: 10, decimals: 1, unit });
const whole = (unit: string) => ({ divisor: 1, decimals: 0, unit });

const VIBRATION: Field[] = [
  { key: 'vn', label: 'Fan Vibration, N1 Track (VN)', unscaled: true },
  {
    key: 'vl',
    label: 'Turbine Rear Frame Vibration, N1 Track (VL)',
    unscaled: true,
  },
  { key: 'pha', label: 'Fan Phase Angle (PHA)', scale: whole(' degrees') },
  {
    key: 'pht',
    label: 'Turbine Rear Frame Phase Angle (PHT)',
    scale: whole(' degrees'),
  },
];

const GROUPS: Group[] = [
  {
    blocks: ['CE', 'CN'],
    fields: [
      { key: 'tat', label: 'Total Air Temperature', scale: tenths(' C') },
      {
        key: 'altitude',
        label: 'Pressure Altitude',
        scale: whole(' feet'),
        first: true,
      },
      { key: 'cas', label: 'Calibrated Airspeed', scale: whole(' knots') },
      {
        key: 'mach',
        label: 'Mach',
        scale: { divisor: 1000, decimals: 3, unit: '' },
        first: true,
      },
      { key: 'gross_weight', label: 'Gross Weight', first: true },
      { key: 'cg', label: 'Centre of Gravity (CG)', unscaled: true },
      { key: 'dmu_software', label: 'DMU Software (DMU/SW)' },
    ],
  },
  {
    blocks: ['EC', 'EE'],
    cfm: true,
    fields: [
      { key: 'engine_serial', label: 'Engine Serial Number' },
      {
        key: 'engine_hours',
        label: 'Engine Flight Hours (EHRS)',
        unscaled: true,
      },
      {
        key: 'engine_running_time',
        label: 'Engine Running Time (ERT)',
        unscaled: true,
      },
      { key: 'engine_cycles', label: 'Engine Cycles (ECYC)', unscaled: true },
      // a constant 73 on every report seen, so not a live autopilot status
      { key: 'ap', label: 'AP (meaning contested)' },
      {
        key: 'quality_aircraft',
        label: 'Aircraft Stability Quality (QA, 00 best)',
        unscaled: true,
      },
      {
        key: 'quality_engine',
        label: 'Engine Stability Quality (QE, 00 best)',
        unscaled: true,
      },
    ],
  },
  {
    blocks: ['N1', 'N2'],
    cfm: true,
    fields: [
      { key: 'n1', label: 'N1', scale: tenths(' %') },
      { key: 'n1_command', label: 'N1 Command', scale: tenths(' %') },
      { key: 'n2', label: 'N2', scale: tenths(' %') },
      { key: 'egt', label: 'EGT', scale: tenths(' C') },
      { key: 'fuel_flow', label: 'Fuel Flow' },
      { key: 'ps13', label: 'PS13 Static Pressure', unscaled: true },
    ],
  },
  {
    blocks: ['S1', 'S2'],
    cfm: true,
    fields: [
      { key: 'p25', label: 'P25 Compressor Pressure', unscaled: true },
      { key: 't25', label: 'T25 Compressor Temperature', unscaled: true },
      { key: 'p3', label: 'P3 Compressor Discharge Pressure', unscaled: true },
      {
        key: 't3',
        label: 'T3 Compressor Discharge Temperature',
        unscaled: true,
      },
      { key: 't5', label: 'T5 Station 5 Temperature', unscaled: true },
      {
        key: 'vsv',
        label: 'Variable Stator Vane Position (VSV)',
        unscaled: true,
      },
      {
        key: 'vbv',
        label: 'Variable Bleed Valve Position (VBV)',
        unscaled: true,
      },
    ],
  },
  {
    blocks: ['T1', 'T2'],
    cfm: true,
    fields: [
      {
        key: 'hpt_clearance',
        label: 'HPT Clearance Control',
        scale: whole(' %'),
      },
      {
        key: 'lpt_clearance',
        label: 'LPT Clearance Control',
        scale: whole(' %'),
      },
      { key: 'generator_load', label: 'Generator Load', scale: whole(' %') },
      {
        key: 'precooler_pressure',
        label: 'Precooler Inlet Pressure',
        scale: whole(' psi'),
      },
      {
        key: 'nacelle_temperature',
        label: 'Nacelle Temperature',
        scale: whole(' C'),
      },
      { key: 'pt2', label: 'PT2 Total Pressure', unscaled: true },
      {
        key: 'oil_consumption',
        label: 'Oil Consumption (OIQH)',
        unscaled: true,
      },
    ],
  },
  {
    blocks: ['V1', 'V2'],
    cfm: true,
    fields: [
      ...VIBRATION,
      { key: 'vc', label: 'Fan Vibration, N2 Track (VC)', unscaled: true },
      {
        key: 'vh',
        label: 'Turbine Rear Frame Vibration, N2 Track (VH)',
        unscaled: true,
      },
      { key: 'evm', label: 'Vibration Monitoring Status (EVM)' },
    ],
  },
  {
    // from the last stable descent: N1 61.7-62.1 %, against 91.5-93.1 % in V5/V6
    blocks: ['V3', 'V4'],
    cfm: true,
    fields: [
      ...VIBRATION.map((f) => ({
        ...f,
        key: `descent_${f.key}`,
        label: `Descent ${f.label}`,
      })),
      { key: 'descent_n1', label: 'Descent N1', scale: tenths(' %') },
    ],
  },
  {
    // from the last stable climb
    blocks: ['V5', 'V6'],
    cfm: true,
    fields: [
      ...VIBRATION.map((f) => ({
        ...f,
        key: `climb_${f.key}`,
        label: `Climb ${f.label}`,
      })),
      { key: 'climb_n1', label: 'Climb N1', scale: tenths(' %') },
    ],
  },
  {
    blocks: ['V7', 'V8'],
    cfm: true,
    fields: [
      { key: 'oil_pressure', label: 'Oil Pressure (OIP)', unscaled: true },
      {
        key: 'oil_temperature',
        label: 'Oil Temperature (OIT)',
        unscaled: true,
      },
      { key: 'ecw1', label: 'Engine Control Word 1 (ECW1, hex)' },
      { key: 'ssel', label: 'Sensor Selection (SSEL)' },
    ],
  },
  {
    blocks: ['X1', 'X2'],
    fields: [
      // kilograms; X2 is above X1 on every report seen, so which is left and which right is
      // not established
      {
        key: 'wing_fuel',
        label: 'Inner Wing Fuel Quantity (WFQ, X1 / X2)',
        scale: whole(' kg'),
      },
      { key: 'elevator', label: 'Elevator Position', unscaled: true },
      { key: 'aoa', label: 'Angle of Attack', unscaled: true },
      { key: 'sideslip', label: 'Sideslip Angle', unscaled: true },
      {
        key: 'flight_path_acceleration',
        label: 'Flight Path Acceleration (CFPG)',
        unscaled: true,
      },
      {
        key: 'inertial_vertical_speed',
        label: 'Inertial Vertical Speed (CIVV)',
        unscaled: true,
      },
    ],
  },
  {
    blocks: ['X3'],
    fields: [
      { key: 'rudder', label: 'Rudder Position', unscaled: true },
      { key: 'rudder_trim', label: 'Rudder Trim', unscaled: true },
      { key: 'aileron_left', label: 'Left Aileron', unscaled: true },
      { key: 'aileron_right', label: 'Right Aileron', unscaled: true },
      { key: 'stabilizer', label: 'Horizontal Stabilizer', unscaled: true },
      { key: 'roll', label: 'Roll Attitude', unscaled: true },
      { key: 'yaw', label: 'Yaw Rate', unscaled: true },
    ],
  },
  {
    blocks: ['X4', 'X5'],
    fields: [
      { key: 'roll_spoiler_2', label: 'Roll Spoiler 2', unscaled: true },
      { key: 'roll_spoiler_3', label: 'Roll Spoiler 3', unscaled: true },
      { key: 'roll_spoiler_4', label: 'Roll Spoiler 4', unscaled: true },
      { key: 'roll_spoiler_5', label: 'Roll Spoiler 5', unscaled: true },
      { key: 'flap', label: 'Flap Position', unscaled: true },
      { key: 'slat', label: 'Slat Position', unscaled: true },
    ],
  },
  {
    blocks: ['X6', 'X7'],
    fields: [
      { key: 'true_heading', label: 'True Heading', scale: tenths(' degrees') },
      { key: 'longitude', label: 'Longitude' },
      { key: 'latitude', label: 'Latitude' },
      { key: 'wind_speed', label: 'Wind Speed', scale: whole(' knots') },
      {
        key: 'wind_direction',
        label: 'Wind Direction',
        scale: whole(' degrees'),
      },
      {
        key: 'fuel_temperature',
        label: 'Fuel Temperature',
        scale: tenths(' C'),
      },
      { key: 'fuel_density', label: 'Fuel Density (FD)', unscaled: true },
    ],
  },
];

// unit configuration (C1 field 4): gross weight and fuel flow units
const POUNDS = ['09', '11'];
const KILOGRAMS = ['42', '45', '46'];

const NOT_AVAILABLE = /^[X-]+$/;
const NUMBER = /^[N-]?\d+$/;
const BLOCK = /^(CC|C1|CE|CN|EC|EE|N1|N2|S1|S2|T1|T2|V[1-8]|X[1-7])(.*)$/;

const signed = (value: string) =>
  /^[N-]/.test(value) ? -Number(value.slice(1)) : Number(value);

/**
 * Airbus ACMS cruise performance report <02> (A02), sent on H1 by A319, A320 and A321s
 * (AMM 31-37-73). A header, then `/`-separated blocks: CC flight, C1 report codes, CE/CN air
 * data, and per-engine pairs EC/EE, N1/N2, S1/S2, T1/T2, V1-V8, then aircraft X1-X7. The engine
 * blocks follow the CFMI Advanced EVMU layout; aircraft with IAE engines send them in another
 * layout, shown as sent. Field names and order follow the AMM, checked against 11 reports from
 * at least 7 operators; a value is scaled only where its scaling is settled, and every other
 * value is shown as sent.
 */
export class Label_H1_A02 extends DecoderPlugin {
  name = 'label-h1-a02';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['A02/A'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Cruise Performance Report');

    const text = message.text.replace(/\r?\n/g, '');
    const parts = text.split('/');
    // A02/A31902,1,1: aircraft type, report number again, page and pages
    const header = parts[1]?.match(/^A(\d{3})02,(\d+),(\d+)$/);
    if (parts[0] !== 'A02' || !header) {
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
    let truncatedLastValue: string | undefined;
    let truncatedLastBlockId: string | undefined;
    let reportTruncated = false;

    segments.forEach((part, i) => {
      if (part === '') return;
      const m = part.match(BLOCK);

      // Final segment of a cut report: decode only fields proven complete.
      if (m && !blocks[m[1]] && i === cutIndex) {
        const cutSegment = parseCutSegment(part, BLOCK);
        if (!cutSegment || blocks[cutSegment.id]) {
          unknown.push(part);
          return;
        }
        blocks[cutSegment.id] = cutSegment.fields;
        if (cutSegment.id === 'CC') ccRaw = part;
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
        if (m[1] === 'CC') ccRaw = part;
        return;
      }

      // Not a block id: try to repair a CC registration whose dash was sent
      // as '/' (EI-DEI emits `CCEI/DEI,…`). The repaired block must pass the
      // strict six-field shape, so a date-like value is never accepted.
      if (ccRaw !== undefined && blocks['CC'] && blocks['CC'].length < 6) {
        const repaired = rejoinSplitCc(ccRaw, part);
        const repairedMatch = repaired?.match(BLOCK);
        if (repaired && repairedMatch && repairedMatch[1] === 'CC') {
          blocks['CC'] = this.fields(repairedMatch[2]);
          ccRaw = repaired;
          // The rejoin consumed the cut final segment: the report is still cut.
          if (i === cutIndex) reportTruncated = true;
          return;
        }
      }
      unknown.push(part);
    });
    if (Object.keys(blocks).length === 0 && unknown.length === 0) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    ResultFormatter.raw(
      decodeResult,
      'aircraft_type',
      'ACTYPE',
      'Aircraft Type',
      `A${header[1]}`,
    );
    ResultFormatter.raw(
      decodeResult,
      'page',
      'PAGE',
      'Page',
      `${header[2]} of ${header[3]}`,
      Number(header[2]),
    );

    this.flight(decodeResult, blocks['CC']);
    const config = this.codes(decodeResult, blocks['C1']);
    const iae = blocks['CE']?.[6]?.startsWith('I') ?? false;

    for (const group of GROUPS) {
      const present = group.blocks.filter((b) => blocks[b]);
      if (present.length === 0) continue;
      if (group.cfm && iae) {
        for (const b of present) {
          ResultFormatter.raw(
            decodeResult,
            `iae_${b.toLowerCase()}`,
            b,
            `${b} (IAE layout, unscaled)`,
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
          this.unitField(decodeResult, field, values, config);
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
    this.setDecodeLevel(decodeResult, true);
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

  /** C1: flight phase, CNT, trigger code, unit configuration, bleed and APU flags */
  private codes(
    decodeResult: DecodeResult,
    c1: string[] | undefined,
  ): string | undefined {
    if (!c1) return undefined;
    const [phase, cnt, code, config, ...bleed] = c1;
    if (phase)
      ResultFormatter.raw(
        decodeResult,
        'flight_phase',
        'PH',
        'Flight Phase (PH)',
        phase,
      );
    // constant on unrelated aircraft, so not the report counter it is documented as
    if (cnt)
      ResultFormatter.raw(
        decodeResult,
        'cnt',
        'CNT',
        'CNT (not a report counter)',
        cnt,
      );
    if (code)
      ResultFormatter.raw(
        decodeResult,
        'trigger_code',
        'CODE',
        'Report Trigger Code',
        code,
      );
    if (config) {
      const units = POUNDS.includes(config)
        ? 'pounds'
        : KILOGRAMS.includes(config)
          ? 'kilograms'
          : 'units not sent';
      ResultFormatter.raw(
        decodeResult,
        'unit_config',
        'UNITS',
        'Unit Configuration',
        `${config} (${units})`,
        config,
      );
    }
    if (bleed.length > 0) {
      ResultFormatter.raw(
        decodeResult,
        'bleed_apu',
        'BLEED',
        'Bleed Status and APU',
        bleed.join(','),
      );
    }
    return config;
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
   * Gross weight (x100 lb or x10 kg) and fuel flow per engine (x10 lb/h or x1 kg/h): the unit
   * configuration picks the units. Without a known one the values are shown as sent.
   */
  private unitField(
    decodeResult: DecodeResult,
    field: Field,
    values: string[],
    config: string | undefined,
  ) {
    const weight = field.key === 'gross_weight';
    const scale: Scale | undefined = POUNDS.includes(config ?? '')
      ? weight
        ? { multiplier: 100, decimals: 0, unit: ' lb' }
        : { multiplier: 10, decimals: 0, unit: ' lb/h' }
      : KILOGRAMS.includes(config ?? '')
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
    // A masked coordinate is information sent by the aircraft ("not available"),
    // not an unknown value: report it explicitly instead of leaving it in
    // remaining. An out-of-range coordinate is a different case (invalid value)
    // and stays in remaining.
    if (
      present.some(
        (b) => isMasked(blocks[b][1] ?? '') || isMasked(blocks[b][2] ?? ''),
      )
    ) {
      decodeResult.raw.position = undefined;
      decodeResult.formatted.items.push({
        type: 'aircraft_position',
        code: 'POS',
        label: 'Aircraft Position',
        value: 'not available (masked by aircraft)',
      });
      return;
    }
    const positions = present.map((b) => {
      const lon = blocks[b][1]?.match(/^([EW])(\d{4})$/);
      const lat = blocks[b][2]?.match(/^([NS])(\d{3})$/);
      if (!lon || !lat) return undefined;
      const latitude = (lat[1] === 'S' ? -1 : 1) * (Number(lat[2]) / 10);
      const longitude = (lon[1] === 'W' ? -1 : 1) * (Number(lon[2]) / 10);
      if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        return undefined;
      }
      return { latitude, longitude };
    });
    if (positions.some((p) => p === undefined)) {
      ResultFormatter.unknown(
        decodeResult,
        present.map((b) => `${blocks[b][1]},${blocks[b][2]}`).join(','),
        '/',
      );
      return;
    }
    const valid = positions as { latitude: number; longitude: number }[];
    ResultFormatter.raw(
      decodeResult,
      'position',
      'POS',
      'Aircraft Position',
      valid.map((p) => CoordinateUtils.coordinateString(p)).join(' / '),
      valid[0],
    );
  }
}
