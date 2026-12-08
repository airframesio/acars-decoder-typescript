import { DateTimeUtils } from '../DateTimeUtils';
import { DecodeResult } from '../DecoderPluginInterface';
import { ResultFormatter } from './result_formatter';

// What follows the time in an OUT/OFF/ON/IN report on labels QP, QQ, QR and
// QS (`<dep4><arr4><hhmm>`): a four-character fuel field (hundreds, pounds at
// American), then on American an operations station and slash fields.
//
//   KSEAKMSP0010 0195 --OS KMSP /OPN0147/DO 0012/PB 0010/CO ----/PO 0012/MS 0011/APH 0170558
//   KPHXKDFW0442 0186      OS KDFW /DC 0439/PB 0442/CC 0439/PC 0438/APH 0146218
//   KDFWKDSM0417 OS KDSM /FUL 146/MO 0400
//
// DC/DO door closed/opened, PB parking brake (released on OUT, set on IN),
// CC/CO cargo door closed/opened, MO/MS engine start/shutdown (MO comes a
// minute or two after OUT, MS with IN), FUL fuel (the same value as the fuel
// field), APH cumulative APU time (HHHHHMM, or six digits in tenths of an
// hour; 0000000 when not reported). `----` is a field not reported. OPN, PC
// and PO are not understood and stay unknown.
//
// Ports: xng `crates/xng-acars/src/qseries.rs`, microservice-event-digger
// `pkg/handlers/qseries_tail.go`; all three test
// `testdata/qseries-fixtures.json`.

export interface QSeriesTail {
  /** Fuel, already multiplied by 100. */
  fuel?: number;
  station?: string;
  /** hhmm or hhmmss. */
  doorClosed?: string;
  doorOpen?: string;
  parkingBrake?: string;
  cargoClosed?: string;
  cargoOpen?: string;
  engineStart?: string;
  engineStop?: string;
  apuMinutes?: number;
  flight?: string;
  /** Text not understood, '' when everything was read. */
  remaining: string;
}

const TIME_TAGS: Record<string, keyof QSeriesTail> = {
  DC: 'doorClosed',
  DO: 'doorOpen',
  PB: 'parkingBrake',
  CC: 'cargoClosed',
  CO: 'cargoOpen',
  MO: 'engineStart',
  MS: 'engineStop',
};

/** `0439`, `043912` or `04:39:12` as hhmm[ss]; undefined when not a clock. */
function clock(value: string): string | undefined {
  if (!/^\d\d:?\d\d(?::?\d\d)?$/.test(value)) {
    return undefined;
  }
  const v = value.replace(/:/g, '');
  const h = Number(v.substring(0, 2));
  const m = Number(v.substring(2, 4));
  const s = v.length === 6 ? Number(v.substring(4, 6)) : 0;
  if (h > 23 || m > 59 || s > 59) {
    return undefined;
  }
  return v;
}

/** The fuel field: four characters, digits right aligned, or `----`. */
function fuelField(tail: string): { fuel?: number; length: number } {
  const f = tail.substring(0, 4);
  if (f.length !== 4 || !(/^ *\d+$/.test(f) || f === '----')) {
    return { length: 0 };
  }
  const next = tail.substring(4);
  if (next !== '' && !/^[\s/-]/.test(next) && !next.startsWith('OS ')) {
    // more digits follow: some other layout
    return { length: 0 };
  }
  return { fuel: f === '----' ? undefined : Number(f) * 100, length: 4 };
}

