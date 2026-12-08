import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// Delta, Endeavor and Republic reports on short labels share the header of
// the Delta OOOI reports (Label_10Through15_Delta_OOOI):
//   '<DD><HH><label> <origin> <destination><n> /FN <flight> <body>'
//   '070539 KATL EDDF8 /FN 0028 0710 /TCI'      label 39
//   '070532 KBOS EHAM9 /FN 0172 22L'            label 32
//   '070524 KSEA KLAX7 /FN 1123'                label 24
//   '070539 BNA LGA3 0625 N'                    Endeavor, IATA airports
// The day can be blank (one or two spaces) and the airports left out
// ('08054J 6 ...'). The hour and the digit after the airports are not
// understood and stay in remaining.
// What the label 24, 32, 39 and 44 bodies mean is not known: they stay in
// remaining. Bodies that are understood:
//   4J doors   '/L1 DOOR OPEN 055912' (Republic) or '0412PO055611 PAX LEFT'
//              (Delta: flight, then P passenger / C cargo / G service door,
//              O open / C closed, then the time and the door's name: one or
//              two words on every sample; the kind letter and anything after
//              the name stay in remaining)
//   4T IN      'GPS IN :054410 BSDO :037 IN TIME :055502 ALT GPS IN :055201'
//   30         free text
const HEADER_REGEX =
  /^(?<day>0[1-9]|[12]\d|3[01]| {1,2})(?<hour>[01]\d|2[0-3])(?<label>[0-9A-Z]{2}) (?:(?<origin>[A-Z]{3,4}) (?<destination>[A-Z]{3,4}))?(?<n>\d)(?: \/FN (?<flight>\d{1,4}))?(?<rest>(?: [\s\S]*)?)$/;

const REPUBLIC_DOOR_REGEX =
  /^\/(?<door>[A-Z0-9]+) DOOR (?<state>OPEN|CLSD) (?<time>(?:[01]\d|2[0-3])[0-5]\d[0-5]\d)$/;
const DELTA_DOOR_REGEX =
  /^(?<flight>\d{4})?(?<kind>[PCG])(?<state>[OC])(?<time>(?:[01]\d|2[0-3])[0-5]\d[0-5]\d) (?<door>[A-Z0-9]+(?: [A-Z]+)?)(?: +(?<tail>\S.*))?$/;
const IN_TIME_REGEX = / ?IN TIME :((?:[01]\d|2[0-3])[0-5]\d[0-5]\d)/;

export class Label_Delta_Header extends DecoderPlugin {
  name = 'label-delta-header';

  qualifiers() {
    return {
      labels: ['24', '30', '32', '39', '44', '4J', '4T'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Flight Report');

    const header = HEADER_REGEX.exec(message.text)?.groups;
    if (!header || header.label !== message.label) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const rest = header.rest.trim();

    // Read the body first, so that a body that does not fit leaves the
    // message to the plugins after this one.
    let door:
      | { name: string; state: string; time: string; extra: string[] }
      | undefined;
    let bodyFlight: string | undefined;
    if (message.label === '4J') {
      const r = REPUBLIC_DOOR_REGEX.exec(rest)?.groups;
      const d = DELTA_DOOR_REGEX.exec(rest)?.groups;
      if (r) {
        door = { name: r.door, state: r.state, time: r.time, extra: [] };
      } else if (d) {
        door = {
          name: d.door,
          state: d.state === 'O' ? 'OPEN' : 'CLSD',
          time: d.time,
          extra: [d.kind, ...(d.tail ? [d.tail.trim()] : [])],
        };
        bodyFlight = d.flight;
      } else {
        return this.failUnknown(decodeResult, message.text, options);
      }
    }

    const day = header.day.trim();
    if (day !== '') {
      ResultFormatter.day(decodeResult, Number(day));
    }
    if (header.origin) {
      const kind = (code: string) => (code.length === 3 ? 'IATA' : 'ICAO');
      ResultFormatter.departureAirport(
        decodeResult,
        header.origin,
        kind(header.origin),
      );
      ResultFormatter.arrivalAirport(
        decodeResult,
        header.destination,
        kind(header.destination),
      );
    }
    ResultFormatter.unknown(decodeResult, header.hour);
    ResultFormatter.unknown(decodeResult, header.n);
    // An all-zero /FN is no flight: fall back to the door body's flight.
    const flight = [header.flight, bodyFlight].find(
      (f) => f !== undefined && !/^0+$/.test(f),
    );
    if (flight !== undefined) {
      ResultFormatter.flightNumber(decodeResult, String(Number(flight)));
    }

    if (door) {
      decodeResult.formatted.description = 'Door Event';
      ResultFormatter.door_event(decodeResult, door.name, door.state);
      door.extra.forEach((v) => ResultFormatter.unknown(decodeResult, v));
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(door.time),
      );
    } else if (message.label === '4T' && IN_TIME_REGEX.test(rest)) {
      const m = IN_TIME_REGEX.exec(rest)!;
      decodeResult.formatted.description = 'In Gate Report';
      ResultFormatter.in(decodeResult, DateTimeUtils.convertHHMMSSToTod(m[1]));
      // The GPS times and BSDO are not understood.
      const left = rest.replace(m[0], '').replace(/\s+/g, ' ').trim();
      if (left !== '') {
        ResultFormatter.unknown(decodeResult, left);
      }
    } else if (message.label === '30' && rest !== '') {
      decodeResult.formatted.description = 'Free Text';
      ResultFormatter.text(decodeResult, rest);
    } else if (rest !== '') {
      ResultFormatter.unknown(decodeResult, rest);
    }

    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
