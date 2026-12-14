/**
 * An approach a D-ATIS says to expect or is in use, e.g. `ILS Z RWY 9R` or
 * `VISUAL APCH RY 31L`.
 */
export interface AtisApproach {
  /** approach type as sent, without the chart letter (`ILS`, `RNAV GPS`, `VISUAL`) */
  type: string;
  /** chart letter (`Z` in `ILS Z RWY 9R`; `RNAV YANKEE` is given as `Y`) */
  variant?: string;
  /** runway as sent, without spaces (`9R`, `04L`); absent when none is named */
  runway?: string;
}

/**
 * The surface wind a D-ATIS gives (`09006KT`, `VRB03KT`,
 * `WIND 050 DEG, 4 KT`); a trend wind later in the text is not this one.
 */
export interface AtisWind {
  /** degrees the wind blows from, as sent (`360` stays 360); absent when variable or calm */
  direction?: number;
  /** true when sent as variable (`VRB`) */
  variable?: boolean;
  /** knots; 0 when calm */
  speed: number;
  /** knots */
  gust?: number;
}
