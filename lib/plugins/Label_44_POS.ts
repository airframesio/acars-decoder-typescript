import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

// General Aviation Position Report
export class Label_44_POS extends DecoderPlugin {
  name = 'label-44-pos';

  qualifiers() {
    return {
      labels: ['44'],
      preambles: ['00POS01', '00POS02', '00POS03', 'POS01', 'POS02', 'POS03'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    // Style: POS02,N38338W121179,GRD,KMHR,KPDX,0807,0003,0112,005.1
    // Match: POS02,coords,flight_level_or_ground,departure_icao,arrival_icao,current_date,current_time,eta_time,fuel_in_tons
    // Exactly nine fields: with a tenth, the fields would be read one place off.
    const regex =
      /^[^,]*,(?<unsplit_coords>[^,]*),(?<flight_level_or_ground>[^,]*),(?<departure_icao>[^,]*),(?<arrival_icao>[^,]*),(?<current_date>[^,]*),(?<current_time>[^,]*),(?<eta_time>[^,]*),(?<fuel_in_tons>[^,]*)$/;
    const results = message.text.match(regex);
    if (results?.groups) {
      this.debug(options, 'Position Report: groups', results.groups);

      ResultFormatter.position(
        decodeResult,
        CoordinateUtils.decodeStringCoordinatesDecimalMinutes(
          results.groups.unsplit_coords,
        ),
      );
      const flight_level =
        results.groups.flight_level_or_ground == 'GRD' ||
        results.groups.flight_level_or_ground == '***'
          ? 0
          : Number(results.groups.flight_level_or_ground);

      ResultFormatter.month(
        decodeResult,
        Number(results.groups.current_date.substring(0, 2)),
      );
      ResultFormatter.day(
        decodeResult,
        Number(results.groups.current_date.substring(2, 4)),
      );
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(results.groups.current_time + '00'),
      );

      // TODO: ETA month and Day
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(results.groups.eta_time + '00'),
      );

      // Fields may be padded with spaces; asterisks mean not available.
      const known = (s: string) => {
        const t = s.trim();
        return /^\*+$/.test(t) || t === '' ? undefined : t;
      };
      const fuel = known(results.groups.fuel_in_tons);
      // '---.-' is the airline's "no value", like '*'.
      if (fuel !== undefined && Number.isFinite(Number(fuel))) {
        decodeResult.raw.fuel_in_tons = Number(fuel);
      }

      const departure = known(results.groups.departure_icao);
      if (departure !== undefined) {
        ResultFormatter.departureAirport(decodeResult, departure);
      }
      const arrival = known(results.groups.arrival_icao);
      if (arrival !== undefined) {
        ResultFormatter.arrivalAirport(decodeResult, arrival);
      }
      ResultFormatter.altitude(decodeResult, flight_level * 100);

      this.setDecodeLevel(decodeResult, true, 'full');
      return decodeResult;
    }

    return this.failUnknown(decodeResult, message.text, options);
  }
}
