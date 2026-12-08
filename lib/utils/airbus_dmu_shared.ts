import { DecodeResult } from '../DecoderPluginInterface';

/**
 * What a decoded standard A318-A321 report holds, in the shape the shared fixtures
 * (`testdata/airbus-dmu-fixtures.json`) compare across this decoder, xng and
 * microservice-event-digger. Fields the report does not give are left out.
 */
export interface AirbusDmuExpected {
  /** Report number, two digits (`04`). */
  report?: string;
  name?: string;
  aircraft_type?: string;
  tail?: string;
  month?: number;
  day?: number;
  /** Report clock, seconds after midnight UTC. */
  time?: number;
  departure?: string;
  arrival?: string;
  flight?: string;
  phase?: string;
  trigger?: string;
  trigger_meaning?: string;
  counter?: number;
  previous_report?: string;
  tat?: number;
  altitude?: number;
  cas?: number;
  mach?: number;
  gross_weight?: number;
  gross_weight_unit?: string;
  cg?: number;
  dmu_software?: string;
  parameters: {
    code?: string;
    line?: string;
    name: string;
    value: number;
    unit?: string;
    tentative?: boolean;
  }[];
}

export function airbusDmuExpected(result: DecodeResult): AirbusDmuExpected {
  const raw = result.raw;
  const m = raw.maintenance ?? {};
  const out: Record<string, unknown> = {};
  const set = (key: string, value: unknown) => {
    if (value !== undefined && value !== null) out[key] = value;
  };
  const rep = /^REP0(\d\d)$/.exec(m.report ?? '');
  set('report', rep?.[1]);
  set('name', m.name);
  set('aircraft_type', m.aircraft_type);
  set('tail', raw.tail);
  set('month', raw.month);
  set('day', raw.day);
  set('time', raw.message_timestamp);
  set('departure', raw.departure_icao);
  set('arrival', raw.arrival_icao);
  set('flight', raw.flight_number);
  set('phase', raw.flight_phase);
  set('trigger', raw.trigger_code);
  set('counter', raw.report_counter?.counter);
  set('previous_report', raw.report_counter?.previous_report);
  set('tat', raw.total_air_temperature);
  set('altitude', raw.altitude);
  set('cas', raw.calibrated_airspeed);
  set('mach', raw.mach);
  set('gross_weight', raw.gross_weight);
  set('gross_weight_unit', raw.gross_weight_unit);
  set('cg', raw.center_of_gravity);
  set('dmu_software', raw.dmu_software);
  const trigger = result.formatted.items.find((i) => i.code === 'CODE');
  if (trigger && raw.trigger_code) {
    const meaning = trigger.value.substring(raw.trigger_code.length + 1);
    if (meaning !== '(not identified)') set('trigger_meaning', meaning);
  }
  out.parameters = (m.parameters ?? []).map(
    (p: {
      code?: string;
      line?: string;
      name: string;
      value: number;
      unit?: string;
      tentative?: boolean;
    }) => {
      const q: Record<string, unknown> = {
        code: p.code,
        line: p.line,
        name: p.name,
        value: p.value,
      };
      if (p.unit) q.unit = p.unit;
      if (p.tentative) q.tentative = true;
      return q;
    },
  );
  return out as unknown as AirbusDmuExpected;
}
