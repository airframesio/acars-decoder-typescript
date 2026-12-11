import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  ACMS_PHASES,
  GE_REPORTS,
  MaintenanceReport,
  faultSummary,
  monthNumber,
  parseAirbusPostFlight,
  parseAcmfSnapshot,
  parseApm,
  parseBoeingAcms,
  parseBoeingAhm,
  parseCruiseReport,
  parseSb01,
  parseDelta239,
  parseFdeList,
  parseGeEngine,
  parseMdc,
  parseApuStartReport,
  parseEngineReport701,
  parseLruConfig,
  parsePlf,
  parseSwaEngineSnapshot,
  parseUalHydraulic,
  parseUalPneumatic,
  utcEpoch,
} from '../utils/maintenance';
import { parseMoreReports, REPORT_PHASES } from '../utils/maintenance_reports';
import { ResultFormatter } from '../utils/result_formatter';

/**
 * Maintenance and engine monitoring reports on H1: Bombardier MDC pages,
 * Boeing PLF fault reports, flight deck effect lists, Boeing APM snapshots,
 * ACMF snapshot files, Boeing 747/777 ACMS reports, GE engine reports, United
 * HYD/PNM reports, Delta 239 reports, Boeing 737 ACMS reports (A53A, A86B,
 * B31B, B43C), cruise reports (CRZN), 777 SB01 snapshots and 787 `#EI`
 * uplinks. Airbus ACMS reports
 * (`A320,...REPnnn`) are read by Label_H1_Airbus_ACMS.
 */
