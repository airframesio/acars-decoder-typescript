import { AlternativeRunway } from './types/alternative_runway';
import { Route } from './types/route';
import { RunwayLandingData } from './types/runway_landing_data';
import { Wind } from './types/wind';
import type { LevelWind, Qnh, TakeoffRunway } from './types/fms';
import type { AtisApproach } from './types/atis';
import type { WeatherReport } from './types/weather_report';
import type { MissionNumber } from './utils/mission_number';
import type { Loadsheet } from './utils/loadsheet';
import { WeatherObservation } from './types/weather_observation';
import type { CpdlcRaw } from './utils/fans_cpdlc';
import type { MaintenanceReport } from './utils/maintenance';
import type { AdscMessage } from './utils/adsc';

/**
 * Representation of a Message
 */
export interface Message {
  label: string;
  sublabel?: string;
  text: string;
}

/**
 * Decoder Options
 */
export interface Options {
  debug?: boolean;
}

/** Datalink codes in a label SA media advisory. */
export type MediaAdvisoryLink = 'V' | '2' | 'S' | 'H' | 'X' | 'I' | 'G' | 'C';

/**
 * Known fields that can appear on DecodeResult.raw.
 * The index signature allows plugin-specific fields without losing type safety
 * on the well-known ones.
 */
export interface RawFields {
  // Position & navigation
  position?: { latitude: number; longitude: number };
  altitude?: number;
  heading?: number;
  groundspeed?: number;
  airspeed?: number;
  indicated_airspeed?: number;
  mach?: number;
  /** Calibrated airspeed, knots. */
  calibrated_airspeed?: number;
  /**
   * Flight phase code as sent. Three vocabularies share this field: Southwest
   * engine snapshot letters (`CR`, `TO`), Airbus DMU report phases
   * (`DMU_PHASES` in utils/airbus_dmu.ts: `02` taxi out, `11` engine start,
   * `71` final approach) and the Airbus CFDS / post-flight report FWC scale
   * `01`-`10` (`AIRBUS_FLIGHT_PHASES` in utils/maintenance.ts) on WRN/FLR.
   */
  flight_phase?: string;
  track?: number;
  /** Direction the wind comes from (meteorological convention), degrees. */
  wind_direction?: number;
  /** Wind speed, knots. */
  wind_speed?: number;
  /** Cruise wind direction in a performance report, degrees (altitude inferred). */
  cruise_wind_direction?: number;
  /** Cruise wind speed in a performance report, knots (altitude inferred). */
  cruise_wind_speed?: number;
  wind_variable?: boolean;
  /** POSN long-variant trailing suffix, usually `73`. */
  trailing_suffix?: string;

  // Flight identification
  flight_number?: string;
  /** Military (AMC) mission number exactly as received in /ID */
  mission_number?: string;
  /** The mission number broken into its parts, when it is a valid one */
  mission?: MissionNumber;
  /** Weather text sent in answer to a weather request */
  weather_report?: WeatherReport;
  /** ICAO code of the station a weather report is for (same as weather_report.station) */
  weather_station?: string;
  callsign?: string;
  tail?: string;
  /** Airline fleet (ship) number, as sent. */
  ship_number?: string;
  /** Aircraft type as sent (`B737-800`). */
  aircraft_type?: string;
  /** ACMS leg counter (one more each leg). */
  leg_counter?: number;
  /** Operations station a downlink is addressed to (label 5Z `OS <station>`). */
  ops_station?: string;
  /** MIAM application id of a message that is not an ACARS label (`0TU`, `1FO`). */
  miam_application?: string;
  /** MIAM application data sent as JSON, as received */
  miam_data?: Record<string, unknown>;
  /** Message number an acknowledgement refers to. */
  acknowledged_message?: string;
  /** Runways named in a landing data request (`35`, `1L`). */
  requested_runways?: string[];

  // Airports
  departure_icao?: string;
  departure_iata?: string;
  arrival_icao?: string;
  arrival_iata?: string;
  alternate_icao?: string;
  landing_icao?: string;

