import { describe, expect, test } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';
import { MessageDecoder } from '../MessageDecoder';

// Weather observation fixtures shared with microservice-event-digger (pkg/wxobs) and xng
// (xng-acars wxobs): change all three together.
interface Fixture {
  label: string;
  text: string;
  expect: {
    decoder: string;
    tail?: string;
    flight?: string;
    departure?: string;
    arrival?: string;
    observations: Record<string, number | string>[];
  } | null;
}

const fixtures: Fixture[] = JSON.parse(
  readFileSync(join(__dirname, 'testdata/weather-obs-fixtures.json'), 'utf8'),
);

const KEYS: Record<string, string> = {
  windDirection: 'wind_direction',
  windSpeed: 'wind_speed',
  trueAirspeed: 'true_airspeed',
};

// The fields the other ports read; humiditySensor and waterVapor are TypeScript only.
const SHARED = new Set([
  'latitude',
  'longitude',
  'day',
  'time',
  'altitude',
  'temperature',
  'windDirection',
  'windSpeed',
  'trueAirspeed',
  'phase',
]);

function snake(obs: object): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const [k, v] of Object.entries(obs)) {
    if (v === undefined || !SHARED.has(k)) continue;
    out[KEYS[k] ?? k] =
      typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : (v as string);
  }
  return out;
}

describe('weather observation fixtures', () => {
  const decoder = new MessageDecoder();
  test.each(fixtures.map((f, i) => [i, f] as const))('#%i', (_, f) => {
    const r = decoder.decode({ label: f.label, text: f.text });
    const obs = r.raw.weather_observations ?? [];
    if (f.expect === null) {
      expect(obs).toEqual([]);
      return;
    }
    expect(r.decoder.name).toBe(f.expect.decoder);
    expect(r.raw.tail).toBe(f.expect.tail);
    expect(r.raw.departure_icao ?? r.raw.departure_iata).toBe(
      f.expect.departure,
    );
    expect(r.raw.arrival_icao ?? r.raw.arrival_iata).toBe(f.expect.arrival);
    expect(obs.map(snake)).toEqual(f.expect.observations);
  });
});
