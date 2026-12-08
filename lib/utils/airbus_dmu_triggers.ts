/**
 * Trigger codes of Airbus A318-A321 DMU reports: why a report was taken. The code is C1
 * field 3 (`/C105,62733,4400,...`).
 *
 * Codes 1000, 2000, 3000, 8100 and 8200 mean the same in every report. The others belong to
 * the report: 4310 is a vibration advisory in the engine mechanical report <07> but an
 * overweight bounce landing in the load report <15>. A code not listed here is shown as
 * sent and named as not identified.
 *
 * `X` in a code stands for a digit that counts reports in a programmed series (`600X` covers
 * 6001-6009).
 */

/** Codes with one meaning in every report. */
export const DMU_COMMON_TRIGGERS: Record<string, string> = {
  '1000': 'Manual request from the MCDU',
  '2000': 'Manual request from the remote print button',
  '3000': 'Airline-programmed start logic',
  '8100': 'Requested from the ground (uplink), sent at once',
  '8200': 'Requested from the ground (uplink), sent at the next occurrence',
};

/**
 * Report-specific codes, keyed by report number (two digits). The descriptions name the
 * condition that was met.
 */
export const DMU_REPORT_TRIGGERS: Record<string, Record<string, string>> = {
  // Engine cruise report
  '01': {
    '4000': 'Scheduled (every set number of flight hours or legs)',
    '5000': 'Scheduled with the cruise performance report',
    '600X': 'Stable-frame search, one of a programmed series of reports',
    '7000': 'Follow-up to an engine divergence report <09>',
  },
  // Cruise performance report
  '02': {
    '5000': 'Scheduled (every set number of flight hours or legs)',
  },
  // Engine take-off report
  '04': {
    '4000': 'Scheduled take-off (highest combined EGT in the take-off window)',
    '4100': 'Scheduled take-off, postponed while anti-ice was on',
    '500X': 'One of a series of consecutive take-off reports',
  },
  // Engine gas path advisory report
  '06': {
    '4000': 'Engine stall',
    '5100': 'EGT above limit 1 during take-off',
    '5200': 'EGT above limit 2',
    '5300': 'EGT above limit 3',
    '5400': 'N1 above limit 1',
    '5500': 'N1 above limit 2',
    '5600': 'N2 above limit 1',
    '5700': 'N2 above limit 2',
    '6000': 'Fuel shut-off valve closed in flight',
  },
  // Engine mechanical advisory report
  '07': {
    '4110': 'Oil temperature above limit 1',
    '4120': 'Oil temperature above limit 2',
    '4130': 'Oil temperature above limit 3 for longer than the set time',
    '4210': 'Low oil pressure on the ground',
    '4220': 'Low oil pressure in flight',
    '4230': 'High oil pressure',
    '4310': 'Vibration (VB1) above advisory level',
    '4320': 'Vibration (VB2) above advisory level',
    '4400': 'PSB above its limit',
  },
  // Engine divergence report
  '09': {
    '4110': 'EGT divergence between engines, threshold 1',
    '4120': 'EGT divergence between engines, threshold 2',
    '4130': 'EGT divergence between engines, threshold 3',
    '4140': 'EGT divergence between engines, threshold 4',
    '4150': 'Nacelle temperature divergence, threshold 1',
    '4160': 'Nacelle temperature divergence, threshold 2',
    '4170': 'Nacelle temperature divergence, threshold 3',
    '4180': 'Nacelle temperature divergence, threshold 4',
  },
  // Engine start report
  '10': {
    '4410': 'Start abort: starter air valve fault',
    '4420': 'Start abort: HP fuel shut-off valve failed',
    '4430': 'Start abort: EGT overtemperature',
    '4440': 'Start abort: stall',
    '4450': 'Start abort: ignition failure',
    '4460': 'Hung start',
    '4470': 'Start abort: start data failed',
    '4480': 'Slow start',
    '5000': 'EGT above the start limit',
    '6000': 'Scheduled (every set number of starts)',
    '700X': 'One of a series of consecutive start reports',
  },
  // APU main engine start / idle report
  '13': {
    '4000':
      'Scheduled (first main engine start from the APU in each operating-hour interval)',
  },
  // APU shutdown report
  '14': {
    '4000': 'APU shutdown by its control box',
    '4110': 'APU shutdown: no flame',
    '4120': 'APU shutdown: reverse flow',
    '4130': 'APU shutdown: loss of DC power',
    '4140': 'APU shutdown: high oil temperature',
    '4160': 'APU shutdown: air intake not open',
    '4170': 'APU shutdown: generator high oil temperature',
    '4180': 'APU shutdown: overtemperature',
    '4190': 'APU shutdown: sensor failure',
    '4200': 'APU shutdown: no acceleration',
    '4210': 'APU shutdown: start time exceeded',
    '4220': 'APU shutdown: overspeed',
    '4230': 'APU shutdown: control box failure',
    '4240': 'APU shutdown: low oil pressure',
    '4250': 'APU shutdown: loss of speed',
    '4260': 'APU shutdown: inlet guide vane failure',
  },
  // Load report
  '15': {
    '4100': 'Hard landing: excessive sink rate',
    '4400': 'Hard landing: excessive vertical acceleration',
    '4500': 'Hard landing with bounce: excessive vertical acceleration',
    '4800': 'Overweight landing: excessive sink rate',
    '4900': 'Overweight landing: excessive vertical acceleration',
    '4310': 'Red level overweight hard landing with bounce',
    '4320': 'Amber level overweight hard landing with bounce',
    '4410': 'Red level overweight hard landing',
    '4420': 'Amber level overweight hard landing',
    '4510': 'Red level hard landing with bounce',
    '4520': 'Amber level hard landing with bounce',
    '4610': 'Red level hard landing',
    '4620': 'Amber level hard landing',
    '5100':
      'Turbulence: vertical acceleration above the positive limit, flaps up',
    '5200':
      'Turbulence: vertical acceleration below the negative limit, flaps up',
    '5300': 'Turbulence: vertical acceleration out of limits, flaps extended',
    '5400': 'Spoiler excursion counter overflow',
    '5600': 'Amber level lateral acceleration in flight',
    '5700': 'Red level lateral acceleration in flight',
    '7000': 'Normal landing (sent after every landing)',
  },
  // ECS report
  '19': {
    '4000': 'Air conditioning fault (one of the 41xx-43xx conditions)',
    '4110': 'Duct overheat: flight deck',
    '4120': 'Duct overheat: forward cabin',
    '4130': 'Duct overheat: aft cabin',
    '4140': 'Duct temperature limit exceeded four times: flight deck',
    '4150': 'Duct temperature limit exceeded four times: forward cabin',
    '4160': 'Duct temperature limit exceeded four times: aft cabin',
    '4210': 'Pack 1 compressor outlet above 230 C four times',
    '4220': 'Pack 2 compressor outlet above 230 C four times',
    '4230': 'Pack 1 compressor outlet above 260 C, or pack outlet above 95 C',
    '4240': 'Pack 2 compressor outlet above 260 C, or pack outlet above 95 C',
    '4310': 'Excessive cabin altitude warning',
    '5100': 'Cabin altitude above its limit',
    '5200': 'Cabin differential pressure above its limit',
  },
};