  // Runways
  departure_runway?: string;
  arrival_runway?: string;
  alternate_runway?: string;
  landing_runways?: RunwayLandingData[];
  alternative_runways?: AlternativeRunway[];

  // Gates
  departure_gate?: string;
  arrival_gate?: string;
  /** Label RA gate uplink status, such as `OPEN` or `AVAIL 06:30`. */
  gate_status?: string;
  /** Estimated on time, seconds since midnight (same units as `eta_time`). */
  eon_time?: number;
  /** Ramp frequency: MHz as a number (label RA), or text such as `131.55 MHz` (label 40). */
  ramp_frequency?: number | string;
  /** Operations frequency in MHz. */
  ops_frequency?: number;
  ground_power?: string;
  planned_ground_time?: string;

  // Datalink media advisory (label SA). Link codes: V VHF ACARS, 2 VDL2,
  // S SATCOM, H HF, X Inmarsat, I Iridium, G Globalstar, C ICO.
  link_state?: 'established' | 'lost';
  /** Link that was established or lost. */
  link_type?: MediaAdvisoryLink;
  /** When it changed, seconds since midnight UTC. */
  link_time?: number;
  /** Links available after the change, in the order sent. */
  available_links?: MediaAdvisoryLink[];

  // Times (seconds since midnight or epoch)
  message_timestamp?: number;
  eta_time?: number;
  etd_time?: number;
  scheduled_departure_time?: number;
  scheduled_arrival_time?: number;
  out_time?: number;
  off_time?: number;
  on_time?: number;
  in_time?: number;
  engine_start_time?: number;
  engine_stop_time?: number;

  // Date
  day?: number | string;
  month?: number;
  departure_day?: number;
  /** Four-digit year of the flight date, when the message sends one (Label_32_APR). */
  departure_year?: number;
  arrival_day?: number;

  // Fuel
  fuel_on_board?: number;
  /** Saleable seat configuration as sent (9C/104Y). */
  cabin_configuration?: string;
  fuel_burned?: number;
  /** Fuel remaining on board, in pounds (POSN sends hundreds of pounds; it is multiplied by 100). */
  fuel_remaining?: number;
  fuel_in_tons?: number;
  out_fuel?: number;
  off_fuel?: number;
  on_fuel?: number;
  in_fuel?: number;
  start_fuel?: number;

  // Temperature
  outside_air_temperature?: number;
  total_air_temperature?: number;

  // Weight & balance
  /**
   * Gross weight, a number in the decoder's unit. Label_H1_A02 stores the sent text instead when
   * it cannot tell the unit (then `gross_weight_unit` is not set; about 2 in 100,000 reports),
   * and `'not available'` when the field is only X or -.
   */
  gross_weight?: number;
  center_of_gravity?: number;
  cg_lower_limit?: number;
  cg_upper_limit?: number;
  mac?: number;
  trim?: number;

  // Performance report (/PR)
  /** Cruise altitude, feet. */
  cruise_altitude?: number;
  /** Temperature at cruise altitude, degrees Celsius. */
  cruise_temperature?: number;
  /** Transition altitude of the departure, feet. */
  transition_altitude?: number;
  /** Cost index, unitless. */
  cost_index?: number;
  /** Taxi fuel, pounds. */
  taxi_fuel?: number;
  /** Block fuel (18-field layout only), pounds. */
  block_fuel?: number;
  /** Zero fuel weight (18-field layout only), pounds. */
  zero_fuel_weight?: number;
  /** Zero fuel weight CG (18-field layout only), % MAC. */
  zero_fuel_cg?: number;
  /** Assumed temperature (`Pxx`), degrees Celsius (0-100). */
  assumed_temperature?: number;
  /** Probable derate (`Pyy`, -100 to 100); exact meaning depends on the AOC host. */
  derate?: number;

