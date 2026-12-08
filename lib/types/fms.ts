/** A climb or descent wind from an ARINC 702 PWI uplink. */
export interface LevelWind {
  /** Flight level (300 = FL300). */
  flightLevel: number;
  /** Degrees the wind blows from. */
  windDirection: number;
  /** Knots. */
  windSpeed: number;
}

/** One runway of an ARINC 702 LDI /RW takeoff data block. */
export interface TakeoffRunway {
  runway: string;
  /** Outside air temperature, °C. */
  outsideAirTemperature?: number;
  /** Degrees the wind blows from. */
  windDirection?: number;
  /** Knots. */
  windSpeed?: number;
  /** Takeoff speeds, knots. */
  v1?: number;
  vr?: number;
  v2?: number;
}

/** QNH as sent on an LDI report. */
export interface Qnh {
  value: number;
  unit: 'hPa' | 'inHg';
}
