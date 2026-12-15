import { beforeEach, describe, expect, test } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { MessageDecoder } from '../MessageDecoder';
import { ADSC } from './ADSC';

// Shared ADS-C fixtures: real Airframes traffic from 2026-11-30/12-01
// (registrations and binary reports only). xng and
// microservice-event-digger test the same file; `expected` is the decoded
// ADS-C message, matching xng (a libacars port) group for group.
interface Fixture {
  label: string;
  text: string;
  note: string;
  expected: {
    downlink: boolean;
    crc_ok: boolean;
    err: boolean;
    tags: unknown[];
  };
}

const fixtures: Fixture[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'testdata/adsc-fixtures.json'), 'utf8'),
);

/** Compare with a small tolerance for floating point values. */
function close(actual: unknown, expected: unknown): boolean {
  if (typeof actual === 'number' && typeof expected === 'number') {
    return Math.abs(actual - expected) < 1e-9;
  }
  if (Array.isArray(actual) && Array.isArray(expected)) {
    return (
      actual.length === expected.length &&
      actual.every((v, i) => close(v, expected[i]))
    );
  }
  if (
    actual &&
    expected &&
    typeof actual === 'object' &&
    typeof expected === 'object'
  ) {
    const a = actual as Record<string, unknown>;
    const e = expected as Record<string, unknown>;
    const keys = Object.keys(e);
    return (
      keys.length === Object.keys(a).length &&
      keys.every((k) => close(a[k], e[k]))
    );
  }
  return actual === expected;
}

