import { describe, expect, test } from '@jest/globals';
import {
  dmuMassUnit,
  dmuPackFlow,
  parseDmuC0,
  parseDmuC1,
  parseDmuCe,
} from './airbus_dmu';
import { dmuTriggerMeaning } from './airbus_dmu_triggers';

describe('Airbus DMU trigger codes', () => {
  test('names a code by its report', () => {
    expect(dmuTriggerMeaning('4310', '07')).toBe(
      'Vibration (VB1) above advisory level',
    );
    expect(dmuTriggerMeaning('4310', '15')).toBe(
      'Red level overweight hard landing with bounce',
    );
    expect(dmuTriggerMeaning('4200', '14')).toBe(
      'APU shutdown: no acceleration',
    );
  });

  test('names codes common to every report, with or without a report', () => {
    expect(dmuTriggerMeaning('8100', '19')).toBe(
      'Requested from the ground (uplink), sent at once',
    );
    expect(dmuTriggerMeaning('8200')).toBe(
      'Requested from the ground (uplink), sent at the next occurrence',
    );
    expect(dmuTriggerMeaning('3417', '01')).toBe(
      'Airline-programmed start logic',
    );
  });

  test('reads codes of a programmed series', () => {
    expect(dmuTriggerMeaning('6004', '01')).toBe(
      'Stable-frame search, one of a programmed series of reports',
    );
    expect(dmuTriggerMeaning('5003', '04')).toBe(
      'One of a series of consecutive take-off reports',
    );
    // the series digit runs from 1
    expect(dmuTriggerMeaning('6000', '01')).toBeUndefined();
  });

  test('marks a tentative reading, and names nothing it does not know', () => {
    expect(dmuTriggerMeaning('9900', '15')).toBe(
      'Landing (operator-programmed) (tentative)',
    );
    expect(dmuTriggerMeaning('9900', '19')).toBeUndefined();
    expect(dmuTriggerMeaning('4600', '06')).toBeUndefined();
    expect(dmuTriggerMeaning('4510')).toBeUndefined();
  });
});

describe('Airbus DMU header lines', () => {
  test('tells pounds from kilograms by the gross weight', () => {
    expect(dmuMassUnit('0500')).toBe('lb');
    expect(dmuMassUnit('2600')).toBe('lb');
    expect(dmuMassUnit('3000')).toBe('kg');
    expect(dmuMassUnit('9999')).toBe('kg');
    expect(dmuMassUnit('2800')).toBeUndefined();
    expect(dmuMassUnit('0400')).toBeUndefined();
    expect(dmuMassUnit('XXXX')).toBeUndefined();
    expect(dmuMassUnit('----')).toBeUndefined();
    expect(dmuMassUnit('123')).toBeUndefined();
  });

  test('shows pack flow in the unit of the gross weight', () => {
    expect(dmuPackFlow('42', 'kg')).toBe('0.42 kg/s');
    expect(dmuPackFlow('11', 'lb')).toBe('11 (unscaled)');
    expect(dmuPackFlow('42')).toBe('42 (unscaled)');
    expect(dmuPackFlow('XX', 'kg')).toBe('not available');
  });

  test('reads a C1 line, keeping fields it cannot name', () => {
    const codes = parseDmuC1('C127,EEE01,5000,13,0111,0,0000,06,0', '01');
    expect(codes).toBeDefined();
    expect(codes!.phase).toBeUndefined();
    expect(codes!.counter).toBeUndefined();
    expect(codes!.sent[0]).toBe('27');
    expect(codes!.sent[1]).toBe('EEE01');
    expect(codes!.bleed_open).toEqual([
      'engine 1 nacelle anti-ice',
      'engine 1 pressure regulating',
      'engine 1 high pressure',
    ]);
    expect(codes!.apu_bleed_open).toBe(false);
  });

  test('reads - as not available', () => {
    const codes = parseDmuC1('C106,60138,5000,99,0010,0,0000,--,X', '02');
    expect(codes!.pack_flow).toEqual(['99', '--']);
    expect(dmuPackFlow('--', 'lb')).toBe('not available');
    expect(codes!.bleed_open).toEqual(['engine 1 pressure regulating']);
  });

  test('refuses lines of another shape', () => {
    // a titled report's table line and an airline's own C1
    expect(
      parseDmuC1('C1 VH-OYD DEC01 02.04.50 YPPH WADD 0110'),
    ).toBeUndefined();
    expect(parseDmuC1('C1050505,044948,052817,223148')).toBeUndefined();
    expect(parseDmuCe('CE0098,00188,---,---,200640,245,W1')).toBeUndefined();
    expect(
      parseDmuC0('C08LM3068ACZ4FH8M3SH0200ACZ44H8M3XH0200'),
    ).toBeUndefined();
    // unknown maker letters
    expect(parseDmuC0('C0XX000000000000')).toBeUndefined();
  });

  test('keeps CE values it cannot read', () => {
    const air = parseDmuCe('CE0097,00973,102,157,2800,2-4,C32041');
    expect(air!.gross_weight).toBeUndefined();
    expect(air!.cg).toBeUndefined();
    expect(air!.unread).toEqual(['GW 2800', 'CG 2-4']);
  });

  test('reads signed zeros in CE as zero, not negative zero', () => {
    // toBe uses Object.is, so -0 fails
    const z = parseDmuCe('CEN000,N0000,-00,-00,1328,-00,C41046')!;
    expect(z.tat).toBe(0);
    expect(z.altitude).toBe(0);
    expect(z.cas).toBe(0);
    expect(z.mach).toBe(0);
    expect(z.cg).toBe(0);
  });

  test('reads not-available values in CE as absent', () => {
    const air = parseDmuCe('CE----,-----,---,---,XXXX,---,XXXXXX');
    expect(air).toEqual({});
    const neg = parseDmuCe('CEN340,36996,244,758,1163,270,C83014');
    expect(neg).toEqual({
      tat: -34,
      altitude: 36996,
      cas: 244,
      mach: 0.758,
      gross_weight: 116300,
      gross_weight_unit: 'lb',
      cg: 27,
      dmu_software: 'C83014',
      engine: 'CFM56',
    });
  });
});
