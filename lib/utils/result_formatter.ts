import { DecodeResult } from '../DecoderPluginInterface';
import { CoordinateUtils } from './coordinate_utils';
import { MissionNumber, MissionNumberUtils } from './mission_number';
import { DateTimeUtils } from '../DateTimeUtils';
import { RouteUtils } from './route_utils';
import { Route } from '../types/route';
import { RunwayLandingData } from '../types/runway_landing_data';
import { TrackPoint } from '../types/track_point';
import { Wind } from '../types/wind';
import { WeatherObservation } from '../types/weather_observation';
import { Loadsheet } from './loadsheet';
import { CpdlcRaw } from './fans_cpdlc';

/**
 * Class to format the results of common fields
 */
export class ResultFormatter {
  static route(decodeResult: DecodeResult, route: Route) {
    decodeResult.raw.route = route;
    decodeResult.formatted.items.push({
      type: 'aircraft_route',
      code: 'ROUTE',
      label: 'Aircraft Route',
      value: RouteUtils.routeToString(route),
    });
  }

  static state_change(decodeResult: DecodeResult, from: string, to: string) {
    decodeResult.raw.state_change = {
      from: from,
      to: to,
    };
    from = RouteUtils.formatFlightState(from);
    to = RouteUtils.formatFlightState(to);
    decodeResult.formatted.items.push({
      type: 'state_change',
      code: 'STATE_CHANGE',
      label: 'State Change',
      value: `${from} -> ${to}`,
    });
  }

  static door_event(decodeResult: DecodeResult, name: string, state: string) {
    decodeResult.raw.door_event = {
      door: name,
      state: state,
    };

    decodeResult.formatted.items.push({
      type: 'door_event',
      code: 'DOOR',
      label: 'Door Event',
      value: `${name} ${state}`,
    });
  }

  static position(
    decodeResult: DecodeResult,
    value: { latitude: number; longitude: number } | undefined,
  ) {
    if (!value || isNaN(value.latitude) || isNaN(value.longitude)) {
      return;
    }
    decodeResult.raw.position = value;
    decodeResult.formatted.items.push({
      type: 'aircraft_position',
      code: 'POS',
      label: 'Aircraft Position',
      value: CoordinateUtils.coordinateString(value),
    });
  }

  /**
   * A position in degrees and decimal minutes (N38241W081357). One that cannot
   * be read is kept in remaining, unless it was not sent (blank, `*` or `-`).
   */
  static positionDecimalMinutes(decodeResult: DecodeResult, value: string) {
    const position =
      CoordinateUtils.decodeStringCoordinatesDecimalMinutes(value);
    if (position) {
      ResultFormatter.position(decodeResult, position);
    } else if (!/^[\s*-]*$/.test(value)) {
      ResultFormatter.unknown(decodeResult, value);
    }
  }

  static altitude(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.altitude = value;
    decodeResult.formatted.items.push({
      type: 'altitude',
      code: 'ALT',
      label: 'Altitude',
      value: `${decodeResult.raw.altitude} feet`,
    });
  }

  static flightNumber(decodeResult: DecodeResult, value: string) {
    if (value.length === 0) {
      return;
    }
    decodeResult.raw.flight_number = value;
    decodeResult.formatted.items.push({
      type: 'flight_number',
      code: 'FLIGHT',
      label: 'Flight Number',
      value: decodeResult.raw.flight_number,
    });
  }

  /** AMC mission number from a military /ID field */
  static missionNumber(decodeResult: DecodeResult, mission: MissionNumber) {
    decodeResult.raw.mission = mission;
    decodeResult.formatted.items.push({
      type: 'mission_number',
      code: 'MSN',
      label: 'Mission Number',
      value: MissionNumberUtils.format(mission),
    });
  }

  static callsign(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.callsign = value;
    decodeResult.formatted.items.push({
      type: 'callsign',
      code: 'CALLSIGN',
      label: 'Callsign',
      value: decodeResult.raw.callsign,
    });
  }

  static departureAirport(
    decodeResult: DecodeResult,
    value: string,
    type: 'IATA' | 'ICAO' = 'ICAO',
  ) {
    if (type === 'ICAO') {
      decodeResult.raw.departure_icao = value;
      decodeResult.formatted.items.push({
        type: 'icao',
        code: 'ORG',
        label: 'Origin',
        value: value,
      });
    } else {
      decodeResult.raw.departure_iata = value;
      decodeResult.formatted.items.push({
        type: 'iata',
        code: 'ORG',
        label: 'Origin',
        value: value,
      });
    }
  }

