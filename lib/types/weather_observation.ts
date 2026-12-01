/**
 * One weather observation an aircraft measured and sent down: where and when, the pressure
 * altitude, and the air temperature and wind there. Fields the report does not carry are left
 * out.
 */
export interface WeatherObservation {
  /** latitude in decimal degrees */
  latitude?: number;
  /** longitude in decimal degrees */
  longitude?: number;
  /** day of the month */
  day?: number;
  /** seconds since midnight UTC */
  time?: number;
  /** pressure altitude, feet */
  altitude: number;
  /** static (outside) air temperature, degrees C */
  temperature?: number;
  /** degrees true */
  windDirection?: number;
  /** knots */
  windSpeed?: number;
  /** true airspeed, knots */
  trueAirspeed?: number;
  /** flight phase name, or the code as sent when it has no established name */
  phase?: string;
  /** whether the aircraft has a humidity sensor */
  humiditySensor?: boolean;
  /** water vapor from the humidity sensor, parts per million by volume */
  waterVapor?: number;
}
