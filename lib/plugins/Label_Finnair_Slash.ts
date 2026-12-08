import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// Finnair and Norra (FIN callsign) slash reports:
//   '/AY1173/OFF01/081226/EFHK/EPKK//2JK0 0601/71/0151/0000/'   label 12
//   '/FIN7K/ETA01/081226/ESSA/EFHK /EFHK/2JK0 0633//'          label 2D
// flight or callsign, report and version, date DDMMYY, departure, arrival,
// the ETA station (empty on OFF; kept in remaining when it is not the
// arrival), then a four character code ('2JK0' on
// every sample, not understood) and the event time. The fields after the
// time are not understood either.
const REPORT_REGEX =
  /^\/(?<flight>[A-Z0-9]{3,7})\/(?<event>OUT|OFF|ONN|INN|ETA)0\d\/(?<day>0[1-9]|[12]\d|3[01])(?<month>0[1-9]|1[0-2])(?<year>\d{2})\/(?<origin>[A-Z]{4})\/(?<destination>[A-Z]{4}) ?\/(?<station>[A-Z]{4})?\/(?<code>[A-Z0-9]{4}) (?<time>(?:[01]\d|2[0-3])[0-5]\d)\/(?<rest>.*)$/s;

const DESCRIPTIONS: Record<string, string> = {
  OUT: 'Out of Gate Report',
  OFF: 'Takeoff Report',
  ONN: 'Landing Report',
  INN: 'In Gate Report',
  ETA: 'ETA Report',
};

export class Label_Finnair_Slash extends DecoderPlugin {
  name = 'label-finnair-slash';

  qualifiers() {
    return {
      labels: ['11', '12', '13', '14', '2D'],
      preambles: ['/AY', '/FIN'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Flight Report');
    const g = REPORT_REGEX.exec(message.text)?.groups;
    const year = 2000 + Number(g?.year);
    const utc =
      g && new Date(Date.UTC(year, Number(g.month) - 1, Number(g.day)));
    if (!g || !utc || utc.getUTCDate() !== Number(g.day)) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    decodeResult.formatted.description = DESCRIPTIONS[g.event];
    if (g.flight.startsWith('FIN')) {
      ResultFormatter.callsign(decodeResult, g.flight);
    } else {
      ResultFormatter.flightNumber(decodeResult, g.flight);
    }
    ResultFormatter.day(decodeResult, Number(g.day));
    ResultFormatter.month(decodeResult, Number(g.month));
    decodeResult.raw.year = year;
    ResultFormatter.departureAirport(decodeResult, g.origin);
    ResultFormatter.arrivalAirport(decodeResult, g.destination);
    const tod = DateTimeUtils.convertHHMMSSToTod(g.time);
    switch (g.event) {
      case 'OUT':
        ResultFormatter.out(decodeResult, tod);
        break;
      case 'OFF':
        ResultFormatter.off(decodeResult, tod);
        break;
      case 'ONN':
        ResultFormatter.on(decodeResult, tod);
        break;
      case 'INN':
        ResultFormatter.in(decodeResult, tod);
        break;
      case 'ETA':
        ResultFormatter.eta(decodeResult, tod);
        break;
    }
    if (g.station && g.station !== g.destination) {
      ResultFormatter.unknown(decodeResult, g.station);
    }
    ResultFormatter.unknown(decodeResult, g.code);
    const rest = g.rest.trim();
    if (rest.replace(/\//g, '') !== '') {
      ResultFormatter.unknown(decodeResult, rest);
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