  static departureRunway(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.departure_runway = value;
    decodeResult.formatted.items.push({
      type: 'runway',
      code: 'DEPRWY',
      label: 'Departure Runway',
      value: decodeResult.raw.departure_runway,
    });
  }

  static arrivalAirport(
    decodeResult: DecodeResult,
    value: string,
    type: 'IATA' | 'ICAO' = 'ICAO',
  ) {
    if (type === 'ICAO') {
      decodeResult.raw.arrival_icao = value;
      decodeResult.formatted.items.push({
        type: 'icao',
        code: 'DST',
        label: 'Destination',
        value: value,
      });
    } else {
      decodeResult.raw.arrival_iata = value;
      decodeResult.formatted.items.push({
        type: 'iata',
        code: 'DST',
        label: 'Destination',
        value: value,
      });
    }
  }

  static alternateAirport(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.alternate_icao = value;
    decodeResult.formatted.items.push({
      type: 'icao',
      code: 'ALT_DST',
      label: 'Alternate Destination',
      value: decodeResult.raw.alternate_icao,
    });
  }

  /** The airport landing data is for: the destination, or the airport of a divert. */
  static landingAirport(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.landing_icao = value;
    decodeResult.formatted.items.push({
      type: 'icao',
      code: 'LAND',
      label: 'Landing Airport',
      value: decodeResult.raw.landing_icao,
    });
  }

