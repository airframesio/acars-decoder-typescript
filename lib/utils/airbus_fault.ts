import { DecodeResult } from '../DecoderPluginInterface';
import {
  AIRBUS_FLIGHT_PHASES,
  parseAirbusFault,
  utcEpoch,
} from './maintenance';
import { ResultFormatter } from './result_formatter';

/** Airbus FWC flight phases, as the two digits after the ATA reference. */
export const FLIGHT_PHASES = AIRBUS_FLIGHT_PHASES;

/**
 * Decodes an Airbus CFDS warning (`WRN/.../WN...`) or failure
 * (`FLR/.../FR...`) message into `result`: the record time, the fault text
 * (as before: `warning_message` / `fault_message`), its ATA reference and
 * system, and on failures the reporting systems (`/ID`). Header fields
 * between the type and the record (`PNRC12860AA07`) and digits after the
 * ATA reference that are not a flight phase 01-10 stay in `remaining`; a
 * phase becomes `raw.flight_phase` (as sent) and a Flight Phase item. Returns false when the text is not one.
 */
export function decodeAirbusFault(
  result: DecodeResult,
  text: string,
  marker: '/WN' | '/FR',
): boolean {
  const at = text.indexOf(marker);
  if (at < 0) return false;
  const parsed = parseAirbusFault(text.substring(at + 1));
  if (!parsed) return false;
  const { fault } = parsed;

  // The header between the message type and the record is not decoded.
  // `.1/WRN/...`: the record type is the second field.
  const fields = text.substring(0, at).split('/');
  const type = fields.findIndex((f) => /(?:WRN|FLR)$/.test(f));
  const header = fields.slice(type + 1);
  if (header.length) ResultFormatter.unknownArr(result, header, '/');

  // YYMMDD; an impossible date (261131) sets no time and stays unread.
  const date = parsed.date;
  const epoch = utcEpoch(
    Number(date.substring(0, 2)),
    Number(date.substring(2, 4)),
    Number(date.substring(4, 6)),
    Number(parsed.clock.substring(0, 2)),
    Number(parsed.clock.substring(2, 4)),
    Number(parsed.clock.substring(4, 6)),
  );
  if (isNaN(epoch)) {
    ResultFormatter.unknown(result, date, '/');
  }

  const recordText = text.substring(at + 1);
  const body = recordText.replace(
    /^(WN|FR)\d{10}(?:\d{2}| {2})\d{6}\d{2,3}/,
    '',
  );
  if (parsed.kind === 'warning') {
    result.raw.warning_message = body;
    result.formatted.items.push({
      type: 'warning',
      code: 'WRN',
      label: 'Warning Message',
      value: body,
    });
  } else {
    result.raw.fault_message = body;
    result.formatted.items.push({
      type: 'fault',
      code: 'FR',
      label: 'Fault Report',
      value: body,
    });
  }

  result.raw.ata = fault.ata;
  result.raw.ata_chapter = fault.ata_chapter;
  result.formatted.items.push({
    type: 'ata',
    code: 'ATA',
    label: 'ATA Reference',
    value: fault.system ? `${fault.ata} (${fault.system})` : fault.ata!,
  });
  if (fault.reported_by) {
    result.raw.reported_by = fault.reported_by;
    result.formatted.items.push({
      type: 'reported_by',
      code: 'ID',
      label: 'Reported By',
      value: fault.reported_by.join(', '),
    });
  }
  if (parsed.unparsed.length)
    ResultFormatter.unknownArr(result, parsed.unparsed, '/');
  if (!isNaN(epoch)) {
    ResultFormatter.timestamp(result, epoch);
  }
  if (fault.flight_phase) {
    // RawFields.flight_phase is the code as sent (`06`).
    result.raw.flight_phase = String(fault.flight_phase).padStart(2, '0');
    result.formatted.items.push({
      type: 'flight_phase',
      code: 'PHASE',
      label: 'Flight Phase',
      value: FLIGHT_PHASES[fault.flight_phase] ?? String(fault.flight_phase),
    });
  }
  return true;
}
