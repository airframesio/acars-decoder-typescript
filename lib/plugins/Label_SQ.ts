import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';

export class Label_SQ extends DecoderPlugin {
  name = 'label-sq';

  qualifiers() {
    return {
      labels: ['SQ'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Ground Station Squitter');

    decodeResult.raw.preamble = message.text.substring(0, 4);
    decodeResult.raw.version = Number(message.text.substring(1, 2));
    decodeResult.raw.network = message.text.substring(3, 4);

    let coordinates: { latitude: number; longitude: number } | undefined;

    if (decodeResult.raw.version === 2) {
      const regex =
        /0(\d)X(?<org>\w)(?<iata>\w\w\w)(?<icao>\w\w\w\w)(?<station>\d)(?<lat>\d+)(?<latd>[NS])(?<lng>\d+)(?<lngd>[EW])V(?<vfreq>\d+)\/.*/;
      const result = message.text.match(regex);

      if (result?.groups && result.length >= 8) {
        coordinates = {
          latitude:
            (Number(result.groups.lat) / 100) *
            (result.groups.latd === 'S' ? -1 : 1),
          longitude:
            (Number(result.groups.lng) / 100) *
            (result.groups.lngd === 'W' ? -1 : 1),
        };
        decodeResult.raw.groundStation = {
          number: result.groups.station,
          iataCode: result.groups.iata,
          icaoCode: result.groups.icao,
          coordinates,
        };
        decodeResult.raw.vdlFrequency = Number(result.groups.vfreq) / 1000.0;
      }
    }

    var formattedNetwork = 'Unknown';
    if (decodeResult.raw.network == 'A') {
      formattedNetwork = 'ARINC';
    } else if (decodeResult.raw.network == 'S') {
      formattedNetwork = 'SITA';
    }
    decodeResult.formatted.items = [
      {
        type: 'network',
        code: 'NETT',
        label: 'Network',
        value: formattedNetwork,
      },
      {
        type: 'version',
        code: 'VER',
        label: 'Version',
        value: String(decodeResult.raw.version),
      },
    ];

    if (decodeResult.raw.groundStation) {
      if (
        decodeResult.raw.groundStation.icaoCode &&
        decodeResult.raw.groundStation.number
      ) {
        decodeResult.formatted.items.push({
          type: 'ground_station',
          code: 'GNDSTN',
          label: 'Ground Station',
          value: `${decodeResult.raw.groundStation.icaoCode}${decodeResult.raw.groundStation.number}`,
        });
      }
      if (decodeResult.raw.groundStation.iataCode) {
        decodeResult.formatted.items.push({
          type: 'iataCode',
          code: 'IATA',
          label: 'IATA',
          value: decodeResult.raw.groundStation.iataCode,
        });
      }
      if (decodeResult.raw.groundStation.icaoCode) {
        decodeResult.formatted.items.push({
          type: 'icaoCode',
          code: 'ICAO',
          label: 'ICAO',
          value: decodeResult.raw.groundStation.icaoCode,
        });
      }
      if (
        coordinates &&
        Number.isFinite(coordinates.latitude) &&
        Number.isFinite(coordinates.longitude)
      ) {
        decodeResult.formatted.items.push({
          type: 'coordinates',
          code: 'COORD',
          label: 'Ground Station Location',
          value: `${coordinates.latitude}, ${coordinates.longitude}`,
        });
      }
      if (decodeResult.raw.groundStation.airport) {
        decodeResult.formatted.items.push({
          type: 'airport',
          code: 'APT',
          label: 'Airport',
          value: `${decodeResult.raw.groundStation.airport.name} (${decodeResult.raw.groundStation.airport.icao}) in ${decodeResult.raw.groundStation.airport.location}`,
        });
      }
    }

    if (decodeResult.raw.vdlFrequency) {
      decodeResult.formatted.items.push({
        type: 'vdlFrequency',
        code: 'VDLFRQ',
        label: 'VDL Frequency',
        value: `${decodeResult.raw.vdlFrequency} MHz`,
      });
    }
    this.setDecodeLevel(decodeResult, true, 'full');

    return decodeResult;
  }
}
