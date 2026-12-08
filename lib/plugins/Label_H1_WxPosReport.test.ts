import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_WxPosReport } from './Label_H1_WxPosReport';

describe('Label H1 weather/position report', () => {
  let decoder: MessageDecoder;
  let plugin: Label_H1_WxPosReport;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_WxPosReport(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-wx-pos-report');
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: ['WEATHER/POSITION REPORT'],
    });
  });

  test('reads the fields by name', () => {
    const text =
      'WEATHER/POSITION REPORT AID:N801XX GMT:14:22 TAT: -27.4 SAT:-54.2 ALT: 37010 MACH:0.782';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-wx-pos-report');
    expect(result.raw.tail).toBe('N801XX');
    expect(result.raw.message_timestamp).toBe(51720);
    expect(result.raw.weather_observations).toEqual([
      { time: 51720, altitude: 37010, temperature: -54.2 },
    ]);
    expect(result.remaining.text).toBe('TAT: -27.4 MACH:0.782');
  });

  test('needs a temperature and an altitude', () => {
    const result = plugin.decode({
      label: 'H1',
      text: 'WEATHER/POSITION REPORT AID:N801XX GMT:14:22 TAT: -27.4 MACH:0.782',
    });
    expect(result.decoded).toBe(false);
  });
});
