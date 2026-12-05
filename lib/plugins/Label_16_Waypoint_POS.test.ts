import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_16_Waypoint_POS } from './Label_16_Waypoint_POS';

describe('Label 16 waypoint position report', () => {
  let decoder: MessageDecoder;
  let plugin: Label_16_Waypoint_POS;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_16_Waypoint_POS(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-16-waypoint-pos');
    expect(plugin.qualifiers()).toEqual({ labels: ['16'] });
  });

  test('decodes a report', () => {
    const result = plugin.decode({
      label: '16',
      text: 'MIROT  ,N 25.123,E 54.666,34013,0464,0049, 10\\TS000454,011226',
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.route?.waypoints?.[0].name).toBe('MIROT');
    expect(result.raw.position).toEqual({
      latitude: 25.123,
      longitude: 54.666,
    });
    expect(result.raw.altitude).toBe(34013);
    expect(result.raw.eta_time).toBe(49 * 60);
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 0, 4, 54) / 1000,
    );
    expect(result.remaining.text).toBe('0464,10');
  });

  test('decodes a waypoint with a dash through the message decoder', () => {
    const result = decoder.decode({
      label: '16',
      text: 'VAR-16 ,N 50.197,E  12.598,36004,0475,1645,034\\TS154853,301126',
    });
    expect(result.decoder.name).toBe('label-16-waypoint-pos');
    expect(result.raw.position).toEqual({
      latitude: 50.197,
      longitude: 12.598,
    });
  });

  test('does not decode <invalid>', () => {
    const result = plugin.decode({ label: '16', text: 'MIROT ,bogus' });
    expect(result.decoded).toBe(false);
  });
  test('rejects a latitude over 90 and keeps a bad date out', () => {
    expect(
      plugin.decode({
        label: '16',
        text: 'MIROT  ,N 125.123,E 54.666,34013,0464,0049, 10\\TS000454,011226',
      }).decoded,
    ).toBe(false);
    const result = plugin.decode({
      label: '16',
      text: 'MIROT  ,N 25.123,E 54.666,34013,0464,1660, 10\\TS000454,321226',
    });
    expect(result.raw.eta_time).toBeUndefined();
    expect(result.raw.message_timestamp).toBeUndefined();
    expect(result.remaining.text).toBe('0464,10,1660,000454,321226');
  });
});