  static eta(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.eta_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'ETA',
      label: 'Estimated Time of Arrival',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static etd(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.etd_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'ETD',
      label: 'Estimated Time of Departure',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static arrivalRunway(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.arrival_runway = value;
    decodeResult.formatted.items.push({
      type: 'runway',
      code: 'ARWY',
      label: 'Arrival Runway',
      value: decodeResult.raw.arrival_runway,
    });
  }

  static alternateRunway(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.alternate_runway = value;
    decodeResult.formatted.items.push({
      type: 'runway',
      code: 'ALT_ARWY',
      label: 'Alternate Runway',
      value: decodeResult.raw.alternate_runway,
    });
  }

  /** The last waypoint passed, as the report names it. */
  static waypoint(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.waypoint = value;
    decodeResult.formatted.items.push({
      type: 'waypoint',
      code: 'WYP',
      label: 'Last Waypoint',
      value,
    });
  }

  /** The next waypoint, as the report names it. */
  static nextWaypoint(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.next_waypoint = value;
    decodeResult.formatted.items.push({
      type: 'next_waypoint',
      code: 'NWYP',
      label: 'Next Waypoint',
      value,
    });
  }

  static currentFuel(decodeResult: DecodeResult, value: number) {
    if (!Number.isFinite(value)) {
      return;
    }
    decodeResult.raw.fuel_on_board = value;
    decodeResult.formatted.items.push({
      type: 'fuel_on_board',
      code: 'FOB',
      label: 'Fuel On Board',
      value: decodeResult.raw.fuel_on_board.toString(),
    });
  }

  static burnedFuel(decodeResult: DecodeResult, value: number) {
    if (!Number.isFinite(value)) {
      return;
    }
    decodeResult.raw.fuel_burned = value;
    decodeResult.formatted.items.push({
      type: 'fuel_burned',
      code: 'FB',
      label: 'Fuel Burned',
      value: decodeResult.raw.fuel_burned.toString(),
    });
  }

  static remainingFuel(decodeResult: DecodeResult, value: number) {
    if (!Number.isFinite(value)) {
      return;
    }
    decodeResult.raw.fuel_remaining = value;
    decodeResult.formatted.items.push({
      type: 'fuel_remaining',
      code: 'FUEL_REM',
      label: 'Fuel Remaining',
      value: decodeResult.raw.fuel_remaining.toString(),
    });
  }

  static outFuel(decodeResult: DecodeResult, value: number) {
    if (!Number.isFinite(value)) {
      return;
    }
    decodeResult.raw.out_fuel = value;
    decodeResult.formatted.items.push({
      type: 'lbs',
      code: 'FUEL_OUT',
      label: 'Out of Gate Fuel',
      value: decodeResult.raw.out_fuel.toString() + ' lbs',
    });
  }

  static offFuel(decodeResult: DecodeResult, value: number) {
    if (!Number.isFinite(value)) {
      return;
    }
    decodeResult.raw.off_fuel = value;
    decodeResult.formatted.items.push({
      type: 'lbs',
      code: 'FUEL_OFF',
      label: 'Takeoff Fuel',
      value: decodeResult.raw.off_fuel.toString() + ' lbs',
    });
  }

  static onFuel(decodeResult: DecodeResult, value: number) {
    if (!Number.isFinite(value)) {
      return;
    }
    decodeResult.raw.on_fuel = value;
    decodeResult.formatted.items.push({
      type: 'lbs',
      code: 'FUEL_ON',
      label: 'Landing Fuel',
      value: decodeResult.raw.on_fuel.toString() + ' lbs',
    });
  }

  static inFuel(decodeResult: DecodeResult, value: number) {
    if (!Number.isFinite(value)) {
      return;
    }
    decodeResult.raw.in_fuel = value;
    decodeResult.formatted.items.push({
      type: 'lbs',
      code: 'FUEL_IN',
      label: 'In Gate Fuel',
      value: decodeResult.raw.in_fuel.toString() + ' lbs',
    });
  }

  static startFuel(decodeResult: DecodeResult, value: number) {
    if (!Number.isFinite(value)) {
      return;
    }
    decodeResult.raw.start_fuel = value;
    decodeResult.formatted.items.push({
      type: 'lbs',
      code: 'FUEL_START',
      label: 'Start Fuel',
      value: decodeResult.raw.start_fuel.toString() + ' lbs',
    });
  }

  static checksumAlgorithm(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.checksum_algorithm = value;
    // decodeResult.formatted.items.push({
    //   type: 'message_checksum_algorithm',
    //   code: 'CHECKSUM_ALGO',
    //   label: 'Checksum Algorithm',
    //   value: decodeResult.raw.checksum_algorithm,
    // });
  }

  static checksum(decodeResult: DecodeResult, value: number) {
    decodeResult.raw.checksum = value;
    decodeResult.formatted.items.push({
      type: 'message_checksum',
      code: 'CHECKSUM',
      label: 'Message Checksum',
      value:
        '0x' + (decodeResult.raw.checksum >>> 0).toString(16).padStart(4, '0'),
    });
  }

  static groundspeed(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.groundspeed = value;
    decodeResult.formatted.items.push({
      type: 'aircraft_groundspeed',
      code: 'GSPD',
      label: 'Aircraft Groundspeed',
      value: `${decodeResult.raw.groundspeed} knots`,
    });
  }

  static airspeed(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.airspeed = value;
    decodeResult.formatted.items.push({
      type: 'airspeed',
      code: 'ASPD',
      label: 'True Airspeed',
      value: `${decodeResult.raw.airspeed} knots`,
    });
  }

  static mach(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.mach = value;
    decodeResult.formatted.items.push({
      type: 'mach',
      code: 'MACH',
      label: 'Mach Number',
      value: `${decodeResult.raw.mach} mach`,
    });
  }

  static temperature(decodeResult: DecodeResult, value: string) {
    if (value.trim().length === 0) {
      return;
    }
    const t = Number(value.replace('M', '-').replace('P', '+'));
    if (!Number.isFinite(t)) {
      return;
    }
    decodeResult.raw.outside_air_temperature = t;
    decodeResult.formatted.items.push({
      type: 'outside_air_temperature',
      code: 'OATEMP',
      label: 'Outside Air Temperature (C)',
      value: `${decodeResult.raw.outside_air_temperature} degrees`,
    });
  }

  static totalAirTemp(decodeResult: DecodeResult, value: string) {
    if (value.trim().length === 0) {
      return;
    }
    const t = Number(value.replace('M', '-').replace('P', '+'));
    if (!Number.isFinite(t)) {
      return;
    }
    decodeResult.raw.total_air_temperature = t;
    decodeResult.formatted.items.push({
      type: 'temperature',
      code: 'TATEMP',
      label: 'Total Air Temperature (C)',
      value: `${decodeResult.raw.total_air_temperature} degrees`,
    });
  }

  static heading(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.heading = value;
    decodeResult.formatted.items.push({
      type: 'heading',
      code: 'HDG',
      label: 'Heading',
      value: `${decodeResult.raw.heading}`,
    });
  }

  static indicatedAirspeed(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.indicated_airspeed = value;
    decodeResult.formatted.items.push({
      type: 'indicated_airspeed',
      code: 'IAS',
      label: 'Indicated Airspeed',
      value: `${decodeResult.raw.indicated_airspeed} knots`,
    });
  }

  static track(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.track = value;
    decodeResult.formatted.items.push({
      type: 'track',
      code: 'TRK',
      label: 'Track',
      value: `${decodeResult.raw.track} degrees`,
    });
  }

  /** Wind at the aircraft; either half may be missing. */
  static wind(decodeResult: DecodeResult, direction?: number, speed?: number) {
    const hasDirection = direction !== undefined && !isNaN(direction);
    const hasSpeed = speed !== undefined && !isNaN(speed);
    if (hasDirection) decodeResult.raw.wind_direction = direction;
    if (hasSpeed) decodeResult.raw.wind_speed = speed;
    if (!hasDirection && !hasSpeed) {
      return;
    }
    decodeResult.formatted.items.push({
      type: 'wind',
      code: 'WIND',
      label: !hasSpeed
        ? 'Wind Direction'
        : !hasDirection
          ? 'Wind Speed'
          : 'Wind',
      value: [
        hasDirection ? `${direction} degrees` : '',
        hasSpeed ? `${speed} knots` : '',
      ]
        .filter((s) => s !== '')
        .join(' at '),
    });
  }

  /**
   * Wind carried in a performance report, normally interpreted as the wind at
   * cruise altitude (inferred); it is distinct from the wind at the aircraft's
   * current position (see {@link wind}). Either half may be missing.
   *
   * @param decodeResult result under construction
   * @param direction direction the wind comes from, degrees (0-360)
   * @param speed wind speed, knots
   */
  static cruiseWind(
    decodeResult: DecodeResult,
    direction?: number,
    speed?: number,
  ) {
    const hasDirection = direction !== undefined && !isNaN(direction);
    const hasSpeed = speed !== undefined && !isNaN(speed);
    if (hasDirection) decodeResult.raw.cruise_wind_direction = direction;
    if (hasSpeed) decodeResult.raw.cruise_wind_speed = speed;
    if (!hasDirection && !hasSpeed) {
      return;
    }
    decodeResult.formatted.items.push({
      type: 'wind',
      code: 'WIND',
      label: !hasSpeed
        ? 'Cruise Wind Direction'
        : !hasDirection
          ? 'Cruise Wind Speed'
          : 'Cruise Wind',
      value: [
        hasDirection ? `${direction} degrees` : '',
        hasSpeed ? `${speed} knots` : '',
      ]
        .filter((s) => s !== '')
        .join(' at '),
    });
  }

  static variableWind(decodeResult: DecodeResult, speed: number) {
    if (isNaN(speed)) {
      return;
    }
    decodeResult.raw.wind_speed = speed;
    decodeResult.raw.wind_variable = true;
    decodeResult.formatted.items.push({
      type: 'wind',
      code: 'WIND',
      label: 'Wind',
      value: `variable at ${speed} knots`,
    });
  }

  /**
   * One point of a recorded track. The track is the route as flown, so each point is added to
   * the route's waypoints; the item shows what the aircraft measured there as well.
   */
  static trackPoint(decodeResult: DecodeResult, point: TrackPoint) {
    decodeResult.raw.route = {
      ...decodeResult.raw.route,
      waypoints: [...(decodeResult.raw.route?.waypoints ?? []), point],
    };
    decodeResult.formatted.items.push({
      type: 'track_point',
      code: 'TRKPT',
      label: 'Track Point',
      value:
        `${CoordinateUtils.coordinateString(point)} on day ${point.day} at ` +
        `${DateTimeUtils.timestampToString(point.time)}, ` +
        `${point.altitude} feet, ${point.temperature} C, ` +
        `wind ${point.windDirection} degrees at ${point.windSpeed} knots, ${point.phase}` +
        (point.waterVapor === undefined
          ? ''
          : `, water vapor ${point.waterVapor} ppmv`),
    });
  }

  static weatherObservation(
    decodeResult: DecodeResult,
    obs: WeatherObservation,
  ) {
    decodeResult.raw.weather_observations = [
      ...(decodeResult.raw.weather_observations ?? []),
      obs,
    ];
    const parts: string[] = [];
    if (obs.latitude !== undefined && obs.longitude !== undefined) {
      parts.push(
        CoordinateUtils.coordinateString({
          latitude: obs.latitude,
          longitude: obs.longitude,
        }),
      );
    }
    if (obs.time !== undefined) {
      parts.push(
        (obs.day === undefined ? '' : `day ${obs.day} `) +
          DateTimeUtils.timestampToString(obs.time),
      );
    }
    parts.push(`${obs.altitude} feet`);
    if (obs.temperature !== undefined) parts.push(`${obs.temperature} C`);
    if (obs.windDirection !== undefined && obs.windSpeed !== undefined) {
      parts.push(`wind ${obs.windDirection} degrees at ${obs.windSpeed} knots`);
    }
    if (obs.trueAirspeed !== undefined) {
      parts.push(`true airspeed ${obs.trueAirspeed} knots`);
    }
    if (obs.phase !== undefined) parts.push(obs.phase);
    if (obs.waterVapor !== undefined) {
      parts.push(`water vapor ${obs.waterVapor} ppmv`);
    }
    decodeResult.formatted.items.push({
      type: 'weather_observation',
      code: 'WXOBS',
      label: 'Weather Observation',
      value: parts.join(', '),
    });
  }

  static runwayLandingData(
    decodeResult: DecodeResult,
    data: RunwayLandingData,
  ) {
    decodeResult.raw.landing_runways = [
      ...(decodeResult.raw.landing_runways ?? []),
      data,
    ];
    const parts: string[] = [];
    if (data.length !== undefined) parts.push(`${data.length} feet`);
    if (data.flaps !== undefined) parts.push(`flaps ${data.flaps}`);
    if (data.headwind !== undefined) {
      parts.push(
        data.headwind < 0
          ? `tailwind ${-data.headwind} knots`
          : `headwind ${data.headwind} knots`,
      );
    }
    if (data.crosswind !== undefined) {
      const side = { L: ' left', R: ' right' }[data.crosswindSide ?? 'L'];
      parts.push(
        `crosswind ${data.crosswind} knots${data.crosswindSide ? side : ''}`,
      );
    }
    if (data.vref !== undefined) parts.push(`VREF ${data.vref} knots`);
    if (data.vtarget !== undefined) {
      const add =
        data.additive === undefined
          ? ''
          : ` (${data.additive < 0 ? '' : '+'}${data.additive})`;
      parts.push(`VTGT ${data.vtarget} knots${add}`);
    }
    if (data.maxLandingWeight !== undefined) {
      parts.push(`MRLW ${data.maxLandingWeight}`);
    }
    if (data.landingWeight !== undefined) {
      parts.push(`LDW ${data.landingWeight} pounds`);
    }
    const margins = Object.entries(data.stoppingMargins).map(
      ([setting, feet]) => `${setting} ${feet} feet`,
    );
    if (margins.length > 0) {
      parts.push(`stopping margin ${margins.join(', ')}`);
    }
    parts.push(...(data.notes ?? []));
    const variant = data.variant === undefined ? '' : ` (${data.variant})`;
    decodeResult.formatted.items.push({
      type: 'runway_landing_data',
      code: 'RWYLDG',
      label: 'Runway Landing Data',
      value: `${data.runway}${variant}: ${parts.join(', ')}`,
    });
  }

  static grossWeight(decodeResult: DecodeResult, pounds: number) {
    if (isNaN(pounds)) {
      return;
    }
    decodeResult.raw.gross_weight = pounds;
    decodeResult.formatted.items.push({
      type: 'gross_weight',
      code: 'GWT',
      label: 'Gross Weight',
      value: `${decodeResult.raw.gross_weight} pounds`,
    });
  }

  static departureGate(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.departure_gate = value;
    decodeResult.formatted.items.push({
      type: 'gate',
      code: 'DGATE',
      label: 'Departure Gate',
      value: decodeResult.raw.departure_gate,
    });
  }

  static arrivalGate(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.arrival_gate = value;
    decodeResult.formatted.items.push({
      type: 'gate',
      code: 'AGATE',
      label: 'Arrival Gate',
      value: decodeResult.raw.arrival_gate,
    });
  }

  static scheduledDeparture(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.scheduled_departure_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'STD',
      label: 'Scheduled Departure Time',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static scheduledArrival(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.scheduled_arrival_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'STA',
      label: 'Scheduled Arrival Time',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static tail(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.tail = value;
    decodeResult.formatted.items.push({
      type: 'tail',
      code: 'TAIL',
      label: 'Tail',
      value: decodeResult.raw.tail,
    });
  }

  static out(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.out_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'OUT',
      label: 'Out of Gate Time',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static off(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.off_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'OFF',
      label: 'Takeoff Time',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static on(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.on_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'ON',
      label: 'Landing Time',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static in(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.in_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'IN',
      label: 'In Gate Time',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static engineStart(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.engine_start_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'ENG_START',
      label: 'Engine Start Time',
      value: DateTimeUtils.timestampToString(time),
    });
  }
  static engineStop(decodeResult: DecodeResult, time: number) {
    if (isNaN(time)) {
      return;
    }
    decodeResult.raw.engine_stop_time = time;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'ENG_STOP',
      label: 'Engine Stop Time',
      value: DateTimeUtils.timestampToString(time),
    });
  }

  static day(decodeResult: DecodeResult, day: number) {
    if (isNaN(day)) {
      return;
    }
    decodeResult.raw.day = day;
    decodeResult.formatted.items.push({
      type: 'day',
      code: 'MSG_DAY',
      label: 'Day of Month',
      value: `${day}`,
    });
  }

  static month(decodeResult: DecodeResult, month: number) {
    if (isNaN(month)) {
      return;
    }
    decodeResult.raw.month = month;
    decodeResult.formatted.items.push({
      type: 'month',
      code: 'MSG_MON',
      label: 'Month of Year',
      value: `${month}`,
    });
  }

  static departureDay(decodeResult: DecodeResult, day: number) {
    if (isNaN(day)) {
      return;
    }
    decodeResult.raw.departure_day = day;
    decodeResult.formatted.items.push({
      type: 'day',
      code: 'DEP_DAY',
      label: 'Departure Day',
      value: `${day}`,
    });
  }

  static arrivalDay(decodeResult: DecodeResult, day: number) {
    if (isNaN(day)) {
      return;
    }
    decodeResult.raw.arrival_day = day;
    decodeResult.formatted.items.push({
      type: 'day',
      code: 'ARR_DAY',
      label: 'Arrival Day',
      value: `${day}`,
    });
  }

  /**
   * Weather requested by the crew: the report kind as sent (METAR, TAF, SA,
   * FT, a numeric type...) and the stations asked for.
   */
  static weatherRequest(
    decodeResult: DecodeResult,
    kind: string,
    stations: string[],
  ) {
    decodeResult.raw.weather_request = { kind, stations };
    decodeResult.formatted.items.push({
      type: 'weather_request',
      code: 'WXRQ',
      label: 'Weather Request',
      value: `${kind}${stations.length > 0 ? ' for ' + stations.join(', ') : ''}`,
    });
  }

  static text(decodeResult: DecodeResult, text: string) {
    decodeResult.raw.text = text;
    decodeResult.formatted.items.push({
      type: 'text',
      code: 'TEXT',
      label: 'Text Message',
      value: text,
    });
  }

  static mac(decodeResult: DecodeResult, mac: number) {
    decodeResult.raw.mac = mac;
    decodeResult.formatted.items.push({
      type: 'mac',
      code: 'MAC',
      label: 'Mean Aerodynamic Chord',
      value: `${mac} %`,
    });
  }

  static trim(decodeResult: DecodeResult, trim: number) {
    decodeResult.raw.trim = trim;
    decodeResult.formatted.items.push({
      type: 'trim',
      code: 'TRIM',
      label: 'Trim',
      value: `${trim} units`,
    });
  }

  static windData(decodeResult: DecodeResult, windData: Wind[]) {
    decodeResult.raw.wind_data = windData;
    for (const wind of windData) {
      let text = `${RouteUtils.waypointToString(wind.waypoint)} at FL${wind.flightLevel}: ${wind.windDirection}° at ${wind.windSpeed}kt`;
      if (wind.temperature) {
        text += `, ${wind.temperature.degreesC}°C at FL${wind.temperature.flightLevel}`;
      }
      decodeResult.formatted.items.push({
        type: 'wind_data',
        code: 'WIND',
        label: 'Wind Data',
        value: text,
      });
    }
  }

  static cg(
    decodeResult: DecodeResult,
    value: number,
    type: 'center' | 'lower' | 'upper' = 'center',
  ) {
    switch (type) {
      case 'center':
        decodeResult.raw.center_of_gravity = value;
        decodeResult.formatted.items.push({
          type: 'center_of_gravity',
          code: 'CG',
          label: 'Center of Gravity',
          value: `${decodeResult.raw.center_of_gravity} %`,
        });
        break;
      case 'lower':
        decodeResult.raw.cg_lower_limit = value;
        decodeResult.formatted.items.push({
          type: 'cg_lower_limit',
          code: 'CG_LOWER',
          label: 'Center of Gravity Lower Limit',
          value: `${decodeResult.raw.cg_lower_limit} %`,
        });
        break;
      case 'upper':
        decodeResult.raw.cg_upper_limit = value;
        decodeResult.formatted.items.push({
          type: 'cg_upper_limit',
          code: 'CG_UPPER',
          label: 'Center of Gravity Upper Limit',
          value: `${decodeResult.raw.cg_upper_limit} %`,
        });
        break;
    }
  }

  static version(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.version = value;
    decodeResult.formatted.items.push({
      type: 'version',
      code: 'VERSION',
      label: 'Message Version',
      value: `v${decodeResult.raw.version.toFixed(1)}`,
    });
  }

  static label(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.label = value;
    decodeResult.formatted.items.push({
      type: 'label',
      code: 'LABEL',
      label: 'Message Label',
      value: `${decodeResult.raw.label}`,
    });
  }

  static sublabel(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.sublabel = value;
    decodeResult.formatted.items.push({
      type: 'sublabel',
      code: 'SUBLABEL',
      label: 'Message Sublabel',
      value: `${decodeResult.raw.sublabel}`,
    });
  }

  static requestedAltitudes(decodeResult: DecodeResult, values: number[]) {
    decodeResult.raw.requested_alts = values;
    decodeResult.formatted.items.push({
      type: 'requested_altitudes',
      code: 'REQ_ALTS',
      label: 'Requested Altitudes',
      value: `${decodeResult.raw.requested_alts.join(', ')}`,
    });
  }

  static desiredAltitude(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.desired_alt = value;
    decodeResult.formatted.items.push({
      type: 'desired_altitude',
      code: 'DES_ALT',
      label: 'Desired Altitude',
      value: `${decodeResult.raw.desired_alt}`,
    });
  }

  static startPoint(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.start_point = value;
    decodeResult.formatted.items.push({
      type: 'start_point',
      code: 'START',
      label: 'Start Point',
      value: `${decodeResult.raw.start_point}`,
    });
  }

  static routeNumber(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.route_number = value;
    decodeResult.formatted.items.push({
      type: 'route_number',
      code: 'RTE_NUM',
      label: 'Route Number',
      value: `${decodeResult.raw.route_number}`,
    });
  }

  static flightPlan(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.flight_plan = value;
    decodeResult.formatted.items.push({
      type: 'flight_plan',
      code: 'FPN',
      label: 'Flight Plan',
      value: `${decodeResult.raw.flight_plan}`,
    });
  }

  static groundAddress(decodeResult: DecodeResult, value: string) {
    decodeResult.raw.ground_address = value;
    decodeResult.formatted.items.push({
      type: 'ground_address',
      code: 'GND_ADDR',
      label: 'Ground Address',
      value: `${decodeResult.raw.ground_address}`,
    });
  }

  static timestamp(decodeResult: DecodeResult, value: number) {
    if (isNaN(value)) {
      return;
    }
    decodeResult.raw.message_timestamp = value;
    decodeResult.formatted.items.push({
      type: 'time',
      code: 'TIMESTAMP',
      label: 'Message Timestamp',
      value: DateTimeUtils.timestampToString(value),
    });
  }

  static sequenceNumber(decodeResult: DecodeResult, value: number) {
    decodeResult.raw.sequence_number = value;
    decodeResult.formatted.items.push({
      type: 'sequence',
      code: 'SEQ',
      label: 'Sequence Number',
      value: decodeResult.raw.sequence_number.toString(),
    });
  }

  static sequenceResponse(decodeResult: DecodeResult, value: number) {
    decodeResult.raw.sequence_response = value;
    decodeResult.formatted.items.push({
      type: 'sequence',
      code: 'SEQ_RESP',
      label: 'Sequence Response',
      value: decodeResult.raw.sequence_response.toString(),
    });
  }

  /**
   * A parsed loadsheet: stored whole in `raw.loadsheet`, with one item per
   * field that was sent.
   */
  static loadsheet(decodeResult: DecodeResult, ls: Loadsheet) {
    decodeResult.raw.loadsheet = ls;
    const unit = ls.weight_unit ? ` ${ls.weight_unit}` : '';
    const weight = (v?: number, max?: number, limiting?: boolean) =>
      v === undefined
        ? undefined
        : `${v}${unit}${max !== undefined ? ` (max ${max}${unit})` : ''}${limiting ? ', limiting' : ''}`;
    const items: [string, string, string | undefined][] = [
      ['LSSTAT', 'Loadsheet Status', ls.status?.toUpperCase()],
      ['EDNO', 'Edition', ls.edition?.toString()],
      ['LSTIME', 'Issued', ls.time],
      ['DATE', 'Flight Date', ls.date],
      ['CREW', 'Crew', ls.crew],
      ['ACTYPE', 'Aircraft Type', ls.aircraft_type],
      [
        'ZFW',
        'Zero Fuel Weight',
        weight(ls.zfw, ls.zfw_max, ls.limiting === 'ZFW'),
      ],
      ['TOF', 'Takeoff Fuel', weight(ls.tof)],
      [
        'TOW',
        'Takeoff Weight',
        weight(ls.tow, ls.tow_max, ls.limiting === 'TOW'),
      ],
      ['TIF', 'Trip Fuel', weight(ls.tif)],
      [
        'LAW',
        'Landing Weight',
        weight(ls.law, ls.law_max, ls.limiting === 'LAW'),
      ],
      ['UNDLD', 'Underload', weight(ls.underload)],
      ['DOW', 'Dry Operating Weight', weight(ls.dow)],
      ['DOI', 'Dry Operating Index', ls.doi?.toString()],
      ['BW', 'Basic Weight', weight(ls.bw)],
      ['BI', 'Basic Index', ls.bi?.toString()],
      ['DLI', 'Dead Load Index', ls.dli?.toString()],
      ['LIZFW', 'Loaded Index at ZFW', ls.li_zfw?.toString()],
      ['LITOW', 'Loaded Index at TOW', ls.li_tow?.toString()],
      ['LILAW', 'Loaded Index at LAW', ls.li_law?.toString()],
      [
        'PAX',
        'Passengers (total, incl. infants)',
        ls.pax_total === undefined
          ? undefined
          : `${ls.pax_total}${ls.pax_breakdown && ls.pax_breakdown !== String(ls.pax_total) ? ` (${ls.pax_breakdown})` : ''}`,
      ],
      // Infants are already counted in the passenger total.
      ['INF', 'Infants (in passenger total)', ls.infants?.toString()],
      ['TOB', 'Total On Board', ls.tob?.toString()],
      [
        'MACZFW',
        'MAC at ZFW',
        ls.mac_zfw === undefined ? undefined : `${ls.mac_zfw}%`,
      ],
      [
        'MACTOW',
        'MAC at TOW',
        ls.mac_tow === undefined ? undefined : `${ls.mac_tow}%`,
      ],
      [
        'MACLAW',
        'MAC at LAW',
        ls.mac_law === undefined ? undefined : `${ls.mac_law}%`,
      ],
      [
        'NOTOC',
        'Special Load (NOTOC)',
        ls.notoc === undefined ? undefined : ls.notoc ? 'YES' : 'NO',
      ],
    ];
    for (const [code, label, value] of items) {
      if (value === undefined) continue;
      decodeResult.formatted.items.push({
        type: 'loadsheet',
        code,
        label,
        value,
      });
    }
  }

  static cpdlc(decodeResult: DecodeResult, cpdlc: CpdlcRaw) {
    decodeResult.raw.cpdlc = cpdlc;
    const items = decodeResult.formatted.items;
    items.push({
      type: 'cpdlc_kind',
      code: 'CPDLC',
      label: 'CPDLC',
      value: `FANS-1/A ${cpdlc.application} (${cpdlc.direction})`,
    });
    if (!cpdlc.crc_ok) {
      items.push({
        type: 'cpdlc_crc',
        code: 'CRC',
        label: 'CRC',
        value: 'Mismatch: the message may be damaged',
      });
    }
    if (cpdlc.min !== undefined) {
      items.push({
        type: 'cpdlc_min',
        code: 'MIN',
        label: 'Message ID',
        value: `${cpdlc.min}`,
      });
    }
    if (cpdlc.mrn !== undefined) {
      items.push({
        type: 'cpdlc_mrn',
        code: 'MRN',
        label: 'Reference',
        value: `${cpdlc.mrn}`,
      });
    }
    if (cpdlc.timestamp) {
      items.push({
        type: 'cpdlc_timestamp',
        code: 'TIME',
        label: 'Timestamp',
        value: cpdlc.timestamp,
      });
    }
    for (const e of cpdlc.elements) {
      items.push({
        type: 'cpdlc_element',
        code: e.id,
        label: e.id,
        value: e.text,
      });
    }
    if (cpdlc.alternative) {
      items.push({
        type: 'cpdlc_alternative',
        code: 'ALT',
        label: 'Alternative reading',
        value: `${cpdlc.alternative.direction}: ${cpdlc.alternative.text}`,
      });
    }
  }

  /**
   * A field with no specific helper: `key` is its name in `raw` and its item type. `rawValue`
   * is stored in `raw` when it differs from the text shown (a number, for example).
   */
  static raw(
    decodeResult: DecodeResult,
    key: string,
    code: string,
    label: string,
    value: string,
    rawValue: unknown = value,
  ) {
    decodeResult.raw[key] = rawValue;
    decodeResult.formatted.items.push({ type: key, code, label, value });
  }

  static unknown(decodeResult: DecodeResult, value: string, sep: string = ',') {
    if (!decodeResult.remaining.text) decodeResult.remaining.text = value;
    else decodeResult.remaining.text += sep + value;
  }

  static unknownArr(
    decodeResult: DecodeResult,
    value: string[],
    sep: string = ',',
  ) {
    this.unknown(decodeResult, value.join(sep), sep);
  }
}