  // Route & flight plan
  route?: Route;
  /** Weather observations (temperature, wind) the aircraft measured along its track */
  weather_observations?: WeatherObservation[];
  /** Date the report names, YYYY-MM-DD */
  report_date?: string;
  wind_data?: Wind[];
  /** PWI climb winds. */
  climb_winds?: LevelWind[];
  /** PWI descent winds. */
  descent_winds?: LevelWind[];
  /** LDI takeoff data, one entry per runway. */
  takeoff_runways?: TakeoffRunway[];
  /** QNH of LDI takeoff data, or the QNH / altimeter setting a D-ATIS gives. */
  qnh?: Qnh;

  // ARINC 702 FMS destination and responses
  /** Predicted fuel at the destination, pounds. */
  destination_fuel?: number;
  /** Distance to the destination, nautical miles. */
  destination_distance?: number;
  /** Distance to the next waypoint, nautical miles. */
  next_waypoint_distance?: number;
  /** Report stimulus closing a /DT element, as sent (code list not public). */
  report_stimulus?: string;
  /** RES response code: AK acknowledged, AC accepted. */
  response_code?: 'AK' | 'AC';
  /** The uplink being answered, as sent (`085` stays `085`). */
  response_reference?: string;
  /** /DI times on accepted replies, seconds since midnight (same units as `eta_time`). */
  response_times?: number[];
  /** IEI codes a REQ uplink asks for, as sent. */
  requested_elements?: string[];
  requested_alts?: number[];
  desired_alt?: number;
  start_point?: string;
  route_number?: string;
  flight_plan?: string;

  // Message metadata
  label?: string;
  sublabel?: string;
  preamble?: string;
  version?: number;
  checksum_algorithm?: string;
  checksum?: number;
  sequence_number?: number;
  sequence_response?: number;
  ground_address?: string;
  text?: string;

  // State & events
  state_change?: { from: string; to: string };
  door_event?: { door: string; state: string };

  // Weight and balance. The Loadsheet plugin stores a typed Loadsheet (it
  // has `kind`); Label_H1_EZF stores its older map of the sent tokens
  // (ZFW, PAX, FLT STATUS, ...), which has no `kind`.
  loadsheet?: Loadsheet | Record<string, string>;

  // Crew weather request (report kind as sent, requested stations).
  weather_request?: { kind: string; stations: string[] };