export function parseQSeriesTail(tail: string): QSeriesTail {
  const out: QSeriesTail = { remaining: '' };
  const unknown: string[] = [];

  const fuel = fuelField(tail);
  out.fuel = fuel.fuel;
  let rest = tail.substring(fuel.length).replace(/^[\s-]+/, '');

  const station = rest.match(/^OS ([A-Z0-9]{3,4})(?=[ /]|$) ?/);
  if (station) {
    out.station = station[1];
    rest = rest.substring(station[0].length).replace(/^[\s-]+/, '');
  }

  const slash = rest.indexOf('/');
  const prefix = (slash < 0 ? rest : rest.substring(0, slash)).trim();
  if (prefix) {
    unknown.push(prefix);
  }
  const items = slash < 0 ? [] : rest.substring(slash + 1).split('/');

  for (const item of items) {
    const m = item.match(/^([A-Z]{2,3}|[A-Z]\d)(.*)$/s);
    const value = m ? m[2].trim().replace(/,+$/, '').trim() : '';
    const tag = m ? m[1] : '';
    let understood = false;

    if (tag in TIME_TAGS) {
      const c = clock(value);
      if (value === '----') {
        understood = true;
      } else if (c) {
        (out as unknown as Record<string, string>)[TIME_TAGS[tag]] = c;
        understood = true;
      }
    } else if (tag === 'FUL') {
      if (value === '----') {
        understood = true;
      } else if (/^\d+$/.test(value)) {
        if (out.fuel === undefined) {
          out.fuel = Number(value) * 100;
        }
        understood = true;
      }
    } else if (tag === 'APH') {
      if (/^0+$/.test(value) && value.length >= 6) {
        understood = true;
      } else if (/^\d{7}$/.test(value) && Number(value.substring(5)) < 60) {
        out.apuMinutes =
          Number(value.substring(0, 5)) * 60 + Number(value.substring(5));
        understood = true;
      } else if (/^\d{6}$/.test(value)) {
        out.apuMinutes = Number(value) * 6;
        understood = true;
      }
    } else if (tag === 'FN') {
      if (/^[A-Z0-9]{3,8}$/.test(value)) {
        out.flight = value;
        understood = true;
      }
    }

    if (!understood) {
      unknown.push('/' + item.trimEnd());
    }
  }

  out.remaining = unknown.join('');
  return out;
}

function timeItem(
  decodeResult: DecodeResult,
  key: string,
  code: string,
  label: string,
  value: string | undefined,
) {
  if (value === undefined) {
    return;
  }
  const tod = DateTimeUtils.convertHHMMSSToTod(value);
  ResultFormatter.raw(
    decodeResult,
    key,
    code,
    label,
    DateTimeUtils.timestampToString(tod),
    tod,
  );
}

/** Decodes the tail of a QP/QQ/QR/QS report into `decodeResult`. */
export function decodeQSeriesTail(
  decodeResult: DecodeResult,
  label: string,
  tail: string,
) {
  const t = parseQSeriesTail(tail);
  if (t.fuel !== undefined) {
    ResultFormatter.currentFuel(decodeResult, t.fuel);
  }
  if (t.station) {
    ResultFormatter.raw(
      decodeResult,
      'ops_station',
      'STN',
      'Station',
      t.station,
    );
  }
  if (t.flight) {
    ResultFormatter.flightNumber(decodeResult, t.flight);
  }
  timeItem(decodeResult, 'door_closed_time', 'DC', 'Door Closed', t.doorClosed);
  timeItem(decodeResult, 'door_open_time', 'DO', 'Door Opened', t.doorOpen);
  const brake =
    label === 'QP'
      ? 'Parking Brake Released'
      : label === 'QS'
        ? 'Parking Brake Set'
        : 'Parking Brake';
  timeItem(decodeResult, 'parking_brake_time', 'PB', brake, t.parkingBrake);
  timeItem(
    decodeResult,
    'cargo_door_closed_time',
    'CC',
    'Cargo Door Closed',
    t.cargoClosed,
  );
  timeItem(
    decodeResult,
    'cargo_door_open_time',
    'CO',
    'Cargo Door Opened',
    t.cargoOpen,
  );
  if (t.engineStart !== undefined) {
    ResultFormatter.engineStart(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(t.engineStart),
    );
  }
  if (t.engineStop !== undefined) {
    ResultFormatter.engineStop(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(t.engineStop),
    );
  }
  if (t.apuMinutes !== undefined) {
    const h = Math.floor(t.apuMinutes / 60);
    const m = t.apuMinutes % 60;
    ResultFormatter.raw(
      decodeResult,
      'apu_minutes',
      'APH',
      'APU Hours',
      `${h}:${m.toString().padStart(2, '0')}`,
      t.apuMinutes,
    );
  }
  if (t.remaining) {
    ResultFormatter.unknown(decodeResult, t.remaining);
  }
}