describe('ADS-C', () => {
  let decoder: MessageDecoder;
  let plugin: ADSC;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new ADSC(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('adsc');
    expect(plugin.qualifiers()).toEqual({ labels: ['A6', 'B6', 'H1'] });
  });

  test.each(fixtures.map((f) => [f.note || f.text.substring(0, 40), f]))(
    'shared fixture: %s',
    (_name, f) => {
      const fixture = f as Fixture;
      const result = decoder.decode({
        label: fixture.label,
        text: fixture.text,
      });
      expect(result.decoder.name).toBe('adsc');
      const adsc = result.raw.adsc!;
      const got = {
        downlink: adsc.downlink,
        crc_ok: adsc.crc_ok,
        err: adsc.err,
        tags: adsc.tags,
      };
      if (!close(got, fixture.expected)) {
        expect(got).toEqual(fixture.expected);
      }
      expect(result.decoder.decodeLevel).toBe(
        fixture.expected.crc_ok && !fixture.expected.err ? 'full' : 'partial',
      );
    },
  );

  test('decodes a report with every downlink group', () => {
    const text =
      '/CCUCAYA.ADSB-17889071440C9BC0888C9E9B41F17150501AE1888CA04AD0C156070E758200D1453F9BAB548CA0073148261B77808CA000E69A8D840000F6999A740001037B49E561189913F4161';
    const result = plugin.decode({ label: 'B6', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('ADS-C Report');
    expect(result.raw.ground_address).toBe('CCUCAYA');
    expect(result.raw.tail).toBe('B-17889');
    expect(result.raw.callsign).toBe('EVA095');
    expect(result.raw.position?.latitude).toBeCloseTo(28.481, 3);
    expect(result.raw.position?.longitude).toBeCloseTo(78.053, 3);
    expect(result.raw.altitude).toBe(35996);
    expect(result.raw.adsc_report_time).toBe(2669);
    expect(result.raw.track).toBe(297.2);
    expect(result.raw.groundspeed).toBe(432.5);
    expect(result.raw.vertical_speed).toBe(0);
    expect(result.raw.heading).toBe(297);
    expect(result.raw.mach).toBe(0.8465);
    expect(result.raw.wind_direction).toBe(295.3);
    expect(result.raw.wind_speed).toBe(55.5);
    expect(result.raw.outside_air_temperature).toBe(-53.25);
    expect(result.raw.icao_hex).toBe('89913F');
    expect(result.raw.route?.waypoints?.map((w) => w.name)).toEqual([
      'NEXT',
      'NEXT+1',
    ]);
    const labels = result.formatted.items.map((i) => i.label);
    expect(labels).toContain('Predicted Route');
    expect(labels).toContain('Fixed Projected Intent');
  });

  test('decodes uplink contract requests', () => {
    const result = plugin.decode({
      label: 'A6',
      text: '/OAKODYA.ADS.N391HA07000BC80C000D010E0110000F011500010801140A28F071',
    });

    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('ADS-C Contract Request');
    expect(result.raw.tail).toBe('N391HA');
    const contracts = result.formatted.items.filter(
      (i) => i.code === 'ADSC_CONTRACT',
    );
    expect(contracts).toEqual([
      {
        type: 'adsc_contract',
        code: 'ADSC_CONTRACT',
        label: 'Periodic Contract Request',
        value:
          'contract 0: every 9 min 36 s, predicted route every report, earth reference every report, air reference every report',
      },
      {
        type: 'adsc_contract',
        code: 'ADSC_CONTRACT',
        label: 'Event Contract Request',
        value: 'contract 1: waypoint changes, lateral deviation over 5 nm',
      },
    ]);
  });

  test('names a periodic contract with no interval a demand contract', () => {
    const result = plugin.decode({
      label: 'A6',
      text: '/MGQCAYA.ADS.A6-EBY072E0B000E010F015CE2\r\n',
    });
    expect(result.formatted.items.at(-1)).toEqual({
      type: 'adsc_contract',
      code: 'ADSC_CONTRACT',
      label: 'Demand Contract Request',
      value:
        'contract 46: one report now, earth reference every report, air reference every report',
    });
  });

  test('tells H1 uplinks from downlinks', () => {
    const up = plugin.decode({
      label: 'H1',
      text: 'MELCAYA.ADS.TF-AKD02119E47',
    });
    expect(up.formatted.description).toBe('ADS-C Contract Request');
    expect(up.formatted.items.at(-1)?.label).toBe('Cancel Contract');

    const down = plugin.decode({
      label: 'H1',
      text: 'BNECAYA.ADS.VH-IJR030D46BF',
    });
    expect(down.formatted.description).toBe('ADS-C Report');
    expect(down.formatted.items.at(-1)?.label).toBe('Contract Acknowledged');
  });

  test('decodes a disconnect', () => {
    const result = plugin.decode({
      label: 'B6',
      text: '/YULE2YA.DIS.N858NW80E659',
    });
    expect(result.formatted.description).toBe('ADS-C Disconnect');
    expect(result.formatted.items.at(-1)?.value).toBe('normal disconnect');
  });

  test('marks a failed CRC as partial', () => {
    const result = plugin.decode({
      label: 'B6',
      text: '/DXBEGEK.ADS.A6-ENN0355072530781B2E4004F5339F1D9E',
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.adsc?.crc_ok).toBe(false);
    expect(result.remaining.text).toBe('CRC failed');
  });

  test('does not decode other ARINC 622 applications or plain text', () => {
    expect(
      plugin.decode({ label: 'H1', text: 'POSN 4737.2N 12218.1W' }).decoded,
    ).toBe(false);
    expect(plugin.decode({ label: 'B6', text: '/SOMECPDLCBODY' }).decoded).toBe(
      false,
    );
  });
  test('reads an 11-byte H1 periodic contract as an uplink', () => {
    // Report every 2 s, altitude range 35,600-36,000 ft, predicted route
    // every report. As a downlink the same bytes are a (nonsense) basic
    // report; the CRC is not valid, the groups still decode.
    const result = plugin.decode({
      label: 'H1',
      text: 'MELCAYA.ADS.VH-ABC07010B4113232822C40D010000',
    });
    expect(result.formatted.description).toBe('ADS-C Contract Request');
    expect(result.raw.position).toBeUndefined();
    expect(result.raw.adsc?.downlink).toBe(false);
  });

  test('reads an H1 06 06 as a cancel emergency contract', () => {
    const result = plugin.decode({
      label: 'H1',
      text: 'MELCAYA.ADS.VH-ABC06060000',
    });
    expect(result.formatted.items.at(-1)?.label).toBe(
      'Cancel Emergency Contract',
    );
  });

  test('leaves the direction of an H1 disconnect unknown', () => {
    const result = plugin.decode({
      label: 'H1',
      text: 'YULE2YA.DIS.N858NW80E659',
    });
    expect(result.formatted.description).toBe('ADS-C Disconnect');
    expect(result.raw.adsc?.downlink).toBeNull();
  });

  test('keeps the undecoded bytes as remaining text', () => {
    // An ack, then an unknown tag 0xEE.
    const result = plugin.decode({
      label: 'B6',
      text: '/BNECAYA.ADS.VH-QPK036CEE01020000',
    });
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.remaining.text).toBe('EE0102,CRC failed');
  });

  test('names noncompliant groups and parameters', () => {
    // Contract 4: earth reference parameter 3 unavailable; meteo not
    // recognized; air reference unavailable.
    const result = plugin.decode({
      label: 'B6',
      text: '/BNECAYA.ADS.VH-QPK0504030E013010800F400000',
    });
    expect(result.formatted.items.at(-1)).toEqual({
      type: 'adsc_noncomp',
      code: 'ADSC_NONCOMP',
      label: 'Contract Noncompliance',
      value:
        'contract 4: earth reference parameter 3 unavailable, meteo not recognized, air reference unavailable',
    });
  });

  test('pads report times with fractional seconds', () => {
    const result = plugin.decode({
      label: 'B6',
      text: fixtures.find((f) =>
        f.expected.tags.some(
          (t) => (t as { timestamp_s?: number }).timestamp_s === 1506.875,
        ),
      )!.text,
    });
    expect(
      result.formatted.items.find((i) => i.code === 'ADSC_TIME')?.value,
    ).toBe('25:06.875 past the hour');
  });

  test.each([
    [
      '- #MD/A6 OAKODYA.ADS.50005B0807140A283050',
      false,
      'ADS-C Contract Request',
    ],
    [
      '#M1B/B6 OAKODYA.ADS.N933AK1421B1ED4833C0D851D40F0D21A66D482F0145003721A3ED477741FB80E384',
      true,
      'ADS-C Report',
    ],
  ])(
    'reads the direction from the H1 MFI: %s',
    (text, downlink, description) => {
      const result = decoder.decode({ label: 'H1', text: text as string });
      expect(result.decoder.name).toBe('adsc');
      expect(result.decoder.decodeLevel).toBe('full');
      expect(result.raw.adsc?.downlink).toBe(downlink);
      expect(result.formatted.description).toBe(description);
    },
  );

  const CONTRACT = 'OAKODYA.ADS.50005B0807140A283050';
  const REPORT =
    'OAKODYA.ADS.N933AK1421B1ED4833C0D851D40F0D21A66D482F0145003721A3ED477741FB80E384';

  test.each([
    // The MFI wins over the sublabel when the bytes agree with it.
    ['#M1B/A6 ' + CONTRACT, false],
    // A header naming the wrong direction does not hide a clean decode.
    ['#M1B/' + CONTRACT, false],
    ['#M1B/A6 ' + REPORT, true],
    ['- #MD/B6 ' + CONTRACT, false],
  ])('header against the bytes: %s', (text, downlink) => {
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoder.name).toBe('adsc');
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.raw.adsc?.downlink).toBe(downlink);
  });

  test('label A6 with a downlink report behind #M1B/B6 still decodes', () => {
    const result = plugin.decode({ label: 'A6', text: '#M1B/B6 ' + REPORT });
    expect(result.decoded).toBe(true);
    expect(result.raw.adsc?.downlink).toBe(true);
  });

  test('a #M1B sublabel makes an 11-byte tag 7 payload a basic report', () => {
    // Both directions read all 11 bytes; without a header this is a periodic
    // contract, with a downlink sublabel it is a (here nonsensical) report.
    const result = decoder.decode({
      label: 'H1',
      text: '#M1B/MELCAYA.ADS.VH-ABC07010B4113232822C40D010000',
    });
    expect(result.raw.adsc?.downlink).toBe(true);
    expect(result.raw.altitude).toBe(-97748);
    expect(result.decoder.decodeLevel).toBe('partial');
  });

  test('C-Band header in front of the sublabel', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'F44AUP0024#M1B/B6 LHWE1YA.ADS.N633UP0714BC125507498BD9481D0E37A10240005485',
    });
    expect(result.decoder.name).toBe('c-band-adsc');
    expect(result.raw.flight_number).toBe('UP0024');
    expect(result.raw.adsc?.downlink).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
  });

  test('uplink sublabel without an MFI goes through Libacars', () => {
    const result = decoder.decode({ label: 'H1', text: '- #MD/' + CONTRACT });
    expect(result.decoder.name).toBe('libacars-adsc');
    expect(result.raw.adsc?.downlink).toBe(false);
  });
});