  // Aircraft family letter of the label 32/17 CSV report (`P,E,...`).
  aircraft_family?: string;
  /** FANS-1/A CPDLC message (ARINC 622 AT1/CR1/CC1/DR1). */
  cpdlc?: CpdlcRaw;
  // ARINC 622 character applications (Arinc622_Text; atis_airport and
  // atis_code also Label_H1_ATIS)
  arinc622_imi?: string;
  arinc622_crc_ok?: boolean;
  atis_airport?: string;
  atis_type?: 'arrival' | 'departure' | 'enroute' | 'combined';
  /** Information letter. */
  atis_letter?: string;
  /** `hhmm` UTC. */
  atis_time?: string;
  atis_available?: boolean;
  /** Runways the D-ATIS gives for landing, as sent without spaces (`4R`, `09L`). */
  atis_landing_runways?: string[];
  /** Runways the D-ATIS gives for departure, as sent without spaces. */
  atis_departure_runways?: string[];
  /** Approaches the D-ATIS says are in use or to expect. */
  atis_approaches?: AtisApproach[];
  /** ARINC 623 avionics indicator (`024`): display line width, not a sequence. */
  atis_code?: string;
  afn_message_type?:
    | 'contact'
    | 'acknowledgement'
    | 'contact_advisory'
    | 'response'
    | 'complete'
    | 'unknown';
  /** ICAO 24-bit address, 6 hex digits. */
  icao_address?: string;
  /** `hhmmss` UTC. */
  afn_time?: string;
  /** ICAO code of an ATC center or the issuing facility. */
  atc_facility?: string;
  afn_ack_code?: string;
  afn_next_address?: string;
  afn_code?: string;
  afn_applications?: { name: string; value: string; address?: string }[];
  /** RCD, CLD, CDA, RCL, CLX, CLA or FSM. */
  clearance_type?: string;
  /** ISO 8601 UTC. */
  clearance_time?: string;
  clearance_number?: string;
  /** SID or oceanic entry point. */
  clearance_via?: string;
  /** `hhmm` UTC. */
  clearance_entry_time?: string;
  clearance_altitude?: string;
  clearance_route?: string;
  clearance_reclearance?: string;
  /**
   * False when an oceanic clearance lacks its END OF MESSAGE trailer. On a
   * free-text PDC: whether the trailer was sent (Airservices PDCs are often
   * complete without one).
   */
  clearance_end_of_message?: boolean;
  /** Free-text PDC issue time `ddhhmm` UTC (no month or year). */
  pdc_issued?: string;
  /** `australia` (Airservices) or `faa` (FAA / NAV CANADA layout). */
  pdc_format?: string;
  /** Read-back identifier of an FAA / NAV CANADA layout PDC. */
  pdc_identifier?: string;
  /** SID as spoken (`AVNEX FIVE`) when the designator is sent too. */
  sid_name?: string;
  /** PDC off-blocks or proposed departure time `hhmm` UTC. */
  departure_time?: string;
  /** FAA filed altitude in hundreds of feet, as sent (`370`). */
  filed_altitude?: string;
  /** Expected departure clearance time `hhmm` UTC. */
  edct?: string;
  /** Clearance delivery frequency, MHz as sent. */
  clearance_frequency?: string;
  /** Type B message sequence number of an AGM uplink (`MA 018I`). */
  message_sequence_number?: string;
  /** HX undelivered uplink: the label it was sent on (`A9`). */
  undelivered_label?: string;
  /** HX undelivered uplink: the code after the label (`IV2`). */
  undelivered_code?: string;
  /** HX undelivered uplink: the ground address of the HX wrapper. */
  undelivered_ground_address?: string;
  /** North Atlantic track letter or word (raw.track is an angle). */
  nat_track?: string;
  /** Four octal digits. */
  squawk?: string;
  /** MHz, as sent. */
  next_frequency?: string;
  /** `hhmm` UTC. */
  ctot?: string;
  /** `hhmm` UTC. */
  tsat?: string;
  fsm_subject?: string;
  fsm_status?: string;
  remarks?: string;
  /** Maintenance or engine monitoring report (Label_H1_Maintenance, Label_H1_Airbus_ACMS). */
  maintenance?: MaintenanceReport;
  /** Boeing 787 `#EI` uplink (`- #EIEM07R0`). */
  maintenance_command?: {
    sublabel: string;
    command: string;
    number: number;
  };
  /** File name of a maintenance report (MDC `.ETD`, ACMF `.CSV`). */
  report_file?: string;
  /** MDC leg counter. */
  leg?: string;
  /** ACMF application, version and software version. */
  software_version?: string;
  /** Unaccompanied minors at arrival (Label_5Z_IR); left out when the field is blank, 0 when sent as 00. */
  unaccompanied_minors?: number;
  /** Wheelchairs wanted at arrival (Label_5Z_IR); left out when the field is blank, 0 when sent as 00. */
  wheelchairs?: number;
  /** Engine position a GE engine report is for. */
  engine_position?: number;
  // ADS-C
  /** The decoded ADS-C message: groups as decoded, the direction (null when an H1 disconnect leaves it unknown) and the CRC result. */
  adsc?: AdscMessage & { downlink: boolean | null; crc_ok: boolean };
  /** ADS-C report time, seconds past the hour (0.125 s steps), not seconds since midnight. */
  adsc_report_time?: number;
  /** Vertical rate, feet per minute (ADS-C earth reference, else air reference). */
  vertical_speed?: number;
  /** 24-bit ICAO aircraft address, six upper case hex digits. */
  icao_hex?: string;

