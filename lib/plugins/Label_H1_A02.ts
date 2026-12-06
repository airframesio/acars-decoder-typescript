import { AcmsLegacyReport, Field, Group } from './AcmsLegacyReport';

const tenths = (unit: string) => ({ divisor: 10, decimals: 1, unit });
const whole = (unit: string) => ({ divisor: 1, decimals: 0, unit });

const VIBRATION: Field[] = [
  { key: 'vn', label: 'Fan Vibration, N1 Track (VN)', unscaled: true },
  {
    key: 'vl',
    label: 'Turbine Rear Frame Vibration, N1 Track (VL)',
    unscaled: true,
  },
  { key: 'pha', label: 'Fan Phase Angle (PHA)', scale: whole(' degrees') },
  {
    key: 'pht',
    label: 'Turbine Rear Frame Phase Angle (PHT)',
    scale: whole(' degrees'),
  },
];

export const A02_GROUPS: Group[] = [
  {
    blocks: ['CE', 'CN'],
    fields: [
      { key: 'tat', label: 'Total Air Temperature', scale: tenths(' C') },
      {
        key: 'altitude',
        label: 'Pressure Altitude',
        scale: whole(' feet'),
        first: true,
      },
      { key: 'cas', label: 'Calibrated Airspeed', scale: whole(' knots') },
      {
        key: 'mach',
        label: 'Mach',
        scale: { divisor: 1000, decimals: 3, unit: '' },
        first: true,
      },
      { key: 'gross_weight', label: 'Gross Weight', first: true },
      { key: 'cg', label: 'Centre of Gravity (CG)', unscaled: true },
      { key: 'dmu_software', label: 'DMU Software (DMU/SW)' },
    ],
  },
  {
    blocks: ['EC', 'EE'],
    cfm: true,
    fields: [
      { key: 'engine_serial', label: 'Engine Serial Number' },
      {
        key: 'engine_hours',
        label: 'Engine Flight Hours (EHRS)',
        unscaled: true,
      },
      {
        key: 'engine_running_time',
        label: 'Engine Running Time (ERT)',
        unscaled: true,
      },
      { key: 'engine_cycles', label: 'Engine Cycles (ECYC)', unscaled: true },
      // a constant 73 on every report seen, so not a live autopilot status
      { key: 'ap', label: 'AP (meaning contested)' },
      {
        key: 'quality_aircraft',
        label: 'Aircraft Stability Quality (QA, 00 best)',
        unscaled: true,
      },
      {
        key: 'quality_engine',
        label: 'Engine Stability Quality (QE, 00 best)',
        unscaled: true,
      },
    ],
  },
  {
    blocks: ['N1', 'N2'],
    cfm: true,
    fields: [
      { key: 'n1', label: 'N1', scale: tenths(' %') },
      { key: 'n1_command', label: 'N1 Command', scale: tenths(' %') },
      { key: 'n2', label: 'N2', scale: tenths(' %') },
      { key: 'egt', label: 'EGT', scale: tenths(' C') },
      { key: 'fuel_flow', label: 'Fuel Flow' },
      { key: 'ps13', label: 'PS13 Static Pressure', unscaled: true },
    ],
  },
  {
    blocks: ['S1', 'S2'],
    cfm: true,
    fields: [
      { key: 'p25', label: 'P25 Compressor Pressure', unscaled: true },
      { key: 't25', label: 'T25 Compressor Temperature', unscaled: true },
      { key: 'p3', label: 'P3 Compressor Discharge Pressure', unscaled: true },
      {
        key: 't3',
        label: 'T3 Compressor Discharge Temperature',
        unscaled: true,
      },
      { key: 't5', label: 'T5 Station 5 Temperature', unscaled: true },
      {
        key: 'vsv',
        label: 'Variable Stator Vane Position (VSV)',
        unscaled: true,
      },
      {
        key: 'vbv',
        label: 'Variable Bleed Valve Position (VBV)',
        unscaled: true,
      },
    ],
  },
  {
    blocks: ['T1', 'T2'],
    cfm: true,
    fields: [
      {
        key: 'hpt_clearance',
        label: 'HPT Clearance Control',
        scale: whole(' %'),
      },
      {
        key: 'lpt_clearance',
        label: 'LPT Clearance Control',
        scale: whole(' %'),
      },
      { key: 'generator_load', label: 'Generator Load', scale: whole(' %') },
      {
        key: 'precooler_pressure',
        label: 'Precooler Inlet Pressure',
        scale: whole(' psi'),
      },
      {
        key: 'nacelle_temperature',
        label: 'Nacelle Temperature',
        scale: whole(' C'),
      },
      { key: 'pt2', label: 'PT2 Total Pressure', unscaled: true },
      {
        key: 'oil_consumption',
        label: 'Oil Consumption (OIQH)',
        unscaled: true,
      },
    ],
  },
  {
    blocks: ['V1', 'V2'],
    cfm: true,
    fields: [
      ...VIBRATION,
      { key: 'vc', label: 'Fan Vibration, N2 Track (VC)', unscaled: true },
      {
        key: 'vh',
        label: 'Turbine Rear Frame Vibration, N2 Track (VH)',
        unscaled: true,
      },
      { key: 'evm', label: 'Vibration Monitoring Status (EVM)' },
    ],
  },
  {
    // from the last stable descent: N1 61.7-62.1 %, against 91.5-93.1 % in V5/V6
    blocks: ['V3', 'V4'],
    cfm: true,
    fields: [
      ...VIBRATION.map((f) => ({
        ...f,
        key: `descent_${f.key}`,
        label: `Descent ${f.label}`,
      })),
      { key: 'descent_n1', label: 'Descent N1', scale: tenths(' %') },
    ],
  },
  {
    // from the last stable climb
    blocks: ['V5', 'V6'],
    cfm: true,
    fields: [
      ...VIBRATION.map((f) => ({
        ...f,
        key: `climb_${f.key}`,
        label: `Climb ${f.label}`,
      })),
      { key: 'climb_n1', label: 'Climb N1', scale: tenths(' %') },
    ],
  },
  {
    blocks: ['V7', 'V8'],
    cfm: true,
    fields: [
      { key: 'oil_pressure', label: 'Oil Pressure (OIP)', unscaled: true },
      {
        key: 'oil_temperature',
        label: 'Oil Temperature (OIT)',
        unscaled: true,
      },
      { key: 'ecw1', label: 'Engine Control Word 1 (ECW1, hex)' },
      { key: 'ssel', label: 'Sensor Selection (SSEL)' },
    ],
  },
  {
    blocks: ['X1', 'X2'],
    fields: [
      // kilograms; X2 is above X1 on every report seen, so which is left and which right is
      // not established
      {
        key: 'wing_fuel',
        label: 'Inner Wing Fuel Quantity (WFQ, X1 / X2)',
        scale: whole(' kg'),
      },
      { key: 'elevator', label: 'Elevator Position', unscaled: true },
      { key: 'aoa', label: 'Angle of Attack', unscaled: true },
      { key: 'sideslip', label: 'Sideslip Angle', unscaled: true },
      {
        key: 'flight_path_acceleration',
        label: 'Flight Path Acceleration (CFPG)',
        unscaled: true,
      },
      {
        key: 'inertial_vertical_speed',
        label: 'Inertial Vertical Speed (CIVV)',
        unscaled: true,
      },
    ],
  },
  {
    blocks: ['X3'],
    fields: [
      { key: 'rudder', label: 'Rudder Position', unscaled: true },
      { key: 'rudder_trim', label: 'Rudder Trim', unscaled: true },
      { key: 'aileron_left', label: 'Left Aileron', unscaled: true },
      { key: 'aileron_right', label: 'Right Aileron', unscaled: true },
      { key: 'stabilizer', label: 'Horizontal Stabilizer', unscaled: true },
      { key: 'roll', label: 'Roll Attitude', unscaled: true },
      { key: 'yaw', label: 'Yaw Rate', unscaled: true },
    ],
  },
  {
    blocks: ['X4', 'X5'],
    fields: [
      { key: 'roll_spoiler_2', label: 'Roll Spoiler 2', unscaled: true },
      { key: 'roll_spoiler_3', label: 'Roll Spoiler 3', unscaled: true },
      { key: 'roll_spoiler_4', label: 'Roll Spoiler 4', unscaled: true },
      { key: 'roll_spoiler_5', label: 'Roll Spoiler 5', unscaled: true },
      { key: 'flap', label: 'Flap Position', unscaled: true },
      { key: 'slat', label: 'Slat Position', unscaled: true },
    ],
  },
  {
    blocks: ['X6', 'X7'],
    fields: [
      { key: 'true_heading', label: 'True Heading', scale: tenths(' degrees') },
      { key: 'longitude', label: 'Longitude' },
      { key: 'latitude', label: 'Latitude' },
      { key: 'wind_speed', label: 'Wind Speed', scale: whole(' knots') },
      {
        key: 'wind_direction',
        label: 'Wind Direction',
        scale: whole(' degrees'),
      },
      {
        key: 'fuel_temperature',
        label: 'Fuel Temperature',
        scale: tenths(' C'),
      },
      { key: 'fuel_density', label: 'Fuel Density (FD)', unscaled: true },
    ],
  },
];

const BLOCK = /^(CC|C1|CE|CN|EC|EE|N1|N2|S1|S2|T1|T2|V[1-8]|X[1-7])(.*)$/;

/**
 * Airbus ACMS cruise performance report <02> (A02), sent on H1 by A319, A320
 * and A321s. Header, then `/`-separated blocks: CC flight, C1 report codes,
 * CE/CN air data, per-engine pairs EC/EE, N1/N2, S1/S2, T1/T2, V1-V8, then
 * aircraft X1-X7. The engine blocks follow the CFMI Advanced EVMU layout;
 * aircraft with another engine maker send them in another layout, shown as
 * sent.
 */
export class Label_H1_A02 extends AcmsLegacyReport {
  name = 'label-h1-a02';

  protected reportNumber = '02';
  protected description = 'Cruise Performance Report';
  protected blockRegex = BLOCK;
  protected groups = A02_GROUPS;

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['A02/A'],
    };
  }
}