export class Label_H1_Maintenance extends DecoderPlugin {
  name = 'label-h1-maintenance';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: [
        'PAGE ',
        'MDC REPORT:',
        'PLF ',
        'FDE',
        'B03A',
        'APM ',
        '#CFBAPM ',
        'ACMF',
        'APM_REPORT',
        'ACM',
        '/ILNGE7X.',
        'HYD',
        'PNM',
        'CFG',
        'APU START REPORT',
        '<701>',
        'A53A',
        'A86B',
        'B31B',
        'B43C',
        'CRZN',
        'SB01',
        '- #EI',
        'MPF',
        // maintenance_reports.ts: engine reports and doors pages, Boeing
        // named ACMS reports, B07B and B43C second blocks, A220 CSV
        // reports, Embraer MM and Air France fuel reports.
        '<',
        'SS',
        'AHM',
        'EB',
        'B07B',
        'FAUTO',
        'SED',
        'R',
        'MM',
        'OP ',
        // Delta 239 reports, Southwest engine snapshots (8X201, 7X773) and
        // CRJ MDC pages numbered `2-115`.
        ...'0123456789'.split(''),
      ],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'Maintenance Report');
    const text = message.text;
    const decoded =
      this.mdc(result, text) ||
      this.plf(result, text) ||
      this.fdeList(result, text) ||
      this.apm(result, text) ||
      this.acmfSnapshot(result, text) ||
      this.boeingAcms(result, text) ||
      this.geEngine(result, text) ||
      this.ualHydraulic(result, text) ||
      this.ualPneumatic(result, text) ||
      this.delta239(result, text) ||
      this.swaEngine(result, text) ||
      this.lruConfig(result, text) ||
      this.apuStart(result, text) ||
      this.engineReport701(result, text) ||
      this.boeingAhm(result, text) ||
      this.cruiseReport(result, text) ||
      this.sb01(result, text) ||
      this.eiCommand(result, text) ||
      this.postFlight(result, text) ||
      this.moreReports(result, text);
    if (!decoded) {
      return this.failUnknown(result, text, options);
    }
    this.setDecodeLevel(result, true);
    return result;
  }

  /** Airbus post-flight report (MPF): every warning and failure of the flight. */
  private postFlight(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('MPF')) return false;
    const pfr = parseAirbusPostFlight(text);
    if (!pfr) return false;
    result.formatted.description = 'Post Flight Report';
    if (pfr.tail) ResultFormatter.tail(result, pfr.tail);
    if (pfr.flight) ResultFormatter.flightNumber(result, pfr.flight);
    // Four letters are ICAO, three IATA; anything else stays unread.
    const kind = (code: string) =>
      /^[A-Z]{4}$/.test(code)
        ? 'ICAO'
        : /^[A-Z]{3}$/.test(code)
          ? 'IATA'
          : null;
    const dep = kind(pfr.departure);
    if (dep) ResultFormatter.departureAirport(result, pfr.departure, dep);
    else if (pfr.departure) pfr.unparsed.push(`DA${pfr.departure}`);
    const arr = kind(pfr.arrival);
    if (arr) ResultFormatter.arrivalAirport(result, pfr.arrival, arr);
    else if (pfr.arrival) pfr.unparsed.push(`DS${pfr.arrival}`);
    if (!isNaN(pfr.start)) ResultFormatter.timestamp(result, pfr.start);
    reportItems(result, pfr.report);
    if (pfr.unparsed.length)
      ResultFormatter.unknownArr(result, pfr.unparsed, '/');
    return true;
  }

  private mdc(result: DecodeResult, text: string): boolean {
    if (
      !text.startsWith('PAGE ') &&
      !text.startsWith('MDC REPORT:') &&
      !/^\d/.test(text)
    )
      return false;
    const mdc = parseMdc(text);
    if (!mdc) return false;
    result.formatted.description = 'MDC Report';
    const date = /^(\d\d)([A-Za-z]{3})(\d{4})$/.exec(mdc.header.date ?? '');
    const time = /^(\d\d):(\d\d)$/.exec(mdc.header.time ?? '');
    if (date && time) {
      const ts = utcEpoch(
        Number(date[3]),
        monthNumber(date[2]),
        Number(date[1]),
        Number(time[1]),
        Number(time[2]),
      );
      if (!isNaN(ts)) ResultFormatter.timestamp(result, ts);
    }
    if (mdc.header.filename) {
      ResultFormatter.raw(
        result,
        'report_file',
        'FILE',
        'Report File',
        mdc.header.filename,
      );
    }
    if (mdc.leg) {
      ResultFormatter.raw(result, 'leg', 'LEG', 'Leg', mdc.leg);
    }
    reportItems(result, mdc.report);
    remaining(result, mdc.unparsed);
    return true;
  }

  private plf(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('PLF ')) return false;
    const plf = parsePlf(text);
    if (!plf) return false;
    result.formatted.description = 'Present Leg Faults';
    ResultFormatter.tail(result, plf.header.tail);
    ResultFormatter.flightNumber(result, plf.header.flight);
    ResultFormatter.departureAirport(result, plf.header.departure);
    ResultFormatter.arrivalAirport(result, plf.header.arrival);
    if (!isNaN(plf.timestamp)) ResultFormatter.timestamp(result, plf.timestamp);
    reportItems(result, plf.report);
    // The airline code before the tail is IATA, which several airlines
    // share, so it is kept unread rather than published.
    remaining(result, [
      ...(plf.header.airline ? [plf.header.airline] : []),
      ...plf.unparsed,
    ]);
    return true;
  }

  private fdeList(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('FDE')) return false;
    const fde = parseFdeList(text);
    if (!fde) return false;
    result.formatted.description = 'Flight Deck Effects';
    // Month and day only: the year is not sent.
    ResultFormatter.month(result, fde.month);
    ResultFormatter.day(result, fde.day);
    ResultFormatter.timestamp(
      result,
      DateTimeUtils.convertHHMMSSToTod(fde.time),
    );
    ResultFormatter.unknown(result, fde.suffix, '\n');
    reportItems(result, fde.report);
    remaining(result, fde.unparsed);
    return true;
  }

  private apm(result: DecodeResult, text: string): boolean {
    if (
      !text.startsWith('B03A') &&
      !text.startsWith('APM ') &&
      !text.startsWith('#CFBAPM ')
    )
      return false;
    const apm = parseApm(text);
    if (!apm) return false;
    const s = apm.snapshot;
    result.formatted.description = 'Airplane Performance Monitoring';
    ResultFormatter.tail(result, s.tail);
    ResultFormatter.flightNumber(result, s.flight);
    ResultFormatter.departureAirport(result, s.departure);
    ResultFormatter.arrivalAirport(result, s.arrival);
    const ts = utcEpoch(
      Number(s.date.substring(4, 6)),
      Number(s.date.substring(2, 4)),
      Number(s.date.substring(0, 2)),
      Number(s.time.substring(0, 2)),
      Number(s.time.substring(2, 4)),
      Number(s.time.substring(4, 6)),
    );
    if (!isNaN(ts)) ResultFormatter.timestamp(result, ts);
    if (s.latitude !== undefined && s.longitude !== undefined) {
      ResultFormatter.position(result, {
        latitude: s.latitude,
        longitude: s.longitude,
      });
    }
    if (s.mach !== undefined) ResultFormatter.mach(result, s.mach);
    if (s.true_airspeed !== undefined)
      ResultFormatter.airspeed(result, s.true_airspeed);
    if (s.altitude !== undefined) ResultFormatter.altitude(result, s.altitude);
    if (s.total_air_temperature !== undefined) {
      ResultFormatter.totalAirTemp(result, String(s.total_air_temperature));
    }
    if (s.gross_weight !== undefined)
      ResultFormatter.grossWeight(result, s.gross_weight);
    const report: MaintenanceReport = {
      family: 'apm',
      report: 'APM',
      name: 'Airplane Performance Monitoring',
      parameters: [],
    };
    if (s.model) report.aircraft_type = s.model;
    if (s.page !== undefined) report.part = s.page;
    if (s.calibrated_airspeed !== undefined) {
      report.parameters!.push({
        name: 'CAS',
        value: s.calibrated_airspeed,
        unit: 'KT',
      });
    }
    // Pounds per hour and percent in this layout (see parseApm).
    s.fuel_flow?.forEach((f) =>
      report.parameters!.push({
        name: `ENG ${f.engine} FUEL FLOW`,
        value: f.value,
        unit: 'LB/HR',
      }),
    );
    s.n1?.forEach((f) =>
      report.parameters!.push({
        name: `ENG ${f.engine} N1`,
        value: f.value,
        unit: '%',
      }),
    );
    if (report.parameters!.length === 0) delete report.parameters;
    reportItems(result, report);
    if (apm.rest.replace(/[,\s]/g, '').length > 0) {
      ResultFormatter.unknown(result, apm.rest, ',');
    }
    return true;
  }

  private acmfSnapshot(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('ACMF') && !text.startsWith('APM_REPORT'))
      return false;
    const acmf = parseAcmfSnapshot(text);
    if (!acmf) return false;
    const s = acmf.snapshot;
    result.formatted.description = 'ACMF Snapshot Report';
    if (s.tail) ResultFormatter.tail(result, s.tail);
    if (!isNaN(s.timestamp)) ResultFormatter.timestamp(result, s.timestamp);
    const report: MaintenanceReport = {
      family: 'acmf_snapshot',
      report: s.report,
      name: s.phase
        ? `${s.report} ${titleCase(s.phase)}`
        : s.report.replace(/_/g, ' '),
    };
    if (s.phase) report.phase = s.phase;
    reportItems(result, report);
    ResultFormatter.raw(result, 'report_file', 'FILE', 'Report File', s.file);
    if (s.application) {
      ResultFormatter.raw(
        result,
        'software_version',
        'SWVER',
        'Software Version',
        `${s.application} ${s.application_version} (SW ${s.software_version})`,
      );
    }
    remaining(result, acmf.unparsed);
    return true;
  }

  private boeingAcms(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('ACM')) return false;
    const acms = parseBoeingAcms(text);
    if (!acms) return false;
    const h = acms.header;
    result.formatted.description = 'ACMS Report';
    ResultFormatter.tail(result, h.tail);
    ResultFormatter.flightNumber(result, h.flight);
    ResultFormatter.departureAirport(result, h.departure);
    ResultFormatter.arrivalAirport(result, h.arrival);
    const ts = utcEpoch(
      Number(h.date.substring(4, 6)),
      Number(h.date.substring(2, 4)),
      Number(h.date.substring(0, 2)),
      Number(h.time.substring(0, 2)),
      Number(h.time.substring(2, 4)),
      Number(h.time.substring(4, 6)),
    );
    if (!isNaN(ts)) ResultFormatter.timestamp(result, ts);
    const phase = ACMS_PHASES[h.phase];
    reportItems(result, {
      family: 'boeing_acms',
      report: `ACM${h.report}`,
      name: phase ? `ACMS ${h.report} ${phase}` : `ACMS ${h.report}`,
      phase: h.phase,
    });
    // Format version, report variant and counter are not named fields yet.
    ResultFormatter.unknown(
      result,
      `${h.version},${h.variant},${h.counter}`,
      ',',
    );
    if (acms.rest) ResultFormatter.unknown(result, acms.rest, ',');
    return true;
  }

  private boeingAhm(result: DecodeResult, text: string): boolean {
    if (!/^(A53A|A86B|B31B|B43C)/.test(text)) return false;
    const r = parseBoeingAhm(text);
    if (!r) return false;
    result.formatted.description = 'ACMS Report';
    if (r.tail) ResultFormatter.tail(result, r.tail);
    if (r.flight) ResultFormatter.flightNumber(result, r.flight);
    ResultFormatter.departureAirport(result, r.departure);
    ResultFormatter.arrivalAirport(result, r.arrival);
    if (r.timestamp !== undefined) {
      ResultFormatter.timestamp(result, r.timestamp);
    }
    dayAndTime(result, r);
    const phase = ACMS_PHASES[r.phase];
    reportItems(result, {
      family: 'boeing_ahm',
      report: r.report,
      name: phase ? `ACMS ${r.report} ${phase}` : `ACMS ${r.report}`,
      phase: r.phase,
    });
    if (r.software) {
      ResultFormatter.raw(
        result,
        'software_version',
        'SWVER',
        'Software Version',
        r.software,
      );
    }
    // The counter and the digits beside the flight are not named yet.
    if (r.unread.length) ResultFormatter.unknown(result, r.unread.join(','));
    if (r.rest.trim()) ResultFormatter.unknown(result, r.rest, ',');
    return true;
  }

  private cruiseReport(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('CRZN')) return false;
    const r = parseCruiseReport(text);
    if (!r) return false;
    result.formatted.description = 'Cruise Report';
    ResultFormatter.tail(result, r.tail);
    if (r.flight) ResultFormatter.flightNumber(result, r.flight);
    ResultFormatter.departureAirport(result, r.departure, r.airport_type);
    ResultFormatter.arrivalAirport(result, r.arrival, r.airport_type);
    dayAndTime(result, r);
    reportItems(result, {
      family: 'cruise_report',
      report: 'CRZN',
      name: 'Cruise Report',
    });
    if (r.unread.length) ResultFormatter.unknown(result, r.unread.join(','));
    if (r.rest.trim()) ResultFormatter.unknown(result, r.rest, ',');
    return true;
  }

  private sb01(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('SB01')) return false;
    const r = parseSb01(text);
    if (!r) return false;
    result.formatted.description = 'ACMS Report';
    ResultFormatter.timestamp(result, DateTimeUtils.convertHHMMSSToTod(r.time));
    const phase = ACMS_PHASES[r.phase];
    reportItems(result, {
      family: 'acms_snapshot',
      report: 'SB01',
      name: phase ? `ACMS SB01 ${phase}` : 'ACMS SB01',
      phase: r.phase,
    });
    // The variant (`6BA`) and the engine values are not read yet.
    ResultFormatter.unknown(result, r.variant, ',');
    if (r.rest) ResultFormatter.unknown(result, r.rest, ',');
    return true;
  }

  /**
   * Boeing 787 `#EI` uplinks: `- #EIEM07R0`, `- #EIEM26A1`, `- #EIEM10S`.
   * The command (`EM`) and its number are shown; the code after them is not
   * known yet.
   */
  private eiCommand(result: DecodeResult, text: string): boolean {
    const m = /^- #EI([A-Z]{2})(\d\d)([A-Z][A-Z0-9]?)\s*$/.exec(text);
    if (!m) return false;
    result.formatted.description = 'Maintenance Uplink';
    ResultFormatter.raw(
      result,
      'maintenance_command',
      'CMD',
      'Command',
      `${m[1]} ${m[2]}`,
      { sublabel: 'EI', command: m[1], number: Number(m[2]) },
    );
    ResultFormatter.unknown(result, m[3], ',');
    return true;
  }

  private geEngine(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('/ILNGE7X.')) return false;
    const ge = parseGeEngine(text);
    if (!ge) return false;
    const h = ge.header;
    result.formatted.description = 'GE Engine Report';
    ResultFormatter.groundAddress(result, h.address);
    ResultFormatter.tail(result, h.tail);
    ResultFormatter.flightNumber(result, h.flight);
    if (h.departure) ResultFormatter.departureAirport(result, h.departure);
    if (h.arrival) ResultFormatter.arrivalAirport(result, h.arrival);
    ResultFormatter.timestamp(result, h.timestamp);
    const name = GE_REPORTS[h.report];
    reportItems(result, {
      family: 'ge_engine',
      report: h.report,
      name: name ? `GE Engine ${name}` : `GE Engine ${h.report}`,
      engine: h.engine,
    });
    ResultFormatter.raw(
      result,
      'engine_position',
      'ENG',
      'Engine',
      String(h.engine),
      h.engine,
    );
    // The format version and the IATA airline code are kept unread.
    ResultFormatter.unknown(result, `${h.version},${h.airline}`, ',');
    if (ge.rest) ResultFormatter.unknown(result, ge.rest, ',');
    return true;
  }

  private ualHydraulic(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('HYD')) return false;
    const hyd = parseUalHydraulic(text);
    if (!hyd) return false;
    result.formatted.description = 'Hydraulic Report';
    ResultFormatter.tail(result, hyd.tail);
    ResultFormatter.departureAirport(result, hyd.departure);
    ResultFormatter.arrivalAirport(result, hyd.arrival);
    // DDMMYY, no time. The year has no field without a time; it is kept.
    ResultFormatter.day(result, Number(hyd.date.substring(0, 2)));
    ResultFormatter.month(result, Number(hyd.date.substring(2, 4)));
    ResultFormatter.unknown(result, hyd.date.substring(4, 6), ',');
    reportItems(result, {
      family: 'ual_hydraulic',
      report: 'HYD',
      name: 'Hydraulic Report',
    });
    ResultFormatter.unknown(result, hyd.rest, ',');
    return true;
  }

  private ualPneumatic(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('PNM')) return false;
    const pnm = parseUalPneumatic(text);
    if (!pnm) return false;
    result.formatted.description = 'Pneumatic Report';
    ResultFormatter.tail(result, pnm.tail);
    ResultFormatter.departureAirport(result, pnm.departure);
    ResultFormatter.arrivalAirport(result, pnm.arrival);
    const report: MaintenanceReport = {
      family: 'ual_pneumatic',
      report: 'PNM',
      name: 'Pneumatic Report',
      phase: pnm.phase,
    };
    if (pnm.type) report.aircraft_type = pnm.type;
    reportItems(result, report);
    ResultFormatter.unknown(result, pnm.rest, ',');
    return true;
  }

  private swaEngine(result: DecodeResult, text: string): boolean {
    const swa = parseSwaEngineSnapshot(text);
    if (!swa) return false;
    const s = swa.snapshot;
    const phase = SWA_PHASES[s.phase];
    result.formatted.description = 'Engine Report';
    ResultFormatter.flightNumber(result, s.flight);
    ResultFormatter.departureAirport(result, s.departure);
    ResultFormatter.arrivalAirport(result, s.arrival);
    ResultFormatter.timestamp(result, s.timestamp);
    if (s.latitude !== undefined && s.longitude !== undefined) {
      ResultFormatter.position(result, {
        latitude: s.latitude,
        longitude: s.longitude,
      });
    }
    ResultFormatter.altitude(result, s.altitude);
    ResultFormatter.mach(result, s.mach);
    ResultFormatter.temperature(result, String(s.static_air_temperature));
    ResultFormatter.totalAirTemp(result, String(s.total_air_temperature));
    ResultFormatter.grossWeight(result, s.gross_weight);
    const report: MaintenanceReport = {
      family: 'swa_engine',
      report: s.report,
      name: phase ? `Engine ${phase} Report` : `Engine Report ${s.phase}`,
      aircraft_type: s.aircraft_type,
      phase: s.phase,
      parameters: [
        { name: 'CAS', value: s.calibrated_airspeed, unit: 'KT' },
        ...s.engines.flatMap((e) =>
          e.values.map((v) => ({ ...v, name: `ENG ${e.engine} ${v.name}` })),
        ),
      ],
    };
    reportItems(result, report);
    // The ship number is the airline's, not the registration; it stays
    // unread with the other unnamed fields.
    ResultFormatter.unknown(result, `${s.ship},${swa.rest}`, ',');
    return true;
  }

  private lruConfig(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('CFG')) return false;
    const cfg = parseLruConfig(text);
    if (!cfg) return false;
    const h = cfg.header;
    result.formatted.description = 'LRU Configuration Report';
    ResultFormatter.tail(result, h.tail);
    ResultFormatter.flightNumber(result, h.flight);
    ResultFormatter.departureAirport(result, h.departure);
    ResultFormatter.arrivalAirport(result, h.arrival);
    if (!isNaN(cfg.timestamp)) ResultFormatter.timestamp(result, cfg.timestamp);
    reportItems(result, cfg.report);
    if (cfg.unparsed.length > 0) {
      ResultFormatter.unknown(result, cfg.unparsed.join(','), ',');
    }
    return true;
  }

  private apuStart(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('APU START REPORT')) return false;
    const apu = parseApuStartReport(text);
    if (!apu) return false;
    result.formatted.description = 'APU Start Report';
    const s = apu.start;
    if (s.departure) ResultFormatter.departureAirport(result, s.departure);
    if (s.arrival) ResultFormatter.arrivalAirport(result, s.arrival);
    if (s.flight) ResultFormatter.flightNumber(result, s.flight);
    if (s.day !== undefined) ResultFormatter.day(result, s.day);
    if (s.month !== undefined) ResultFormatter.month(result, s.month);
    if (s.time) {
      ResultFormatter.timestamp(
        result,
        DateTimeUtils.convertHHMMSSToTod(s.time),
      );
    }
    if (s.altitude !== undefined) ResultFormatter.altitude(result, s.altitude);
    if (s.mach !== undefined) ResultFormatter.mach(result, s.mach);
    reportItems(result, apu.report);
    if (apu.unparsed.length > 0) {
      ResultFormatter.unknown(result, apu.unparsed.join(','), ',');
    }
    return true;
  }

  /** The layouts of maintenance_reports.ts. */
  private moreReports(result: DecodeResult, text: string): boolean {
    const r = parseMoreReports(text);
    if (!r) return false;
    const family = r.report.family;
    result.formatted.description =
      family === 'engine_report'
        ? 'Engine Report'
        : family === 'door_report'
          ? 'Doors Report'
          : family === 'fuel_report'
            ? 'Fuel Report'
            : family === 'embraer_mm'
              ? 'Embraer MM Report'
              : 'ACMS Report';
    if (r.tail) ResultFormatter.tail(result, r.tail);
    if (r.flight) ResultFormatter.flightNumber(result, r.flight);
    if (r.departure) ResultFormatter.departureAirport(result, r.departure);
    if (r.arrival) ResultFormatter.arrivalAirport(result, r.arrival);
    if (r.timestamp !== undefined) {
      ResultFormatter.timestamp(result, r.timestamp);
    } else {
      if (r.year !== undefined) {
        ResultFormatter.raw(
          result,
          'year',
          'YEAR',
          'Year',
          String(r.year),
          r.year,
        );
      }
      dayAndTime(result, r);
    }
    if (r.latitude !== undefined && r.longitude !== undefined) {
      ResultFormatter.position(result, {
        latitude: r.latitude,
        longitude: r.longitude,
      });
    }
    if (r.altitude !== undefined) ResultFormatter.altitude(result, r.altitude);
    const phase = r.report.phase;
    if (phase) {
      ResultFormatter.raw(
        result,
        'flight_phase',
        'PHASE',
        'Flight Phase',
        REPORT_PHASES[phase] ? `${REPORT_PHASES[phase]} (${phase})` : phase,
        phase,
      );
    }
    if (r.report.software) {
      ResultFormatter.raw(
        result,
        'software_version',
        'SWVER',
        'Software Version',
        r.report.software,
      );
    }
    reportItems(result, r.report);
    for (const d of r.report.doors ?? []) {
      result.formatted.items.push({
        type: 'door',
        code: 'DOOR',
        label: `${d.door} Door ${d.state === 'open' ? 'Open' : 'Closed'}`,
        value: `Day ${d.day} ${d.time.substring(0, 2)}:${d.time.substring(2, 4)}:${d.time.substring(4, 6)}`,
      });
    }
    remaining(result, r.unread);
    return true;
  }

  private engineReport701(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('<701>')) return false;
    const r = parseEngineReport701(text);
    if (!r) return false;
    const e = r.engine;
    result.formatted.description = 'Engine Report';
    ResultFormatter.tail(result, e.tail);
    ResultFormatter.flightNumber(result, e.flight);
    ResultFormatter.departureAirport(result, e.departure);
    ResultFormatter.arrivalAirport(result, e.arrival);
    if (!isNaN(e.timestamp)) ResultFormatter.timestamp(result, e.timestamp);
    if (e.latitude !== undefined && e.longitude !== undefined) {
      ResultFormatter.position(result, {
        latitude: e.latitude,
        longitude: e.longitude,
      });
    }
    if (e.altitude !== undefined) ResultFormatter.altitude(result, e.altitude);
    if (e.mach !== undefined) ResultFormatter.mach(result, e.mach);
    if (e.total_air_temperature !== undefined) {
      ResultFormatter.totalAirTemp(result, String(e.total_air_temperature));
    }
    reportItems(result, r.report);
    remaining(result, r.unparsed);
    return true;
  }

  private delta239(result: DecodeResult, text: string): boolean {
    if (!text.startsWith('239')) return false;
    const d = parseDelta239(text);
    if (!d) return false;
    const r = d.report;
    result.formatted.description = 'Delta 239 Report';
    ResultFormatter.tail(result, r.tail);
    ResultFormatter.flightNumber(result, r.flight);
    ResultFormatter.timestamp(result, DateTimeUtils.convertHHMMSSToTod(r.time));
    ResultFormatter.position(result, {
      latitude: r.latitude,
      longitude: r.longitude,
    });
    if (!isNaN(r.flight_level))
      ResultFormatter.altitude(result, r.flight_level * 100);
    if (!isNaN(r.total_air_temperature)) {
      ResultFormatter.totalAirTemp(result, String(r.total_air_temperature));
    }
    if (!isNaN(r.static_air_temperature)) {
      ResultFormatter.temperature(result, String(r.static_air_temperature));
    }
    // A direction outside 000-360 is not published; it and the speed are
    // kept unread.
    let wind = `${isNaN(r.wind_direction) ? '' : r.wind_direction},${isNaN(r.wind_speed) ? '' : r.wind_speed}`;
    if (
      /^([0-2]\d\d|3[0-5]\d|360)$/.test(
        String(r.wind_direction).padStart(3, '0'),
      )
    ) {
      ResultFormatter.wind(result, r.wind_direction, r.wind_speed);
      wind = '';
    }
    if (r.departure) ResultFormatter.departureAirport(result, r.departure);
    if (r.arrival) ResultFormatter.arrivalAirport(result, r.arrival);
    reportItems(result, {
      family: 'delta_239',
      report: '239',
      name: 'Delta 239 Report',
    });
    // The date's day/month order differs by fleet, so it is kept unread.
    ResultFormatter.unknown(result, r.date.trim(), ',');
    if (wind) ResultFormatter.unknown(result, wind, ',');
    ResultFormatter.unknown(result, d.rest.trim(), ',');
    return true;
  }
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/[\s_]+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.substring(1) : w))
    .join(' ');
}