  // OUT/OFF/ON/IN reports on QP/QQ/QR/QS (utils/q_series.ts); times are seconds of the day
  door_closed_time?: number;
  door_open_time?: number;
  /** Parking brake released (QP) or set (QS). */
  parking_brake_time?: number;
  cargo_door_closed_time?: number;
  cargo_door_open_time?: number;
  /** Cumulative APU running time in minutes (American `/APH`). */
  apu_minutes?: number;
  /** APU switched off, seconds since midnight UTC (Air Canada 4R APUOF) */
  apu_stop_time?: number;

  // Airbus A318-A321 DMU header lines (C0, C1, CE), Label_H1_Airbus_ACMS and Label_H1_A02
  /** C1 report counter and the number of the previous report; absent when the unit sends `00000`. */
  report_counter?: { counter: number; previous_report: string };
  /** C1 trigger code as sent (`4510`); its name is only in the formatted item. */
  trigger_code?: string;
  /** C1 left and right pack flow digits as sent (`['50', '48']`), unscaled. */
  pack_flow?: [string, string];
  /** Names of the open bleed valves; empty when all are closed. */
  bleed_valves_open?: string[];
  crossfeed_open?: boolean;
  apu_bleed_open?: boolean;
  /** DMU software id (`I21A21`); the engine maker is only in the formatted item. */
  dmu_software?: string;
  /** C0 line: DMU maker, engine and software. */
  dmu_unit?: { vendor: string; engine: string; software: string };
  /** Four-digit year, when the report's date carries one. */
  year?: number;
  /** Unit of `gross_weight` on Airbus DMU reports, after scaling. */
  gross_weight_unit?: 'kg' | 'lb';
  /**
   * Fuel flow (Label_H1_A02): one value, or one entry per engine block. `fuel_flow_unit` is set
   * only when an entry is a number, which is already in that unit (sent x10 for lb/h, as sent
   * for kg/h). A sample of only X or - is `undefined` in the array, or the text `'not available'`
   * when the report has a single value; when the unit is not known, entries are the sent text.
   */
  fuel_flow?: number | string | Array<number | string | undefined>;
  fuel_flow_unit?: 'kg/h' | 'lb/h';

  // Business-aviation messages (Label_41_42_Bizjet, Label_44_Bizjet)
  /** BIZJET table the message was written in: 1-9, or 0 for plain. */
  table_key?: number;

  // AOC messages on 1L/3L/4L (Label_1L_3L_4L_AocCipher)
  /** Downlink message type code (`209`). */
  aoc_type?: string;
  /** Character table set (fleet id such as `LH_MAIN`), or `plain` for plain text. */
  aoc_tables?: string;
  /** Uplink header (prefix and subcode). */
  aoc_uplink?: string;
  /** 3L uplink command. */
  aoc_command?: string;
  aoc_id?: string;
  waypoint?: string;
  /** Next waypoint (Label_1L_3L_4L_AocCipher, Label_80). */
  next_waypoint?: string;
  station?: string;
  /** Seconds since midnight. */
  event_time?: number;
  airports?: string[];

  // Allow plugin-specific fields
  [key: string]: unknown;
}

/**
 * Results from decoding a message
 */
export interface DecodeResult {
  decoded: boolean;
  decoder: {
    name: string;
    type: 'pattern-match' | 'none';
    decodeLevel: 'none' | 'partial' | 'full';
  };
  error?: string;
  formatted: {
    description: string;
    items: {
      type: string;
      code: string;
      label: string;
      value: string;
    }[];
  };
  message?: Message;
  raw: RawFields;
  remaining: {
    text?: string;
  };
}

export interface Qualifiers {
  labels: string[];
  preambles?: string[];
}

export interface DecoderPluginInterface {
  /** Plugin id, as reported in DecodeResult.decoder.name. */
  name: string;
  decode(message: Message, options?: Options): DecodeResult;
  meetsStateRequirements(): boolean;
  // onRegister(store: Store<any>) : void;
  qualifiers(): Qualifiers;
}