/**
 * Readings of codes that no table names, inferred from traffic. Each is shown marked as
 * tentative.
 */
export const DMU_TENTATIVE_TRIGGERS: Record<string, Record<string, string>> = {
  // Reports of newer units. Each 4000 report comes once per flight in a fixed phase:
  // <03> 6,297 of 6,599 flights, in climb; <22> 5,978 of 6,000, in descent;
  // <26> 2,432 of 2,605, before or during engine start; <27> 5,695 of 5,982, climb or cruise.
  '03': { '4000': 'Scheduled, once per flight' },
  '22': { '4000': 'Scheduled, once per flight' },
  '26': { '4000': 'Scheduled, once per flight' },
  '27': { '4000': 'Scheduled, once per flight' },
  '15': {
    // 1,607 of 1,674 reports sent in the landing roll, all from US-registered aircraft
    '9900': 'Landing (operator-programmed)',
  },
};

/**
 * What a trigger code means in a report, or undefined when it is not identified. `report` is
 * the two-digit report number of a report every operator's unit sends (<01>-<19>, <20>,
 * <22>, <26>, <27>); pass undefined for an airline's own report, whose codes only the common
 * ones can name.
 */
/**
 * How dmuTriggerMeaning applies the tables, written out for the other decoders
 * (`trigger_rules` in testdata/airbus-dmu-layouts.json).
 */
export const DMU_TRIGGER_RULES: string[] = [
  "1. The report's own table (report_triggers[report]) by the exact code.",
  '2. A report key ending in X (600X) covers the codes whose first three characters match and whose last character is a digit 1-9: 6001-6009, never 6000.',
  '3. The common table (common_triggers) by the exact code.',
  "4. Any other four-digit code starting with 3 is airline-programmed start logic: common_triggers['3000'].",
  "5. The report's tentative table (tentative_triggers[report]), with ' (tentative)' appended.",
  '6. Otherwise there is no meaning: leave trigger_meaning out and keep the code in trigger.',
];

export function dmuTriggerMeaning(
  code: string,
  report?: string,
): string | undefined {
  const table = report ? DMU_REPORT_TRIGGERS[report] : undefined;
  if (table) {
    if (table[code]) return table[code];
    const series = table[`${code.substring(0, 3)}X`];
    if (series && /^\d{3}[1-9]$/.test(code)) return series;
  }
  if (DMU_COMMON_TRIGGERS[code]) return DMU_COMMON_TRIGGERS[code];
  // the 3xxx block is left to the airline's own start logics
  if (/^3\d{3}$/.test(code)) return DMU_COMMON_TRIGGERS['3000'];
  const tentative = report ? DMU_TENTATIVE_TRIGGERS[report]?.[code] : undefined;
  return tentative ? `${tentative} (tentative)` : undefined;
}