/** Stores the report in raw.maintenance and lists its faults and parameters. */
const SWA_PHASES: Record<string, string> = {
  TO: 'Takeoff',
  CR: 'Cruise',
};

/**
 * Day, month and time of day (seconds since midnight) for reports whose
 * header has no year.
 */
function dayAndTime(
  result: DecodeResult,
  r: { day?: number; month?: number; time?: string },
) {
  if (r.day !== undefined) ResultFormatter.day(result, r.day);
  if (r.month !== undefined) ResultFormatter.month(result, r.month);
  if (r.time) {
    ResultFormatter.timestamp(result, DateTimeUtils.convertHHMMSSToTod(r.time));
  }
}

const FAULT_ITEMS: Record<string, [string, string]> = {
  fde: ['FDE', 'Flight Deck Effect'],
  message: ['MSG', 'Maintenance Message'],
  warning: ['WRN', 'Warning'],
  failure: ['FLR', 'Failure'],
};

export function reportItems(result: DecodeResult, report: MaintenanceReport) {
  ResultFormatter.raw(
    result,
    'maintenance',
    'MAINT',
    'Maintenance Report',
    report.name ?? report.report ?? '',
    report,
  );
  for (const fault of report.faults ?? []) {
    result.formatted.items.push({
      type: 'fault',
      code: FAULT_ITEMS[fault.kind]?.[0] ?? 'FAULT',
      label: FAULT_ITEMS[fault.kind]?.[1] ?? 'Fault',
      value: faultSummary(fault),
    });
  }
  for (const p of report.parameters ?? []) {
    result.formatted.items.push({
      type: 'maintenance_parameter',
      code: 'PARAM',
      label: p.line
        ? `${p.name} (${p.line} ${p.code}${p.tentative ? ', tentative' : ''})`
        : p.name,
      value: p.unit ? `${p.value} ${p.unit}` : String(p.value),
    });
  }
  const apu = report.apu;
  if (apu) {
    const clock = (v: string) =>
      `${v.substring(0, 2)}:${v.substring(2, 4)}:${v.substring(4, 6)}`;
    const items: [string, string | undefined][] = [
      ['APU Serial', apu.serial],
      ['APU Hours', apu.hours?.toString()],
      ['APU Cycles', apu.cycles?.toString()],
      ['APU Start', apu.start && clock(apu.start)],
      ['APU Stop', apu.stop && clock(apu.stop)],
      ['APU Phase', apu.phase],
      [
        'APU Run Time',
        apu.run_minutes !== undefined ? `${apu.run_minutes} min` : undefined,
      ],
      [
        'APU Fuel Burn',
        apu.fuel_burn_kg !== undefined ? `${apu.fuel_burn_kg} kg` : undefined,
      ],
    ];
    for (const [label, value] of items) {
      if (value === undefined) continue;
      result.formatted.items.push({ type: 'apu', code: 'APU', label, value });
    }
  }
  const lru = report.lru;
  if (lru) {
    const items: [string, string | undefined][] = [
      ['LRU', lru.ata ? `${lru.name} (${lru.ata})` : lru.name],
      ['Hardware Part Number', lru.hardware_part_number],
      ['Hardware Mod Level', lru.hardware_mod_level],
      ['Hardware Serial Number', lru.hardware_serial_number],
    ];
    for (const [label, value] of items) {
      if (value === undefined) continue;
      result.formatted.items.push({ type: 'lru', code: 'LRU', label, value });
    }
  }
  for (const run of report.engine_runs ?? []) {
    const start = run.start
      ? `${run.start.substring(0, 2)}:${run.start.substring(2, 4)}:${run.start.substring(4, 6)}`
      : 'Not run';
    result.formatted.items.push({
      type: 'engine_run',
      code: 'ENGRUN',
      label: `Engine ${run.engine} Start`,
      value: start,
    });
  }
}

function remaining(result: DecodeResult, lines: string[]) {
  if (lines.length > 0) ResultFormatter.unknown(result, lines.join('\n'), '\n');
}
