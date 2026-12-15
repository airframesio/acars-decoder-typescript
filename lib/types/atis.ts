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