test.each([
  'L33ATR0892/SGNCAYA.ADS.9V-OFN0706071A7698C9C4383F1F0D07C9127E5249C404CB08285A808089C4000E0B20F40000E299',
  'L09ATR0866/SGNCAYA.DIS.9V-OJH00EFED',
])('dispatches prefixed B6 to the complete ADS-C decoder: %s', (text) => {
  const decoder = new MessageDecoder();
  const a = decoder.decode({ label: 'B6', text }),
    b = decoder.decode({ label: 'B6', text: text.slice(10) });
  expect(a.decoded).toBe(true);
  expect(a.decoder.name).toMatch(/(?:^|-)adsc$/);
  expect(a.raw.adsc).toEqual(b.raw.adsc);
  expect(a.raw.tail).toBe(b.raw.tail);
  expect(a.decoder.decodeLevel).toBe(b.decoder.decodeLevel);
});

test.each([
  [
    '14ASQ0431/SKYSWSQ.ADS.9V-SMI070286A9E26ACA0320401F0E1E88DA00001033927E36F282',
    9,
  ],
  ['J70AQR040X/MELCAYA.ADS.A7-ANT030BA821', 10],
])(
  'handles the original shortened/alphanumeric header examples: %s',
  (text, width) => {
    const decoder = new MessageDecoder();
    const r = decoder.decode({ label: 'B6', text: String(text) });
    const direct = decoder.decode({
      label: 'B6',
      text: String(text).slice(Number(width)),
    });
    expect(r.decoded).toBe(true);
    expect(r.decoder.name).toBe('adsc');
    expect(r.raw.adsc).toEqual(direct.raw.adsc);
    expect(r.raw.tail).toBe(direct.raw.tail);
  },
);
