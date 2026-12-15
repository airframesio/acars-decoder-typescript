import { describe, expect, test } from '@jest/globals';
import { parseAtisContent } from './atis_content';

// D-ATIS bodies (the text after the header line) from production A9 uplinks,
// 2026-10/11, shortened where marked with `...`.
describe('parseAtisContent', () => {
  test('KJFK: approaches in use, departure runway, METAR wind, altimeter', () => {
    const c = parseAtisContent(
      '1751Z JFK ATIS INFO D 1751Z. 09006KT 10SM SCT200 BKN250 15/06 A3032 (THREE ZERO THREE TWO). APPROACH IN USE ILS RY 4R, ILS RY 4L. DEPG RY 4L. NOTAMS, . RWY 13R, 31L CLSD. RY 22L PAPI OTS. ...ADVS YOU HAVE INFO D.',
    );
    expect(c).toEqual({
      landingRunways: ['4R', '4L'],
      departureRunways: ['4L'],
      approaches: [
        { type: 'ILS', runway: '4R' },
        { type: 'ILS', runway: '4L' },
      ],
      wind: { direction: 90, speed: 6 },
      qnh: { value: 30.32, unit: 'inHg' },
    });
  });

  test('KJFK: a departure runway for some routes, from an intersection', () => {
    const c = parseAtisContent(
      'APPROACH IN USE ILS RY 22L, ILS RY 22R. DEPG RY 22R, ACFT FILED OVER RBV OR DIXIE EXPECT RY 31L KE FOR DEP. NUM CRANES OPERATING AT JFK. ...ADVS YOU HAVE INFO K.',
    );
    expect(c.landingRunways).toEqual(['22L', '22R']);
    expect(c.departureRunways).toEqual(['22R', '31L']);
  });

  test('KJFK: chart letters, and a runway sent without RY', () => {
    expect(
      parseAtisContent(
        'APPROACH IN USE RNAV GPS Z RY 13L, RNAV GPS X RY 22L. DEPG RY 13R. CONVERGING RY OPERATIONS IN USE. ...ADVS YOU HAVE INFO A.',
      ).approaches,
    ).toEqual([
      { type: 'RNAV GPS', variant: 'Z', runway: '13L' },
      { type: 'RNAV GPS', variant: 'X', runway: '22L' },
    ]);
    const c = parseAtisContent(
      'APPROACH IN USE ILS RY 4L, RNAV Y 4R. DEPG RY 4L INT KE 10900 FT AVBL. ...ADVS YOU HAVE INFO B.',
    );
    expect(c.approaches).toEqual([
      { type: 'ILS', runway: '4L' },
      { type: 'RNAV', variant: 'Y', runway: '4R' },
    ]);
    expect(c.landingRunways).toEqual(['4L', '4R']);
    expect(c.departureRunways).toEqual(['4L']);
  });

  test('KPHL: ARRIVALS EXPECT; NOTAMs and closures name runways that are not in use', () => {
    const c = parseAtisContent(
      'PHL ARR INFO M 1354Z. 36008G24KT 10SM FEW250 13/00 A3007 (THREE ZERO ZERO SEVEN). SIMUL APCHS TO INTERSECTING RWYS. ARRIVALS EXPECT ILS Z RWY 9R APCH, OR VISUAL APPROACH RWY 35. NOTAMS... ILS RWY 27R OTS, RY 9R, 27L CL LGTS OTS, RY 27R PAPI OTS. RWY 8 RWY 26 CLSD. TWY D CLSD BTN RWY 27R AND RWY 35. TOWER FREQ 118.5 FOR ALL RUNWAYS. ...ADVS YOU HAVE INFO M.',
    );
    expect(c).toEqual({
      landingRunways: ['9R', '35'],
      departureRunways: [],
      approaches: [
        { type: 'ILS', variant: 'Z', runway: '9R' },
        { type: 'VISUAL', runway: '35' },
      ],
      wind: { direction: 360, speed: 8, gust: 24 },
      qnh: { value: 30.07, unit: 'inHg' },
    });
  });

  test('KPHL: a spelled chart letter, and DEPG without RWY', () => {
    expect(
      parseAtisContent(
        'ARRIVALS EXPECT RNAV YANKEE RWY 9L APCH. NOTAMS... ...ADVS YOU HAVE INFO A.',
      ).approaches,
    ).toEqual([{ type: 'RNAV', variant: 'Y', runway: '9L' }]);
    expect(
      parseAtisContent(
        '0943Z PHL DEP INFO Q 0943Z SPECIAL. 01008G24KT 10SM BKN009 OVC015 14/12 A2975 (TWO NINER SEVEN FIVE) RMK AO2 RAE02 P0000 T01390122. DEPG 9L, RWY 8. NOTAMS... RY 9R, 27L CL LGTS OTS. ...ADVS YOU HAVE INFO Q.',
      ).departureRunways,
    ).toEqual(['9L', '8']);
  });

  test('EGLL: one line per item, AUTO METAR', () => {
    expect(
      parseAtisContent(
        'LANDING RWY 09L\r\nTRANSITION-LEVEL: FL 70\r\nIF STAND GUIDANCE IS OFF OR FAILS, REMAIN ON THE TAXIWAY CENTRELINE AND ADVISE ATC\r\nAUTO 04011KT 9999 NCD 13/06 Q1030\r\nACKNOWLEDGE RECEIPT OF INFORMATION A',
      ),
    ).toEqual({
      landingRunways: ['09L'],
      departureRunways: [],
      approaches: [],
      wind: { direction: 40, speed: 11 },
      qnh: { value: 1030, unit: 'hPa' },
    });
    const dep = parseAtisContent(
      'DEPARTURE RWY 09R\r\nDATALINK CLEARANCES NOT AVAILABLE FOR CPT DEPARTURES\r\nAUTO VRB03KT 9999 OVC009 11/10 Q1035\r\nACKNOWLEDGE RECEIPT OF INFORMATION S AND REPORT AIRCRAFT TYPE AND CURRENT QNH ON FIRST CONTACT WITH HEATHROW',
    );
    expect(dep.departureRunways).toEqual(['09R']);
    expect(dep.wind).toEqual({ variable: true, speed: 3 });
    expect(dep.qnh).toEqual({ value: 1035, unit: 'hPa' });
  });

  test('EHAM: main and secondary runways, a side after a space, wind in words', () => {
    const c = parseAtisContent(
      '1852Z EHAM ARRIVAL INFO\r\nI.\r\nDEMAND.\r\nMAIN LANDING RWY 18 R.\r\nSECONDARY LANDING RWY 18\r\nC.\r\nTRANSITION LEVEL 040.\r\nWIND 050 DEG, 4 KT, VRB\r\nBTN 350 AND 090 DEG.\r\nWIND SECONDARY RUNWAY\r\n060 DEG, 5 KT.\r\nVIS 5 KM.\r\nQNH 1038 HPA.\r\nTREND TEMPO VIS 4000 M, CLD BKN 400 FT.\r\nOPERATIONAL REPORT.\r\nINDEPENDENT PARALLEL\r\nAPPROACHES IN PROGRESS.\r\nEND OF INFO I',
    );
    expect(c).toEqual({
      landingRunways: ['18R', '18C'],
      departureRunways: [],
      approaches: [],
      wind: { direction: 50, speed: 4 },
      qnh: { value: 1038, unit: 'hPa' },
    });
  });

  test('EHAM: a departure ATIS gives the landing runway too; EXP ILS APCH', () => {
    const c = parseAtisContent(
      '1523Z EHAM DEPARTURE INFO V.\r\nDEMAND.\r\nMAIN DEPARTURE RWY 24.\r\nSECONDARY DEPARTURE RWY 18 L.\r\nMAIN LANDING RWY 18 R.\r\nWIND CALM, 0 KT.\r\nCAVOK.\r\nQNH 1017 HPA.\r\nOPERATIONAL REPORT. EXP ILS APCH.\r\nEND OF INFO V',
    );
    expect(c.landingRunways).toEqual(['18R']);
    expect(c.departureRunways).toEqual(['24', '18L']);
    expect(c.approaches).toEqual([{ type: 'ILS' }]);
    expect(c.wind).toEqual({ speed: 0 });
  });

  test('runways given FOR ARRS / FOR DEPS (Sydney, Perth)', () => {
    const c = parseAtisContent(
      'RWY: 34L FOR ARRS. RWY 16L FOR DEPS.\r\n     RWY 34L AVBL FOR DEP IF OPERATIONALLY REQD OR AS\r\n     DIRECTED BY ATC\r\nQNH: 1023',
    );
    expect(c.landingRunways).toEqual(['34L']);
    expect(c.departureRunways).toEqual(['16L']);
    expect(c.qnh).toEqual({ value: 1023, unit: 'hPa' });
    expect(
      parseAtisContent('RWY: 21 AND 24 FOR ARR. RWY 21 FOR DEP.'),
    ).toMatchObject({ landingRunways: ['21', '24'], departureRunways: ['21'] });
    // `DEP, RWY 24` closes one clause and opens the next.
    expect(
      parseAtisContent('RWY 21 FOR DEP, RWY 24 FOR ARRIVALS.'),
    ).toMatchObject({ landingRunways: ['24'], departureRunways: ['21'] });
  });

  test('a runway or approach for later is not in use', () => {
    // Perth: the runways after FM TIME are for later; ILS 03 is now.
    const c = parseAtisContent(
      'APCH: EXP ILS APCH RWY: 03 + OPR INFO: FM TIME 0605 EXPECT RWY 21 FOR DEP, RWY 21 AND RWY 24 FOR ARRIVALS + WND: 300/20, MAX XW 20.',
    );
    expect(c.landingRunways).toEqual(['03']);
    expect(c.departureRunways).toEqual([]);
    expect(
      parseAtisContent(
        'ARRIVALS, RWY 07L. EXP RWY 07C AFTER 1500Z. WIND 090/06KT.',
      ),
    ).toMatchObject({
      landingRunways: ['07L'],
      wind: { direction: 90, speed: 6 },
    });
    expect(
      parseAtisContent('LANDING RWY 27R AFTER 1500. END').landingRunways,
    ).toEqual([]);
    expect(
      parseAtisContent('LANDING RWY 27L FM TIME 1500. END').landingRunways,
    ).toEqual([]);
    expect(
      parseAtisContent('EXPECT ILS RWY 22L APCH FM TIME 1500. END'),
    ).toMatchObject({ landingRunways: [], approaches: [] });
    expect(
      parseAtisContent('ARRS RWY 34L AFTER TIME 1200. END').landingRunways,
    ).toEqual([]);
  });

  test('AFTER without a time does not put a runway later', () => {
    // Line breaks are joined, so the clause before 27L reaches back to AFTER.
    expect(
      parseAtisContent(
        'DEPARTURE RWY 27R\nCONTACT DEPARTURE AFTER TAKEOFF\nLANDING RWY 27L\nEND OF INFO A',
      ),
    ).toMatchObject({ landingRunways: ['27L'], departureRunways: ['27R'] });
    expect(
      parseAtisContent(
        'CONTACT DEPARTURE AFTER TAKEOFF\nEXPECT ILS RWY 27L APCH\nEND OF INFO A',
      ).approaches,
    ).toEqual([{ type: 'ILS', runway: '27L' }]);
    expect(
      parseAtisContent('LANDING RWY 24R, AFTER VACATING CONTACT GROUND. END')
        .landingRunways,
    ).toEqual(['24R']);
  });

  test('a runway or approach that is out of service or closed is not in use', () => {
    const c = parseAtisContent(
      'EXPECT ILS RWY 22L, ILS RWY 22R OTS. DEPARTURE RWY 24 CLSD. LANDING RWY 27 NOT AVBL. END',
    );
    expect(c.approaches).toEqual([{ type: 'ILS', runway: '22L' }]);
    expect(c.landingRunways).toEqual(['22L']);
    expect(c.departureRunways).toEqual([]);
  });

  test('a copy cut short does not give the runway it stops in', () => {
    // Only the first blocks of a multi-block uplink: `3` was `31L`.
    let c = parseAtisContent('APPROACH IN USE ILS RY 31R, VISUAL APCH RY 3');
    expect(c.landingRunways).toEqual(['31R']);
    expect(c.approaches).toEqual([{ type: 'ILS', runway: '31R' }]);
    c = parseAtisContent(
      'ARRIVALS EXPECT ILS Z RWY 9R APCH, VISUAL APPROACH R',
    );
    expect(c.landingRunways).toEqual(['9R']);
    expect(c.approaches).toEqual([{ type: 'ILS', variant: 'Z', runway: '9R' }]);
    expect(
      parseAtisContent('APCH IN USE ILS RY 4R. DEPG RY 4').departureRunways,
    ).toEqual([]);
    expect(parseAtisContent('DEPG 27L, RWY 3').departureRunways).toEqual([
      '27L',
    ]);
    expect(parseAtisContent('MAIN LANDING RWY 18').landingRunways).toEqual([]);
  });

  test('only valid designators', () => {
    expect(parseAtisContent('LANDING RWY 37. END').landingRunways).toEqual([]);
    expect(parseAtisContent('LANDING RWY 00. END').landingRunways).toEqual([]);
    expect(parseAtisContent('LANDING RWY 36. END').landingRunways).toEqual([
      '36',
    ]);
    // Not a runway when a unit follows.
    expect(
      parseAtisContent('LANDING RWY 27L, 9 KT CROSSWIND. END').landingRunways,
    ).toEqual(['27L']);
  });

  test('04L and 4L are one runway; the first in the text is kept', () => {
    expect(
      parseAtisContent('LANDING RWY 04L. APPROACH IN USE ILS RY 4L. END')
        .landingRunways,
    ).toEqual(['04L']);
    // The approach comes first in the text, though it is read last.
    expect(
      parseAtisContent(
        'APPROACH IN USE ILS RY 04L. LANDING RWY 9R. LANDING RWY 4L. END',
      ).landingRunways,
    ).toEqual(['04L', '9R']);
  });

  test('an approach names its runway or says APCH', () => {
    expect(
      parseAtisContent('ILS CRITICAL AREAS IN USE. END').approaches,
    ).toEqual([]);
    // Nothing new after the approaches with their runways.
    expect(
      parseAtisContent(
        'APPROACH IN USE ILS RY 31R, ILS RY 31L. DEPG RY 31L. SIMUL ILS APPROACHES IN USE. END',
      ).approaches,
    ).toEqual([
      { type: 'ILS', runway: '31R' },
      { type: 'ILS', runway: '31L' },
    ]);
    expect(
      parseAtisContent('LANDING RUNWAY 9 RNAV APPROACHES IN USE. END'),
    ).toMatchObject({
      landingRunways: ['9'],
      approaches: [{ type: 'RNAV' }],
    });
  });

  test('EXPECT names the approach, not something else in the sentence', () => {
    expect(
      parseAtisContent(
        'NOTAMS: EXPECT DELAYS DUE TO ILS RWY 22L FLIGHT CHECK. END',
      ),
    ).toMatchObject({ landingRunways: [], approaches: [] });
    // An approach in use earlier in the sentence does not carry over.
    expect(
      parseAtisContent(
        'ARRIVALS EXPECT ILS RWY 4R, NOTAMS: EXPECT DELAYS DUE TO ILS RWY 22L FLIGHT CHECK. END',
      ),
    ).toMatchObject({
      landingRunways: ['4R'],
      approaches: [{ type: 'ILS', runway: '4R' }],
    });
  });

  test('IN USE after a list of approaches covers the whole list', () => {
    expect(
      parseAtisContent('ILS RWY 22L AND RNAV RWY 22R IN USE. END'),
    ).toMatchObject({
      landingRunways: ['22L', '22R'],
      approaches: [
        { type: 'ILS', runway: '22L' },
        { type: 'RNAV', runway: '22R' },
      ],
    });
    expect(
      parseAtisContent('ILS RWY 22L, ILS RWY 22R APPROACHES IN USE. END')
        .landingRunways,
    ).toEqual(['22L', '22R']);
    expect(
      parseAtisContent('ILS RWY 22L AND RNAV RWY 22R IN USE AFTER 1500Z. END'),
    ).toMatchObject({ landingRunways: [], approaches: [] });
  });

  test('wind forms', () => {
    const wind = (t: string) => parseAtisContent(t).wind;
    expect(wind('32020G29KT 10SM')).toEqual({
      direction: 320,
      speed: 20,
      gust: 29,
    });
    expect(wind('VRB03KT 10SM')).toEqual({ variable: true, speed: 3 });
    expect(wind('00000KT 10SM')).toEqual({ speed: 0 });
    expect(wind('WIND 090/06KT. VIS 10KM')).toEqual({
      direction: 90,
      speed: 6,
    });
    expect(wind('WIND VRB 03KT VIS 10KM')).toEqual({
      variable: true,
      speed: 3,
    });
    expect(wind('WIND CALM VIS 1800M')).toEqual({ speed: 0 });
    // The first one: the METAR group before a remark or a runway wind.
    expect(wind('31020KT 10SM RMK PK WND 32029/2151')).toEqual({
      direction: 310,
      speed: 20,
    });
    expect(wind('40010KT 10SM')).toBeUndefined();
    expect(wind('WIND RWY27 060/3KTS')).toBeUndefined();
    expect(wind('WIND: 090/8')).toBeUndefined();
  });

  test('a trend wind is not the surface wind', () => {
    expect(
      parseAtisContent(
        'CAVOK. QNH 1012 HPA. TREND TEMPO WIND 250 DEG, 20 KT, GUSTING TO 35 KT.',
      ).wind,
    ).toBeUndefined();
    expect(
      parseAtisContent('9999 Q1012 TEMPO 25020G35KT').wind,
    ).toBeUndefined();
  });

  test('QNH forms and ranges', () => {
    const qnh = (t: string) => parseAtisContent(t).qnh;
    expect(qnh('15/06 A3032 (THREE ZERO THREE TWO)')).toEqual({
      value: 30.32,
      unit: 'inHg',
    });
    expect(qnh('12/11 Q0987=')).toEqual({ value: 987, unit: 'hPa' });
    expect(qnh('T 7. DP 6. QNH 1038 HPA.')).toEqual({
      value: 1038,
      unit: 'hPa',
    });
    expect(qnh('-T03 DP01 -QNH1029 -')).toEqual({ value: 1029, unit: 'hPa' });
    expect(
      qnh('REPORT AIRCRAFT TYPE AND CURRENT QNH ON FIRST CONTACT'),
    ).toBeUndefined();
    expect(qnh('A3500')).toBeUndefined();
    expect(qnh('Q1200')).toBeUndefined();
    // The ATIS letter and an unmatched CRC left at the end of the text.
    expect(
      qnh('CONTACT APCH WITH CALLSIGN ONLY. END OF INFO A3012'),
    ).toBeUndefined();
    expect(qnh('ACKNOWLEDGE RECEIPT OF INFORMATION A3005')).toBeUndefined();
    expect(qnh('ACKNOWLEDGE RECEIPT OF INFORMATION Q1013')).toBeUndefined();
  });

  test('a VOLMET sent as the ATIS: only the first station', () => {
    const c = parseAtisContent(
      '1338Z EHAM VOLMET. METAR EHAM 171325Z CAVOK 12/10 Q0978 NOSIG. METAR EHRD 171325Z AUTO 25021G32KT 9999 14/09 Q0979.',
    );
    expect(c.wind).toBeUndefined();
    expect(c.qnh).toEqual({ value: 978, unit: 'hPa' });
  });

  test('nothing to read', () => {
    expect(parseAtisContent('')).toEqual({
      landingRunways: [],
      departureRunways: [],
      approaches: [],
    });
    expect(
      parseAtisContent(
        '1511Z CURRENT KLGA D-ATIS\r\nINFORMATION NOT\r\nAVAILABLE',
      ),
    ).toEqual({ landingRunways: [], departureRunways: [], approaches: [] });
  });

  test('calls do not share state', () => {
    const a =
      'APPROACH IN USE ILS RY 4R, ILS RY 4L. DEPG RY 4L. 09006KT A3032. END';
    const b = 'MAIN LANDING RWY 18 R. WIND 050 DEG, 4 KT. QNH 1038 HPA. END';
    const first = parseAtisContent(a);
    parseAtisContent(b);
    expect(parseAtisContent(a)).toEqual(first);
    expect(parseAtisContent(b).landingRunways).toEqual(['18R']);
  });
});
