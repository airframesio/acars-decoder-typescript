/**
 * Helpers for the `CC` ("flight") block of legacy Airbus ACMS reports
 * (A01/A02/A04 on label H1):
 *
 *   CC<registration>,<date>,<time>,<origin>,<destination>,<flight>
 *
 * Two shapes are present in the corpus: with a registration (six fields) and
 * without one (five fields, date first).
 */

/** Month-day date as sent in the CC block, e.g. `OCT24` or `NOV10`. */
const CC_DATE = /^(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[0-3]\d$/;

/** Six-digit time field as sent in the CC block (not range-checked). */
const CC_TIME_SHAPE = /^\d{6}$/;

/** Six-digit time that is a plausible UTC `HHMMSS` value. */
const CC_TIME_VALUE = /^([01]\d|2[0-3])[0-5]\d[0-5]\d$/;

/** Four-letter ICAO airport code as sent in the CC block. */
const CC_ICAO = /^[A-Z]{4}$/;

/** A field sent as masked / not available, e.g. `XXXXXX` or `------`. */
const MASKED = /^[X-]+$/;

/**
 * Shape accepted for a registration: 3 to 8 characters, uppercase
 * alphanumerics or hyphens, starting with an alphanumeric. The three-character
 * minimum is deliberate: a two-character value such as `EI` is exactly the
 * prefix left behind when a registration dash was sent as `/` (EI-DEI →
 * `CCEI/DEI,…`) and must never become a tail on its own.
 */
const TAIL_SHAPE = /^[A-Z0-9][A-Z0-9-]{2,7}$/;

/**
 * True when `value` is a month-day date as sent in a CC block, e.g. `OCT24`.
 *
 * @param value the field to test.
 * @returns true for `JAN`..`DEC` followed by two day digits.
 */
export function isCcDate(value: string): boolean {
  return CC_DATE.test(value);
}

/**
 * True when `value` is a six-digit time field (range not checked).
 *
 * @param value the field to test.
 * @returns true for exactly six digits.
 */
export function isCcTimeShape(value: string): boolean {
  return CC_TIME_SHAPE.test(value);
}

/**
 * True when `value` is a plausible UTC `HHMMSS` time.
 *
 * @param value the field to test.
 * @returns true for six digits forming a valid 24-hour time.
 */
export function isCcTime(value: string): boolean {
  return CC_TIME_VALUE.test(value);
}

/**
 * True when `value` is a masked / not-available field, e.g. `XXXXXX`.
 *
 * @param value the field to test.
 * @returns true when the value is only `X` and `-` characters.
 */
export function isMasked(value: string): boolean {
  return MASKED.test(value);
}

/**
 * True when `value` may be a registration and must never be mistaken for a
 * date or a masked field.
 *
 * This is a syntactic shape check only: `isCcFields` additionally requires the
 * full six-field flight shape.
 *
 * @param value the candidate registration.
 * @returns true when the value has a registration shape and is not date-like
 *   or masked.
 */
export function isTail(value: string): boolean {
  return (
    value.length > 0 &&
    !isCcDate(value) &&
    !isMasked(value) &&
    TAIL_SHAPE.test(value)
  );
}

/** Fields of a `CC` block classified by position. */
export interface CcBlock {
  /** Registration validated as a tail. */
  registration?: string;
  /** Month-day date, e.g. `OCT24`. */
  date?: string;
  /** UTC time `HHMMSS`. */
  time?: string;
  /** Four-letter ICAO departure airport. */
  origin?: string;
  /** Four-letter ICAO arrival airport. */
  destination?: string;
  /** Flight number / call as sent. */
  flight?: string;
  /**
   * First field when it cannot be a registration (date-like, masked or
   * otherwise invalid). It must never be emitted as a tail.
   */
  firstField?: string;
  /**
   * Fields that were present but failed validation, in transfer order. The
   * caller must show them as remaining rather than silently dropping them.
   */
  invalid: string[];
}

/**
 * Classifies the fields of a `CC` block.
 *
 * The no-registration shape (date first) is recognised only when the first
 * field is a month-day date and at most five fields are present. Everything
 * else is treated as the registration shape. Decoding is positional so a
 * truncated block keeps the fields proven complete; the first field is
 * accepted as a tail when it passes {@link isTail}, whose three-character
 * minimum prevents a lone `CCEI` prefix from becoming `tail="EI"`.
 *
 * @param fields CC fields split on `,`, without the `CC` prefix.
 * @returns the classified block; absent or invalid fields are left undefined
 *   and listed in `invalid`.
 */
export function parseCcFields(fields: string[]): CcBlock {
  if (fields.length === 0) return { invalid: [] };

  // one optional trailing delimiter (`,`) must not change the layout
  // classification; genuine extra values stay in `invalid` below
  if (fields[fields.length - 1] === '') fields = fields.slice(0, -1);
  if (fields.length === 0) return { invalid: [] };

  const first = fields[0].replace(/^\.+/, '');
  const invalid: string[] = [];

  // date-first layout: [date, time, origin, destination, flight]. A date in
  // the second position means registration-first (possibly cut), even with
  // five fields left.
  const secondIsDate = fields[1] !== undefined && isCcDate(fields[1]);

  if (isCcDate(first) && !secondIsDate && fields.length <= 5) {
    if (fields[1] !== undefined && !isCcTimeShape(fields[1])) {
      invalid.push(fields[1]);
    }
    if (fields[2] !== undefined && !CC_ICAO.test(fields[2])) {
      invalid.push(fields[2]);
    }
    if (fields[3] !== undefined && !CC_ICAO.test(fields[3])) {
      invalid.push(fields[3]);
    }
    // extra values beyond the recognized layout are kept, not dropped
    for (let k = 5; k < fields.length; k++) invalid.push(fields[k]);
    return {
      date: first,
      time:
        fields[1] !== undefined && isCcTimeShape(fields[1])
          ? fields[1]
          : undefined,
      origin:
        fields[2] !== undefined && CC_ICAO.test(fields[2])
          ? fields[2]
          : undefined,
      destination:
        fields[3] !== undefined && CC_ICAO.test(fields[3])
          ? fields[3]
          : undefined,
      flight:
        fields[4] !== undefined && fields[4].length > 0 ? fields[4] : undefined,
      invalid,
    };
  }

  const registration = isTail(first) ? first : undefined;
  const firstField =
    registration === undefined && fields[0].length > 0 ? fields[0] : undefined;

  if (fields[1] !== undefined && !isCcDate(fields[1])) {
    invalid.push(fields[1]);
  }
  if (fields[2] !== undefined && !isCcTimeShape(fields[2])) {
    invalid.push(fields[2]);
  }
  if (fields[3] !== undefined && !CC_ICAO.test(fields[3])) {
    invalid.push(fields[3]);
  }
  if (fields[4] !== undefined && !CC_ICAO.test(fields[4])) {
    invalid.push(fields[4]);
  }
  // extra values beyond the six-field layout are kept, not dropped
  for (let k = 6; k < fields.length; k++) invalid.push(fields[k]);

  return {
    registration,
    firstField,
    date:
      fields[1] !== undefined && isCcDate(fields[1]) ? fields[1] : undefined,
    time:
      fields[2] !== undefined && isCcTimeShape(fields[2])
        ? fields[2]
        : undefined,
    origin:
      fields[3] !== undefined && CC_ICAO.test(fields[3])
        ? fields[3]
        : undefined,
    destination:
      fields[4] !== undefined && CC_ICAO.test(fields[4])
        ? fields[4]
        : undefined,
    flight:
      fields[5] !== undefined && fields[5].length > 0 ? fields[5] : undefined,
    invalid,
  };
}

/**
 * True when a CC block without a readable registration or date is still an
 * intact line, so the report below it can be trusted. Two forms are sent:
 *
 *   - masked: `XXXXXX,XXXXX,170902,XXXX,XXXX,XXXX` (time and flight may be set)
 *   - a comma in place of one character of the registration, which gives one
 *     field too many: `N4,62J,NOV05,000825,KBOS,EGLL,1620`. The character is
 *     lost, so the registration can not be restored.
 *
 * Any other value means the line was damaged on the way (`B....R,52,000068`).
 *
 * @param fields CC fields split on `,`, without the `CC` prefix.
 * @returns true when every field after the registration has its usual shape.
 */
export function isUnreadableButIntactCc(fields: string[]): boolean {
  const comma = fields.length === 7;
  if (!comma && fields.length !== 6) return false;
  const registration = fields.slice(0, comma ? 2 : 1);
  const [date, time, origin, destination, flight] = fields.slice(
    registration.length,
  );
  return (
    (comma
      ? registration.every((f) => f !== '') &&
        // the lost character still counts for the length and shape
        isTail(registration.join('0')) &&
        (isCcDate(date) || isMasked(date))
      : isMasked(registration[0]) && isMasked(date)) &&
    (isCcTime(time) || isMasked(time)) &&
    [origin, destination].every((f) => CC_ICAO.test(f) || isMasked(f)) &&
    (/^\d{1,4}[A-Z]?$/.test(flight) || isMasked(flight))
  );
}

/**
 * True for the strict six-field flight shape used to accept a repaired split
 * registration: valid tail, month-day date, six-digit time, two four-letter
 * ICAO codes and a non-empty flight.
 *
 * @param fields the six CC fields, in transfer order.
 * @returns true when every position matches the strict shape.
 */
export function isCcFields(fields: string[]): boolean {
  return (
    fields.length === 6 &&
    isTail(fields[0]) &&
    isCcDate(fields[1]) &&
    isCcTimeShape(fields[2]) &&
    CC_ICAO.test(fields[3]) &&
    CC_ICAO.test(fields[4]) &&
    fields[5].length > 0
  );
}

/**
 * Prefix shape check for a cut split-CC continuation: every field present is
 * validated at its position (tail, date, time, two ICAO codes, flight), and
 * at least a registration and a date must be present. Used when the
 * 220-character limit cut the report inside a split CC block: the fields
 * before the cut are proven complete, the last one may be partial.
 *
 * @param fields the CC fields proven complete, in transfer order (2 to 6).
 * @returns true when every present position matches the strict shape.
 */
export function isCcFieldsPrefix(fields: string[]): boolean {
  if (fields.length < 2 || fields.length > 6) return false;
  if (!isTail(fields[0]) || !isCcDate(fields[1])) return false;
  if (fields.length > 2 && !isCcTimeShape(fields[2])) return false;
  if (fields.length > 3 && !CC_ICAO.test(fields[3])) return false;
  if (fields.length > 4 && !CC_ICAO.test(fields[4])) return false;
  if (fields.length > 5 && fields[5].length === 0) return false;
  return true;
}

/**
 * Repairs a CC registration whose dash was sent as `/`, e.g. the airframe
 * EI-DEI emits `CCEI/DEI,OCT24,…`. Because reports are split on `/`, the raw
 * CC segment is `CCEI` and the following segment is `DEI,OCT24,…`.
 *
 * The repair is accepted only when the joined fields form the strict
 * six-field shape after replacing the `/` with `-`, so a date-like or
 * malformed value can never be accepted (≈0 false positives).
 *
 * @param ccRaw raw CC segment already parsed, e.g. `CCEI` (no comma).
 * @param segment following segment that matched no known block, e.g.
 *   `DEI,OCT24,…`.
 * @returns the repaired CC segment (`CCEI-DEI,OCT24,…`) or undefined when the
 *   shape does not validate.
 */
export function rejoinSplitCc(
  ccRaw: string,
  segment: string,
): string | undefined {
  if (!/^CC[^,]*$/.test(ccRaw)) return undefined;
  const joined = `${ccRaw}/${segment}`;
  const match = joined.match(/^CC(.*)$/);
  if (!match) return undefined;
  const fields = match[1].split(',');
  if (fields[fields.length - 1] === '') fields.pop();
  if (fields.length === 0) return undefined;
  fields[0] = fields[0].replace('/', '-');
  return isCcFields(fields) ? `CC${fields.join(',')}` : undefined;
}

/** A repaired split CC: the joined segment, plus the cut last value if any. */
export interface CcRepair {
  /** Repaired CC segment, e.g. `CCEI-DEI,NOV10,072926,EIDW,EDDM,0000`. */
  section: string;
  /**
   * When the report was cut inside the continuation, the possibly partial
   * last value (undefined when the cut fell right after a comma).
   */
  truncatedLastValue?: string;
}

/**
 * Cut-aware variant of {@link rejoinSplitCc}: in a complete report the joined
 * fields must pass the strict six-field shape; when the report was cut, only
 * the fields proven complete are kept (see {@link isCcFieldsPrefix}) and the
 * possibly partial last value is reported separately.
 *
 * @param ccRaw raw CC segment, e.g. `CCEI` (no comma).
 * @param segment the following segment, e.g. `DEI,NOV10,07292`.
 * @param cut true when the message does not end with `/` or `:`.
 */
export function repairSplitCc(
  ccRaw: string,
  segment: string,
  cut: boolean,
): CcRepair | undefined {
  if (!/^CC[^,]*$/.test(ccRaw)) return undefined;
  const joined = `${ccRaw}/${segment}`;
  const match = joined.match(/^CC(.*)$/);
  if (!match) return undefined;
  const fields = match[1].split(',');
  if (fields[fields.length - 1] === '') fields.pop();
  if (fields.length === 0) return undefined;
  fields[0] = fields[0].replace('/', '-');
  if (!cut) {
    return isCcFields(fields)
      ? { section: `CC${fields.join(',')}` }
      : undefined;
  }
  const endsComma = segment.endsWith(',');
  const body = endsComma ? fields : fields.slice(0, -1);
  if (!isCcFieldsPrefix(body)) return undefined;
  return {
    section: `CC${body.join(',')}`,
    truncatedLastValue: endsComma ? undefined : fields[fields.length - 1],
  };
}

/** A known block recovered from the cut final segment of a report. */
export interface CutSegment {
  /** Block identifier captured by the caller's regex, e.g. `EE`. */
  id: string;
  /** Fields proven complete: all but the possibly partial last value. */
  fields: string[];
  /**
   * Raw last value when the segment was cut mid-value (no trailing comma).
   * Undefined when the segment ended on a comma, i.e. the last field is
   * complete and nothing was cut mid-field.
   */
  truncatedLastValue?: string;
}

/**
 * Parses the final segment of a report cut by the 220-character ARINC 618
 * block limit.
 *
 * Golden rule: every field before the last comma is complete; only the last
 * one may be a partial value (`7` may really be `7XX`). The partial value is
 * therefore never decoded: it is returned raw in `truncatedLastValue`.
 *
 * @param part the final raw segment, without the report header.
 * @param block regex whose group 1 is the block id and group 2 the remainder,
 *   e.g. `/^(CC|C1|…)(.*)$/`.
 * @returns the recovered block, or undefined when the segment carries no block
 *   id or no complete field.
 */
export function parseCutSegment(
  part: string,
  block: RegExp,
): CutSegment | undefined {
  const match = part.match(block);
  if (!match) return undefined;
  const fields = match[2].split(',');
  if (fields[fields.length - 1] === '') fields.pop();
  let truncatedLastValue: string | undefined;
  if (!part.endsWith(',') && fields.length > 0) {
    truncatedLastValue = fields.pop();
  }
  // a recognized block whose only value was cut mid-field is still reported,
  // with its id and partial value, so the caller can flag the truncation
  if (fields.length === 0 && truncatedLastValue === undefined) return undefined;
  return { id: match[1], fields, truncatedLastValue };
}
