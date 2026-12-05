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

    // Older versions still expose the recognized header, without claiming
    // their unresolved station/status body is a complete version-2 decode.
    const older = message.text.match(/^0([01])X([AS])/);
    if (older) {
      decodeResult.raw.preamble = message.text.slice(0, 4);
      decodeResult.raw.version = Number(older[1]);
      decodeResult.raw.network = older[2];
      decodeResult.formatted.items.push(
        {
          type: 'network',
          code: 'NETT',
          label: 'Network',
          value: older[2] === 'A' ? 'ARINC' : 'SITA',
        },
        { type: 'version', code: 'VER', label: 'Version', value: older[1] },
      );
      decodeResult.remaining.text = message.text.slice(4) || message.text;
      this.setDecodeLevel(decodeResult, true, 'partial');
      return decodeResult;
    }
    // Station positions are DDMM / DDDMM, not hundredths of a degree.
    // Keep the fixed widths: the digit before DDMM is the station number.
    const match = message.text.match(
      /^02X([AS])([A-Z0-9]{3})([A-Z0-9]{4})(\d)(\d{2})(\d{2})([NS])(\d{3})(\d{2})([EW])([VB])(\d{6})\/([^\r\n]*)\s*$/,
    );
    if (!match) return this.failUnknown(decodeResult, message.text, options);
    const [
      ,
      network,
      iata,
      icao,
      station,
      latDeg,
      latMin,
      latDir,
      lonDeg,
      lonMin,
      lonDir,
      separator,
      frequency,
      suffix,
    ] = match;
    const latitude = Number(latDeg) + Number(latMin) / 60;
    const longitude = Number(lonDeg) + Number(lonMin) / 60;
    if (
      Number(latMin) >= 60 ||
      Number(lonMin) >= 60 ||
      latitude > 90 ||
      longitude > 180 ||
      Number(frequency) < 118000 ||
      Number(frequency) > 137000
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    decodeResult.raw.preamble = message.text.substring(0, 4);
    decodeResult.raw.version = 2;
    decodeResult.raw.network = network;
    decodeResult.raw.groundStation = {
      number: station,
      iataCode: iata,
      icaoCode: icao,
      coordinates: {
        latitude: latitude * (latDir === 'S' ? -1 : 1),
        longitude: longitude * (lonDir === 'W' ? -1 : 1),
      },
    };
    decodeResult.raw.vdlFrequency = Number(frequency) / 1000;
    // B is observed but its meaning is unverified; retain it without a band claim.
    if (separator !== 'V') decodeResult.remaining.text = separator;
    if (suffix && suffix !== 'ARINC' && suffix !== 'SITA') {
      decodeResult.remaining.text =
        (decodeResult.remaining.text || '') + '/' + suffix;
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
      if (decodeResult.raw.groundStation.coordinates.latitude !== undefined) {
        decodeResult.formatted.items.push({
          type: 'coordinates',
          code: 'COORD',
          label: 'Ground Station Location',
          value: `${decodeResult.raw.groundStation.coordinates.latitude}, ${decodeResult.raw.groundStation.coordinates.longitude}`,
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
    this.setDecodeLevel(decodeResult, true);

    return decodeResult;
  }
}
