# Changelog

All notable changes to this project will be documented in this file.

## 1.22.0

### Added

- `Label_41_42_Bizjet` (`label-41-42-bizjet`): uplinks on labels 41 (`MSG01`-`MSG09`) and 42
  (`TWX`, `WTA`, `SIG` and `MWX` replies). Business-aviation datalink services send them keyed
  with a two-digit table key; the body is read with a new `BIZJET` set in
  `lib/utils/aoc_cipher_tables.ts`. Key `00`, and a type sent with no key (usual for `MSG01`,
  which airlines also use), are plain. The decoded header gives the day and time the message
  was written and its kind; a header whose day or time is impossible is not decoded, and a
  message that ends inside the kind gives no kind and decodes as partial. A message cut off
  by a second header keeps both parts (`raw.parts`) and decodes as partial, as does any
  character no table position covers yet (`AOC_CIPHER_UNREAD`). `raw` gets `message_type`, `table_key`,
  `message_timestamp`, `message_kind`, `part_cut` and `text`. `message_timestamp` is day of
  month x 86400 + seconds since midnight (`MSG01,200008` is day 20 00:08, 1728480), not Unix
  time.
- Shared parity fixtures for xng and microservice-event-digger: `scripts/gen_parity_fixtures.ts`
  writes `lib/utils/testdata/aoc-cipher-tables.json` and the expected raw fields of the cases in
  `aoc-cipher-fixtures.json`, `bizjet-fixtures.json`, `miam-round2-fixtures.json` and
  `position-round5-fixtures.json`; `parity_fixtures.test.ts` checks they match the decoder.

- `Label_44_Bizjet` (new): label 44 reports from business aircraft written with the `BIZJET`
  table set. The first two characters are the key (`01`-`09`); the rest is decoded with that
  table and read again by the `Label_44_*` plugins (`08,suL}...` → `POS03,N28348W081258,...`,
  read by `Label_44_POS`). Events with no plugin yet (`TOC`, `OUT`, `SUM`) are shown as text.
  The key is in `raw.table_key`.

- `Label_H1_MIAM` (new): MIAM single transfers sent on H1 in base 41 instead of ascii85
  (`TBB0...`, `TAB0...`, `T-B0...`, `T.B0...`), alone or behind a `#T1B` or `#T2B` sublabel.
  `MIAMCoreUtils` reads base 41 next to ascii85: every three characters are one 16-bit word
  (`lib/utils/base41.ts`), a trailing `#` stands for zero words, and a body that stops inside a
  word is incomplete. A whole frame whose CRC fails, or whose application id is not printable,
  is left to other plugins.
- `MIAMCoreUtils` unpacks v2 compression 2 (LZMA, "alone" format) with a small decoder of its own
  (`lib/utils/lzma.ts`, no dependency); a stream that ends early is read as far as it goes and
  the message is incomplete.
- `Label_MA` reads MIAM messages for applications that are not an ACARS label (`0TU`, `2AC`):
  the application id (`raw.miam_application`), then the body as its application reads it
  (`lib/utils/miam_apps.ts`). An encrypted body is shown by its size, `[Encrypted: 64 bytes,
  128-bit block cipher]`, and stays in `remaining` as received. Weather observations (`0TU`)
  give the day, origin, destination and one `weather_observations` entry per line (position,
  time, altitude, temperature, wind). FMS wind uplinks (`0PW`) give `wind_data` per level and
  waypoint and `descent_winds`, through the PWI wind fields of `Arinc702Helper` (new
  `Arinc702Helper.processWinds`). Weather requests (`0AT` ATIS, `0AW` METAR, `0TF` TAF, `0SM`
  SIGMET) give `weather_request` with the stations asked for. Out/off/on/in reports (`2OO`) give
  the flight number, departure day and airport, scheduled departure, the four times and the fuel
  at out and in. Other EFB data sent as JSON (`2AC`, `2FI`, `2FR`, `2NM`, ...) is listed key by key
  and kept in `raw.miam_data`. Other bodies are passed on as text, which stays in
  `remaining`; a cut body that is not text stays as received.
- `Label_H1_Airbus_ACMS`: the bodies of the standard A318-A321 reports are read with their
  layouts (`lib/utils/airbus_dmu_layouts.ts`): engine cruise, cruise performance, take-off,
  report on request, gas path, mechanical, divergence, start and run-up reports from CFM56 and
  IAE V2500 aircraft, APU start and shutdown reports from the same aircraft, and load and ECS
  reports from every engine type. Each value goes into `maintenance.parameters` with its name,
  field code, line and unit. A line is read only when it has as many values as its layout, and
  the last line of a cut report is not read. Engine reports lay out their engine lines by engine
  type, picked from the DMU software id; engine and APU reports from A320neo engines are left
  in `remaining`. Fuel, pack and bleed flow follow the unit's kilogram or pound setting (the
  gross weight, else the REP block's unit code). Status words and values that do not read stay
  in `remaining` (`V1 ECW1 03D04`). Values named from the matching field of the other engine
  type, or on a line laid out like an earlier one, are marked `tentative`. Standard reports are
  named by title (`Engine Take-Off Report`).
- Shared files for the standard A318-A321 reports, so xng and microservice-event-digger read
  them the same way: `lib/utils/testdata/airbus-dmu-layouts.json` (field table, report layouts,
  phases, engines and trigger codes, as in `airbus_dmu_layouts.ts`, `airbus_dmu.ts` and
  `airbus_dmu_triggers.ts`) and `airbus-dmu-fixtures.json` (19 received reports <01>, <02>,
  <04>, <07>, <09>, <10>, <13>, <15> and <19>, tails and flight numbers replaced, with what
  this decoder reads in them). `scripts/gen_airbus_dmu_shared.ts` writes both; a test checks
  they match.
- `Label_Bizjet_Downlink` (`label-bizjet-downlink`, new): downlink reports from business aircraft
  on labels 17, 41, 42, 43, 48, 49, 4A, 4E, 88 and 8X, plain or keyed with the `BIZJET` tables
  (`lib/utils/bizjet_report.ts`). A report is `TYPEnn`, then position, altitude, departure and
  destination: free text (`MSG`, with its time), weather requests (`TWX`, `WTA`, `SIG`, `MWX`,
  `ATI`, as `weather_request`), track requests (`OTS`, `NAT`), software part numbers (`SPN`) and
  reject notices (`REJ`); fields of other types stay in `remaining`. Label 17 carries automatic
  position reports (`POA01`: flight id, day, time, airports, position, wind, altitude and
  temperature) and label 8X reject notices with the same flight id / day / time header (`REJ01`).
  A rejected uplink that was sent keyed comes back still encoded and is decoded with its own key.
  Label 44 is not included.
- `Label_41_42_Bizjet`: version 01 terminal weather replies on label 42, whose header carries the
  date (`,MMDDYYDDHHMM,TERM WX,`), now decode; the date is `raw.message_date`.

### Changed

- `GAF_350` tables: the uplink `_` (one position per table) is now read, so GAF A350
  uplinks that use it (such as `ISSUED AT DATE_TIME: 29-07-26_19:56 UTC`) decode in full
  instead of not at all. No other position changes.
- `Label_44_POS` trims space-padded fields and leaves out any departure, arrival or fuel sent as
  asterisks (`*`, `*****`), instead of only fuel sent as `***` or `****`.

### Fixed

- `Label_10_Slash`: a waypoint time of dashes (`----`) is no time: the waypoint has no `time`
  (it was `NaN`). An ETA of dashes is not stored and stays in `remaining`. A coordinate with 60
  or more minutes (`N44.617`) gives no position and both coordinates stay in `remaining`.
- `Label_44_Slash`: an ETA field that is not `HHMM`/`HHMMSS` (`53988`) is left unread instead of
  becoming 53 h 98 min.
- `Label_44_ON`, `Label_44_OFF`, `Label_44_IN`: an empty fuel field is no value (it was 0), and
  a trailing comma no longer leaves `remaining` as an empty string.
- `Label_44_POS`: fuel that is not a number (`---.-`) is left out instead of `NaN`.
- `Label_8E`: a body the layout does not match is not decoded (it was a full decode with no
  fields).
- Label `:;` (`Label_ColonComma`): a non-numeric or empty payload is not decoded (it was a
  frequency of `NaN` or 0).
- `Label_4T_ETA` and `Label_HX` no longer throw on a short body; `Label_H2_02E` is not decoded
  when nothing was read.
- `Label_H1_Paren` (KLM `(POS-`) reads a latitude with tenths of a minute (`39117N` is about
  39.195); `Label_3L_POS` allows spaces around `/` and `UTC`.
- `IcaoDecoder.isMilitary()` is false unless the address is exactly six hex digits.
- `inflateData` drops the output when pako reports an error.
- An ICAO FPL departure or destination without its four-digit time gives null; a one-token `/TS`
  or `/WD` stays unread instead of throwing.
- `Label_44_POS` takes only reports of nine fields: with a tenth, the fields were read one place
  off.
- `Label_44_ETA` reads reports with no comma before the position (`ETA01N39100W076463,...`).
- `BIZJET` tables: the characters read as `=` and `*` were `*` and `#` in all nine tables. Empty
  fields now read `*` as in plain copies (`ARINCDIRECT,*,*,`, fuel `*****`), and `#` as sent (`FPL#`,
  `PB#502`). `=` has no table position until traffic shows one.
- `BIZJET` tables: what read `|` is `$`, in every table (the mark at the end of a METAR before
  the TAF, as plain copies show). Thirty-five more positions are placed: `=` in all nine tables,
  and `~` and rarer characters (`` { } ^ ` % & ' < > " | ``), from plain copies of the same text
  and from rejected uplinks sent back whose original was also received.
- Airbus DMU values sent as `N000` or `-000` read as 0, not -0.

### Fixed (output values change)

- `Label_83` (variant 1, `RJAA,KORD,011913, 44.29,- 93.75,38999,261, 127.3, 25200`): the
  seventh field is airspeed, not ground speed (261 kt at FL390, where the ground speed was
  524 kt), and is now published as `indicated_airspeed` instead of `groundspeed`. The
  eighth field is signed -180..180 and is now published as a 0..360 heading (`-151.2` is
  208.8). `CBand` label 83 reports, which use this plugin, change the same way.

Stored ground speeds from earlier versions for these reports are airspeeds; the heading of
reports with a negative eighth field changes.

### Fixed (output values change)

- `Label_32_APR`: the V04 altitude is the three-digit flight level field (`…,369,022600` is
  36,900 ft). It was taken from the six-digit last field (22,600 ft), about 14,000 ft below the
  aircraft; that field is now left in `remaining`.

Stored altitudes from earlier versions for label 32 APR V04 reports will change even though the
message text is the same.

## 1.21.0

### Added

- `Label_H1_Maintenance` decodes the Airbus post-flight report (`MPF/ /AN.<tail>/FI<flight>
  /DM.../DA../DS../WN.../FR...`, sent after landing): every warning and failure of the
  flight, including those that happened out of radio range, as `raw.maintenance` family
  `airbus_pfr` with one `warning`/`failure` fault each (ATA, text, `reported_by`,
  `flight_phase` as the number 1-10, `timestamp` in Unix seconds), plus tail, flight and
  route; `message_timestamp` is Unix seconds too. A record cut at the end of a
  block, an impossible `/DM`, digits after an ATA reference that are not a phase and
  airports that are neither 4-letter ICAO nor 3-letter IATA stay in `remaining`. Records
  may end with CR, LF, CRLF or LFCR. A report whose only record was cut still decodes
  its header (partial). Same rules as microservice-event-digger and xng.
- `MaintenanceFault.flight_phase` (Airbus FWC phase 1-10) and `timestamp` (Unix seconds). The
  fault line shows the phase name and the full UTC time (`ATA 27-00-00 Flight Controls F/CTL in
  phase 6 (In Flight) at 2026-12-07 22:20:00`); the names come from `AIRBUS_FLIGHT_PHASES` in
  `utils/maintenance.ts`, which is not exported from the package index.
- Live Airbus WRN/FLR messages give `raw.flight_phase` (the two characters after the ATA
  reference as sent, `06`; a string, unlike the fault's number) and a Flight Phase item instead of leaving them in `remaining`. Phase
  names follow the FWC boundaries: 1 Power On, 2 Engine Start / Taxi, 3 Takeoff to 80 kt,
  4 80 kt to Liftoff, 5 Initial Climb (to 1500 ft), 6 In Flight, 7 Below 800 ft,
  8 Landing Roll, 9 Taxi In, 10 Engine Shutdown.
- D-ATIS and pre-departure clearances sent as free text (shared fixtures with xng and event-digger:
  `lib/utils/testdata/agm-uplink-fixtures.json`, `utils/agm_uplink.ts`):
  - `Label_C1_ATIS_PDC`: label C1 uplinks behind a Type B `AGM` header (`.SYDAXQF 080557` /
    `AGM` / `AN VH-ABC/FI QF1234/MA 018I`; ground address, `day`, `message_timestamp` as seconds
    since midnight (the day is separate), tail, flight and `message_sequence_number`). Jetstar `.ATISAXS` and Qantas `-  ATIS` bodies decode as D-ATIS
    with the TI2 keys (`atis_airport`, `atis_type`, `atis_letter`, `atis_time`, `text`).
    Airservices Australia PDCs (`PDC 080515` / `QF1234 A320 YPPH 0600` / `CLEARED TO YANG VIA` /
    `AVNEX FIVE DEP: AVNEX5` / `ROUTE:...`) and FAA / NAV CANADA layout PDCs (Jazz: callsign,
    squawk and airport on one line, `USE SID`, `DEPARTURE RUNWAY`, `DESTINATION`, read-back
    identifier) give `callsign`, airports, runway, `clearance_via` (SID), `sid_name`,
    `clearance_route`, `clearance_altitude`/`filed_altitude`, `squawk`, `next_frequency`,
    `departure_time` (the digits as sent, `0600`, not seconds), `clearance_frequency`,
    `pdc_identifier`, `pdc_issued` (the PDC line's ddhhmm digits as sent, `080515`),
    `filed_altitude` (three digits as sent, `370`; formatted `FL370`), `pdc_format` (`australia`
    or `faa`) and `clearance_end_of_message` (plain or dashed trailer; the dashed one is removed
    from `text`). A PDC is `full` only when the header ddhhmm is a real day and clock, the PDC
    line's ddhhmm (if sent) is too, and it has its destination and route plus, in the Australian
    layout, its squawk, or, in the FAA layout, the read-back identifier or END OF MESSAGE (a copy
    with neither was cut). An impossible ddhhmm stays in `remaining` (the header one gives no day
    or time then). A D-ATIS without its END OF ATIS / END OF MESSAGE trailer (cut copy) is
    partial. Other AGM uplinks are left to
    the plugins after it.
  - `Label_HX_Undelivered`: `/BJSATYA.A9 IV2 /BJSATYA.TI2/...` undelivered uplinks decode the
    original ARINC 622 text application with its own decode level (`undelivered_label`,
    `undelivered_code`, `undelivered_ground_address` = the station on the wrapper, `/BJSATYA.A9`;
    `ground_address` is the one inside the original uplink, `/BJSATYA.TI2`).
  - `parseAgmEnvelope` accepts blank lines between the header lines and a space after the time
    (Jetstar sends both).
- OOOI, door and ops reports on short labels (shared fixtures with xng and event-digger:
  `lib/utils/testdata/short-label-ops-fixtures.json`):
  - `Label_Delta_Header`: the Delta/Endeavor/Republic `<DD><HH><label> <origin> <destination><n>
    /FN <flight>` header on labels 24, 30, 32, 39, 44, 4J and 4T (day, route, flight). Label 4J
    door reports (`/L1 DOOR OPEN 055912`, coded `0412PO055611 PAX LEFT`) give `door_event`, label
    4T gives the `IN TIME`, label 30 is free text. Label 24/32/39/44 bodies stay in remaining.
    Door and `IN TIME` clocks are seconds since midnight. The hour and the digit after the
    airports are never read (`070524 KSEA KLAX7 /FN 1123` leaves `05,7`; a coded door also
    leaves its P/C/G kind), so these decode `partial`.
  - `Label_11Through14_OOOI`: one-line reports with seconds on labels 23 and 24
    (`INN01YX4410/08080559KLGAKDSM055912 61`), version 02 (`ONN020245/...`) and ANA's station form
    (`INN01A080557120561RJCC0554...`). The event clock is seconds since midnight (with seconds
    when six digits are sent). Trailing fields stay unread (`61`, ANA `008208A32N`), so these
    decode `partial`.
  - `Label_10_ETA` accepts flights ending in letters (`KLM82C`); new `Label_20_RST` (KLM RST;
    always `partial`, the two digits before `A` are unread).
  - `Label_Finnair_Slash`: Finnair `/AY1173/OFF01/...` and `/FIN7K/ETA01/...` (labels 11-14, 2D).
    `out_time`/`off_time`/`on_time`/`in_time`/`eta_time` are seconds since midnight, the report
    date is in `year`/`month`/`day` (checked against the calendar). The `2JK0` code and a station
    other than the arrival stay unread, so these decode `partial`.
  - `Label_52` ground UTC clock (`2612082055931`: `year` 2026, `month` 12, `day` 8 and
    `message_timestamp` 21571, seconds since midnight, not Unix time). The weekday digit and the
    calendar are checked: 31 April or 29 February 2026 leave the message undecoded.
    `Label_2F_PACE` (Finnair position request; `full` only for exactly `PACEPOSREQ`),
    `Label_44_PSO` (JetBlue ground message; `080553` is day 8 and 05:53:00 as seconds since
    midnight), `Label_4R_AC` (Air Canada `OSAFL`/`OSVFL` status with flight, route and time;
    `0556Z` is 21360 seconds since midnight; `APUOF` gives `apu_stop_time` in the same unit; the
    `C3` header, fleet number and tail fields stay unread, so `partial`).

### Changed

- A live Airbus WRN/FLR whose only unread text was the phase is now decoded `full`
  instead of `partial` (the level follows `remaining`). Phase `99` and the `.1` form's three
  digits after the ATA reference stay in `remaining`, so those stay `partial`.
- Post-flight report faults leave `MaintenanceFault.code` unset (`ata` is `27-00-00`), so the
  fault line does not repeat the ATA reference.
- Label MA (MIAM): a frame received cut short (the header announces more bytes than arrived) is
  decoded up to its last `/`, with the cut field and `incomplete` in remaining and the level kept
  partial; when the message inside does not decode, remaining holds the text as received
  followed by `/incomplete`. A complete frame whose CRC fails keeps its text in remaining with
  `/crc failed` and the body is not decoded. The result takes the inner message's description;
  padding dots are removed from the tail (`..B-LZZ` is `B-LZZ`), and when the envelope and the
  inner message name the same tail it is shown once (two different tails both stay, `raw.tail`
  is the inner one). Airbus ACMS A350 reports read the H01 (tail, date and time as Unix seconds,
  a two-digit year being 20YY), H02 (route, flight, ACMS software) and H03 (report name)
  blocks, and report 081 gives its route from the `NX,DEPT ARRV` block. A350 reports stay
  `partial` because the `TB` counters are unread. A tail of dashes is never stored. Shared
  fixtures with xng and event-digger: `lib/utils/testdata/miam-fixtures.json`.

## 1.20.0

### Added

- QP/QQ/QR/QS OUT/OFF/ON/IN reports decode what follows the time (`utils/q_series.ts`): the fuel
  field (`fuel_on_board`, the four characters multiplied by 100: `0186` is 18600; pounds on
  American), and American's operations station (`ops_station`) and slash
  fields: door closed/opened (`door_closed_time`, `door_open_time`), parking brake
  (`parking_brake_time`), cargo door closed/opened (`cargo_door_closed_time`,
  `cargo_door_open_time`), engine start/shutdown (`engine_start_time`, `engine_stop_time`), fuel
  (`/FUL`) and APU time (`apu_minutes`, a count of minutes: seven digits are `HHHHHMM`, so
  `0170558` is 102358; six digits are tenths of an hour, so `047080` is 282480), plus `/FN` flight numbers. `/OPN`, `/PC` and `/PO` stay in
  remaining. Shared fixtures with xng and event-digger: `lib/utils/testdata/qseries-fixtures.json`.
- Position reports, round 4 (shared fixtures with xng and event-digger:
  `lib/utils/testdata/position-round4-fixtures.json`):
  - `Label_17_POS` (`label-17-pos`): the comma report Wizz Air, Delta, Wamos and others send on 17
    (time, altitude, ETA, position, date, wind, temperature).
  - `Label_18_POX` (`label-18-pox`): China Southern `POX,` reports (flight, route, position, flight
    level, Mach, temperature, ETA).
  - `Label_38_POS` (`label-38-pos`): Finnair `/AY1234/DDMMYY/E lon/N lat/...` reports.
  - `Label_27_POS01` (`label-27-pos01`): Aeroflot `POS01` reports over HFDL.
  - `Label_41_POS` (`label-41-pos`): Korean Air `RKSI/VVDN/08DEC26/----/...` reports.
  - `Label_11_POS` (`label-11-pos`): China Eastern `POS CAS ...,LAT ...,LON ...` reports. `CAS` is
    stored as `calibrated_airspeed`; `WD` is a signed direction (`-105` is 255 degrees).
  - `Label_2F_POS` (`label-2f-pos`): Air France `0557+3976-7211/41348`, with the route, Mach,
    temperature and waypoints when sent.
  - `Label_32_CSV_POS` also reads SkyWest's short label 12 form (`P,E,<time>,<fuel>,R,<position>,`).
  - Label 16 TOD gives the fourth field as `fuel_on_board` on the decimal-degree form (hundreds of
    the airline's mass unit, kg on Ryanair; it falls steadily toward the ETA) and reads Volotea's
    form with a value after the position. The degrees-and-minutes form's field (3740) stays in
    remaining until its unit is known; so does a redacted position (`N . MMMM.MMM`).
  - Frontier labels 21 and 22 give the heading, the wind (direction sent in hundredths of a degree)
    and, on 22, the temperature. Label 21 latitudes and longitudes keep their last decimal.
  - Label 80 reads `/WYP` (`waypoint`), `/SWND` and `/DWND` (wind), four digit Mach (`MCH 0719`),
    the report time after a code (`/01F 05:59`), and no longer marks empty fields or a bare `FOB`
    as undecoded. `ResultFormatter.waypoint` and `nextWaypoint` add formatted items.
  - `Label_H1_Paren` reads KLM `(POS-...)` reports with the remark on the same line and fuel under
    10 tonnes, and no longer leaves `RMK` undecoded.
- Maintenance reports round 6 (`utils/maintenance_reports.ts`): `<202>`/`<301>`/`<310>`/`<340>`/`<370>`
  engine reports (`raw.flight_phase` is the code as sent), Boeing SS0340/AHM321/EB00xx and B07B ACMS
  reports, A220 R001/R715, Embraer `MM`, Air France `OP DATAFUEL`/`FUELPROBES`, the Emirates doors
  page (`raw.year`, `maintenance.doors`), and wrapped A330 reports without the digit line (Qantas R86
  APU usage). New `MaintenanceFamily` values `a220_acms`, `embraer_mm`, `fuel_report` and
  `door_report`; `DoorEvent` is exported. Shared fixtures with xng and event-digger:
  `lib/utils/testdata/maintenance-round6-fixtures.json`.
- Weather observations: Alaska `TRP#` track reports and `A3B` takeoff climb reports,
  `Label_H1_WX02` (`label-h1-wx02`, Airbus ACMS weather reports 281/286, alone as `/WX02` or behind
  the ACMS header), `Label_H1_PO6` (`label-h1-po6`, Qantas `PO6` reports; `raw.day` and `raw.month`) and
  `Label_H1_WxPosReport` (`label-h1-wx-pos-report`, Sun Country `WEATHER/POSITION REPORT`).
  Shared fixtures with xng and event-digger: `lib/plugins/testdata/weather-obs-fixtures.json`.
- ARINC 702 FMS messages (`ARINC_702`, `utils/arinc_702_helper.ts`): RES acknowledgements and acceptances
  (`response_code`, `response_reference`, `response_times`), REQ element lists
  (`requested_elements`), progress `/DT` `report_stimulus` and `destination_distance`, PWI climb and
  descent winds (`climb_winds`, `descent_winds`), and LDI takeoff data (`takeoff_runways` with OAT,
  wind and V1/VR/V2, `qnh`). Shared fixtures with xng and event-digger:
  `lib/utils/testdata/arinc702-fms-fixtures.json`.

### Changed (output a 1.19.0 caller will see)

- `message_timestamp` is Unix seconds where the report sends a date (labels 17, 18 POX, 41) and
  seconds since midnight where it does not (labels 11, 27, 2F, 21, 22 and the label 80 coded time).
  Label 38 sends no time of day; it stores day, month and `year`.
- `fuel_on_board` is the number as sent, and the scale depends on the sender: label 16
  decimal-degree reports are hundreds (kg on Ryanair), label 27 hundreds of kg, KLM H1 tonnes with
  one decimal (`7.2`), China Eastern `FOB 014260` the integer 14260, SkyWest label 12 pounds.
- Decode levels: a label 16 comma report with a numeric fourth field and a readable position moves
  from `partial` to `full`. Labels 21 and 22 move from `partial` to `full` when heading, wind and
  temperature read; a position they cannot read now stays in `remaining` (level `partial`). Label
  21's displayed position gains its last digit (`39.841` was shown as `39.840`). Label 80 drops
  empty slash fields from `remaining` (`3701 INRANG//ERT` becomes `3701 INRANG/ERT`) and can move
  to `full` when a bare `FOB` was the only leftover; a coded time next to `/UTC` stays in
  `remaining`.
- Wind directions in hundredths of a degree must be four or five digits, and speeds of 300 kt or
  more are refused, on labels 17, 21, 22, 27, 38 and 41. Label 80 `/DWND` and label 11 `WD` are
  whole degrees (label 11 is signed: `-105` is 255, `360` is 0). Dates with a year (`29FEB26`) must exist.
- `Label_H1_Paren` leaves a message undecoded when its position does not read (minutes above 59).
- QP/QQ/QR/QS reports that already decoded now read their tail (above), so a fuel field or
  `----` placeholder no longer holds them at `partial`. QP/QQ/QR/QS slash times
  (`engine_start_time` and the rest) are seconds since midnight; the ARINC 702 summary's
  `engine_start_time` is day of month x 86400 plus seconds.
- ARINC 702 PWI `raw.wind_data` keeps every `/WD` level (before, only the last one survived).
  ARINC 702 messages whose leftover fields now read move from `partial` to `full`.
- TRP weather track reports (TRP, TRP# and the widebody layout; not `C1TRP`) give `windSpeed`
  and `windDirection` on each observation whose wind values are plausible: the 8th and 9th values after the time (speed, then a signed direction; both are
  rounded, so `-96.33` is stored as 264, and north is 360).

## 1.19.0

### Added

- `RawFields` declares the keys the AOC (1L/3L/4L) and Airbus DMU decoders write, with their
  stored types (`report_counter`, `trigger_code`, `pack_flow`, `bleed_valves_open`,
  `crossfeed_open`, `apu_bleed_open`, `dmu_software`, `dmu_unit`, `year`, `fuel_flow`,
  `aoc_type`, `aoc_tables`, `aoc_uplink`, `aoc_command`, `aoc_id`, `waypoint`,
  `next_waypoint`, `station`, `event_time`, `airports`).
- Airbus DMU reports (`Label_H1_Airbus_ACMS`, `Label_H1_A02`) give `gross_weight_unit`
  (`kg` or `lb`), and `Label_H1_A02` gives `fuel_flow_unit` (`kg/h` or `lb/h`), when the unit
  is known.

## 1.18.0

### Added

- `Label_H1_MIAM` (new): MIAM single transfers sent on H1 in base 41 instead of ascii85
  (`TBB0...`, `TAB0...`, `T-B0...`, `T.B0...`), alone or behind a `#T1B` or `#T2B` sublabel.
  `MIAMCoreUtils` reads base 41 next to ascii85: every three characters are one 16-bit word
  (`lib/utils/base41.ts`), a trailing `#` stands for zero words, and a body that stops inside a
  word is incomplete. A whole frame whose CRC fails, or whose application id is not printable,
  is left to other plugins.
- `MIAMCoreUtils` unpacks v2 compression 2 (LZMA, "alone" format) with a small decoder of its own
  (`lib/utils/lzma.ts`, no dependency); a stream that ends early is read as far as it goes and
  the message is incomplete.
- `Label_MA` reads MIAM messages for applications that are not an ACARS label (`0TU`, `2AC`):
  the application id (`raw.miam_application`), then the body as its application reads it
  (`lib/utils/miam_apps.ts`). An encrypted body is shown by its size, `[Encrypted: 64 bytes,
  128-bit block cipher]`, and stays in `remaining` as received. Weather observations (`0TU`)
  give the day, origin, destination and one `weather_observations` entry per line (position,
  time, altitude, temperature, wind). FMS wind uplinks (`0PW`) give `wind_data` per level and
  waypoint and `descent_winds`, through the PWI wind fields of `Arinc702Helper` (new
  `Arinc702Helper.processWinds`). Weather requests (`0AT` ATIS, `0AW` METAR, `0TF` TAF, `0SM`
  SIGMET) give `weather_request` with the stations asked for. Out/off/on/in reports (`2OO`) give
  the flight number, departure day and airport, scheduled departure, the four times and the fuel
  at out and in. Other EFB data sent as JSON (`2AC`, `2FI`, `2FR`, `2NM`, ...) is listed key by key
  and kept in `raw.miam_data`. Other bodies are passed on as text, which stays in
  `remaining`; a cut body that is not text stays as received.
- `Label_H1_Airbus_ACMS`: the bodies of the standard A318-A321 reports are read with their
  layouts (`lib/utils/airbus_dmu_layouts.ts`): engine cruise, cruise performance, take-off,
  report on request, gas path, mechanical, divergence, start and run-up reports from CFM56 and
  IAE V2500 aircraft, APU start and shutdown reports from the same aircraft, and load and ECS
  reports from every engine type. Each value goes into `maintenance.parameters` with its name,
  field code, line and unit. A line is read only when it has as many values as its layout, and
  the last line of a cut report is not read. Engine reports lay out their engine lines by engine
  type, picked from the DMU software id; engine and APU reports from A320neo engines are left
  in `remaining`. Fuel, pack and bleed flow follow the unit's kilogram or pound setting (the
  gross weight, else the REP block's unit code). Status words and values that do not read stay
  in `remaining` (`V1 ECW1 03D04`). Values named from the matching field of the other engine
  type, or on a line laid out like an earlier one, are marked `tentative`. Standard reports are
  named by title (`Engine Take-Off Report`).
- Shared files for the standard A318-A321 reports, so xng and microservice-event-digger read
  them the same way: `lib/utils/testdata/airbus-dmu-layouts.json` (field table, report layouts,
  phases, engines and trigger codes, as in `airbus_dmu_layouts.ts`, `airbus_dmu.ts` and
  `airbus_dmu_triggers.ts`) and `airbus-dmu-fixtures.json` (19 received reports <01>, <02>,
  <04>, <07>, <09>, <10>, <13>, <15> and <19>, tails and flight numbers replaced, with what
  this decoder reads in them). `scripts/gen_airbus_dmu_shared.ts` writes both; a test checks
  they match.
- `Label_Bizjet_Downlink` (`label-bizjet-downlink`, new): downlink reports from business aircraft
  on labels 17, 41, 42, 43, 48, 49, 4A, 4E, 88 and 8X, plain or keyed with the `BIZJET` tables
  (`lib/utils/bizjet_report.ts`). A report is `TYPEnn`, then position, altitude, departure and
  destination: free text (`MSG`, with its time), weather requests (`TWX`, `WTA`, `SIG`, `MWX`,
  `ATI`, as `weather_request`), track requests (`OTS`, `NAT`), software part numbers (`SPN`) and
  reject notices (`REJ`); fields of other types stay in `remaining`. Label 17 carries automatic
  position reports (`POA01`: flight id, day, time, airports, position, wind, altitude and
  temperature) and label 8X reject notices with the same flight id / day / time header (`REJ01`).
  A rejected uplink that was sent keyed comes back still encoded and is decoded with its own key.
  Label 44 is not included.
- `Label_41_42_Bizjet`: version 01 terminal weather replies on label 42, whose header carries the
  date (`,MMDDYYDDHHMM,TERM WX,`), now decode; the date is `raw.message_date`.

### Fixed

- `BIZJET` tables: the characters read as `=` and `*` were `*` and `#` in all nine tables. Empty
  fields now read `*` as in plain copies (`ARINCDIRECT,*,*,`, fuel `*****`), and `#` as sent (`FPL#`,
  `PB#502`). `=` has no table position until traffic shows one.
- `BIZJET` tables: what read `|` is `$`, in every table (the mark at the end of a METAR before
  the TAF, as plain copies show). Thirty-five more positions are placed: `=` in all nine tables,
  and `~` and rarer characters (`` { } ^ ` % & ' < > " | ``), from plain copies of the same text
  and from rejected uplinks sent back whose original was also received.
- Airbus DMU values sent as `N000` or `-000` read as 0, not -0.

## 1.21.0

### Added

- `Label_H1_Maintenance` decodes the Airbus post-flight report (`MPF/ /AN.<tail>/FI<flight>
  /DM.../DA../DS../WN.../FR...`, sent after landing): every warning and failure of the
  flight, including those that happened out of radio range, as `raw.maintenance` family
  `airbus_pfr` with one `warning`/`failure` fault each (ATA, text, `reported_by`,
  `flight_phase` as the number 1-10, `timestamp` in Unix seconds), plus tail, flight and
  route; `message_timestamp` is Unix seconds too. A record cut at the end of a
  block, an impossible `/DM`, digits after an ATA reference that are not a phase and
  airports that are neither 4-letter ICAO nor 3-letter IATA stay in `remaining`. Records
  may end with CR, LF, CRLF or LFCR. A report whose only record was cut still decodes
  its header (partial). Same rules as microservice-event-digger and xng.
- `MaintenanceFault.flight_phase` (Airbus FWC phase 1-10) and `timestamp` (Unix seconds). The
  fault line shows the phase name and the full UTC time (`ATA 27-00-00 Flight Controls F/CTL in
  phase 6 (In Flight) at 2026-12-07 22:20:00`); the names come from `AIRBUS_FLIGHT_PHASES` in
  `utils/maintenance.ts`, which is not exported from the package index.
- Live Airbus WRN/FLR messages give `raw.flight_phase` (the two characters after the ATA
  reference as sent, `06`; a string, unlike the fault's number) and a Flight Phase item instead of leaving them in `remaining`. Phase
  names follow the FWC boundaries: 1 Power On, 2 Engine Start / Taxi, 3 Takeoff to 80 kt,
  4 80 kt to Liftoff, 5 Initial Climb (to 1500 ft), 6 In Flight, 7 Below 800 ft,
  8 Landing Roll, 9 Taxi In, 10 Engine Shutdown.
- D-ATIS and pre-departure clearances sent as free text (shared fixtures with xng and event-digger:
  `lib/utils/testdata/agm-uplink-fixtures.json`, `utils/agm_uplink.ts`):
  - `Label_C1_ATIS_PDC`: label C1 uplinks behind a Type B `AGM` header (`.SYDAXQF 080557` /
    `AGM` / `AN VH-ABC/FI QF1234/MA 018I`; ground address, `day`, `message_timestamp` as seconds
    since midnight (the day is separate), tail, flight and `message_sequence_number`). Jetstar `.ATISAXS` and Qantas `-  ATIS` bodies decode as D-ATIS
    with the TI2 keys (`atis_airport`, `atis_type`, `atis_letter`, `atis_time`, `text`).
    Airservices Australia PDCs (`PDC 080515` / `QF1234 A320 YPPH 0600` / `CLEARED TO YANG VIA` /
    `AVNEX FIVE DEP: AVNEX5` / `ROUTE:...`) and FAA / NAV CANADA layout PDCs (Jazz: callsign,
    squawk and airport on one line, `USE SID`, `DEPARTURE RUNWAY`, `DESTINATION`, read-back
    identifier) give `callsign`, airports, runway, `clearance_via` (SID), `sid_name`,
    `clearance_route`, `clearance_altitude`/`filed_altitude`, `squawk`, `next_frequency`,
    `departure_time` (the digits as sent, `0600`, not seconds), `clearance_frequency`,
    `pdc_identifier`, `pdc_issued` (the PDC line's ddhhmm digits as sent, `080515`),
    `filed_altitude` (three digits as sent, `370`; formatted `FL370`), `pdc_format` (`australia`
    or `faa`) and `clearance_end_of_message` (plain or dashed trailer; the dashed one is removed
    from `text`). A PDC is `full` only when the header ddhhmm is a real day and clock, the PDC
    line's ddhhmm (if sent) is too, and it has its destination and route plus, in the Australian
    layout, its squawk, or, in the FAA layout, the read-back identifier or END OF MESSAGE (a copy
    with neither was cut). An impossible ddhhmm stays in `remaining` (the header one gives no day
    or time then). A D-ATIS without its END OF ATIS / END OF MESSAGE trailer (cut copy) is
    partial. Other AGM uplinks are left to
    the plugins after it.
  - `Label_HX_Undelivered`: `/BJSATYA.A9 IV2 /BJSATYA.TI2/...` undelivered uplinks decode the
    original ARINC 622 text application with its own decode level (`undelivered_label`,
    `undelivered_code`, `undelivered_ground_address` = the station on the wrapper, `/BJSATYA.A9`;
    `ground_address` is the one inside the original uplink, `/BJSATYA.TI2`).
  - `parseAgmEnvelope` accepts blank lines between the header lines and a space after the time
    (Jetstar sends both).
- OOOI, door and ops reports on short labels (shared fixtures with xng and event-digger:
  `lib/utils/testdata/short-label-ops-fixtures.json`):
  - `Label_Delta_Header`: the Delta/Endeavor/Republic `<DD><HH><label> <origin> <destination><n>
    /FN <flight>` header on labels 24, 30, 32, 39, 44, 4J and 4T (day, route, flight). Label 4J
    door reports (`/L1 DOOR OPEN 055912`, coded `0412PO055611 PAX LEFT`) give `door_event`, label
    4T gives the `IN TIME`, label 30 is free text. Label 24/32/39/44 bodies stay in remaining.
    Door and `IN TIME` clocks are seconds since midnight. The hour and the digit after the
    airports are never read (`070524 KSEA KLAX7 /FN 1123` leaves `05,7`; a coded door also
    leaves its P/C/G kind), so these decode `partial`.
  - `Label_11Through14_OOOI`: one-line reports with seconds on labels 23 and 24
    (`INN01YX4410/08080559KLGAKDSM055912 61`), version 02 (`ONN020245/...`) and ANA's station form
    (`INN01A080557120561RJCC0554...`). The event clock is seconds since midnight (with seconds
    when six digits are sent). Trailing fields stay unread (`61`, ANA `008208A32N`), so these
    decode `partial`.
  - `Label_10_ETA` accepts flights ending in letters (`KLM82C`); new `Label_20_RST` (KLM RST;
    always `partial`, the two digits before `A` are unread).
  - `Label_Finnair_Slash`: Finnair `/AY1173/OFF01/...` and `/FIN7K/ETA01/...` (labels 11-14, 2D).
    `out_time`/`off_time`/`on_time`/`in_time`/`eta_time` are seconds since midnight, the report
    date is in `year`/`month`/`day` (checked against the calendar). The `2JK0` code and a station
    other than the arrival stay unread, so these decode `partial`.
  - `Label_52` ground UTC clock (`2612082055931`: `year` 2026, `month` 12, `day` 8 and
    `message_timestamp` 21571, seconds since midnight, not Unix time). The weekday digit and the
    calendar are checked: 31 April or 29 February 2026 leave the message undecoded.
    `Label_2F_PACE` (Finnair position request; `full` only for exactly `PACEPOSREQ`),
    `Label_44_PSO` (JetBlue ground message; `080553` is day 8 and 05:53:00 as seconds since
    midnight), `Label_4R_AC` (Air Canada `OSAFL`/`OSVFL` status with flight, route and time;
    `0556Z` is 21360 seconds since midnight; `APUOF` gives `apu_stop_time` in the same unit; the
    `C3` header, fleet number and tail fields stay unread, so `partial`).

### Changed

- A live Airbus WRN/FLR whose only unread text was the phase is now decoded `full`
  instead of `partial` (the level follows `remaining`). Phase `99` and the `.1` form's three
  digits after the ATA reference stay in `remaining`, so those stay `partial`.
- Post-flight report faults leave `MaintenanceFault.code` unset (`ata` is `27-00-00`), so the
  fault line does not repeat the ATA reference.
- Label MA (MIAM): a frame received cut short (the header announces more bytes than arrived) is
  decoded up to its last `/`, with the cut field and `incomplete` in remaining and the level kept
  partial; when the message inside does not decode, remaining holds the text as received
  followed by `/incomplete`. A complete frame whose CRC fails keeps its text in remaining with
  `/crc failed` and the body is not decoded. The result takes the inner message's description;
  padding dots are removed from the tail (`..B-LZZ` is `B-LZZ`), and when the envelope and the
  inner message name the same tail it is shown once (two different tails both stay, `raw.tail`
  is the inner one). Airbus ACMS A350 reports read the H01 (tail, date and time as Unix seconds,
  a two-digit year being 20YY), H02 (route, flight, ACMS software) and H03 (report name)
  blocks, and report 081 gives its route from the `NX,DEPT ARRV` block. A350 reports stay
  `partial` because the `TB` counters are unread. A tail of dashes is never stored. Shared
  fixtures with xng and event-digger: `lib/utils/testdata/miam-fixtures.json`.

## 1.20.0

### Added

- QP/QQ/QR/QS OUT/OFF/ON/IN reports decode what follows the time (`utils/q_series.ts`): the fuel
  field (`fuel_on_board`, the four characters multiplied by 100: `0186` is 18600; pounds on
  American), and American's operations station (`ops_station`) and slash
  fields: door closed/opened (`door_closed_time`, `door_open_time`), parking brake
  (`parking_brake_time`), cargo door closed/opened (`cargo_door_closed_time`,
  `cargo_door_open_time`), engine start/shutdown (`engine_start_time`, `engine_stop_time`), fuel
  (`/FUL`) and APU time (`apu_minutes`, a count of minutes: seven digits are `HHHHHMM`, so
  `0170558` is 102358; six digits are tenths of an hour, so `047080` is 282480), plus `/FN` flight numbers. `/OPN`, `/PC` and `/PO` stay in
  remaining. Shared fixtures with xng and event-digger: `lib/utils/testdata/qseries-fixtures.json`.
- Position reports, round 4 (shared fixtures with xng and event-digger:
  `lib/utils/testdata/position-round4-fixtures.json`):
  - `Label_17_POS` (`label-17-pos`): the comma report Wizz Air, Delta, Wamos and others send on 17
    (time, altitude, ETA, position, date, wind, temperature).
  - `Label_18_POX` (`label-18-pox`): China Southern `POX,` reports (flight, route, position, flight
    level, Mach, temperature, ETA).
  - `Label_38_POS` (`label-38-pos`): Finnair `/AY1234/DDMMYY/E lon/N lat/...` reports.
  - `Label_27_POS01` (`label-27-pos01`): Aeroflot `POS01` reports over HFDL.
  - `Label_41_POS` (`label-41-pos`): Korean Air `RKSI/VVDN/08DEC26/----/...` reports.
  - `Label_11_POS` (`label-11-pos`): China Eastern `POS CAS ...,LAT ...,LON ...` reports. `CAS` is
    stored as `calibrated_airspeed`; `WD` is a signed direction (`-105` is 255 degrees).
  - `Label_2F_POS` (`label-2f-pos`): Air France `0557+3976-7211/41348`, with the route, Mach,
    temperature and waypoints when sent.
  - `Label_32_CSV_POS` also reads SkyWest's short label 12 form (`P,E,<time>,<fuel>,R,<position>,`).
  - Label 16 TOD gives the fourth field as `fuel_on_board` on the decimal-degree form (hundreds of
    the airline's mass unit, kg on Ryanair; it falls steadily toward the ETA) and reads Volotea's
    form with a value after the position. The degrees-and-minutes form's field (3740) stays in
    remaining until its unit is known; so does a redacted position (`N . MMMM.MMM`).
  - Frontier labels 21 and 22 give the heading, the wind (direction sent in hundredths of a degree)
    and, on 22, the temperature. Label 21 latitudes and longitudes keep their last decimal.
  - Label 80 reads `/WYP` (`waypoint`), `/SWND` and `/DWND` (wind), four digit Mach (`MCH 0719`),
    the report time after a code (`/01F 05:59`), and no longer marks empty fields or a bare `FOB`
    as undecoded. `ResultFormatter.waypoint` and `nextWaypoint` add formatted items.
  - `Label_H1_Paren` reads KLM `(POS-...)` reports with the remark on the same line and fuel under
    10 tonnes, and no longer leaves `RMK` undecoded.
- Maintenance reports round 6 (`utils/maintenance_reports.ts`): `<202>`/`<301>`/`<310>`/`<340>`/`<370>`
  engine reports (`raw.flight_phase` is the code as sent), Boeing SS0340/AHM321/EB00xx and B07B ACMS
  reports, A220 R001/R715, Embraer `MM`, Air France `OP DATAFUEL`/`FUELPROBES`, the Emirates doors
  page (`raw.year`, `maintenance.doors`), and wrapped A330 reports without the digit line (Qantas R86
  APU usage). New `MaintenanceFamily` values `a220_acms`, `embraer_mm`, `fuel_report` and
  `door_report`; `DoorEvent` is exported. Shared fixtures with xng and event-digger:
  `lib/utils/testdata/maintenance-round6-fixtures.json`.
- Weather observations: Alaska `TRP#` track reports and `A3B` takeoff climb reports,
  `Label_H1_WX02` (`label-h1-wx02`, Airbus ACMS weather reports 281/286, alone as `/WX02` or behind
  the ACMS header), `Label_H1_PO6` (`label-h1-po6`, Qantas `PO6` reports; `raw.day` and `raw.month`) and
  `Label_H1_WxPosReport` (`label-h1-wx-pos-report`, Sun Country `WEATHER/POSITION REPORT`).
  Shared fixtures with xng and event-digger: `lib/plugins/testdata/weather-obs-fixtures.json`.
- ARINC 702 FMS messages (`ARINC_702`, `utils/arinc_702_helper.ts`): RES acknowledgements and acceptances
  (`response_code`, `response_reference`, `response_times`), REQ element lists
  (`requested_elements`), progress `/DT` `report_stimulus` and `destination_distance`, PWI climb and
  descent winds (`climb_winds`, `descent_winds`), and LDI takeoff data (`takeoff_runways` with OAT,
  wind and V1/VR/V2, `qnh`). Shared fixtures with xng and event-digger:
  `lib/utils/testdata/arinc702-fms-fixtures.json`.

### Changed (output a 1.19.0 caller will see)

- `message_timestamp` is Unix seconds where the report sends a date (labels 17, 18 POX, 41) and
  seconds since midnight where it does not (labels 11, 27, 2F, 21, 22 and the label 80 coded time).
  Label 38 sends no time of day; it stores day, month and `year`.
- `fuel_on_board` is the number as sent, and the scale depends on the sender: label 16
  decimal-degree reports are hundreds (kg on Ryanair), label 27 hundreds of kg, KLM H1 tonnes with
  one decimal (`7.2`), China Eastern `FOB 014260` the integer 14260, SkyWest label 12 pounds.
- Decode levels: a label 16 comma report with a numeric fourth field and a readable position moves
  from `partial` to `full`. Labels 21 and 22 move from `partial` to `full` when heading, wind and
  temperature read; a position they cannot read now stays in `remaining` (level `partial`). Label
  21's displayed position gains its last digit (`39.841` was shown as `39.840`). Label 80 drops
  empty slash fields from `remaining` (`3701 INRANG//ERT` becomes `3701 INRANG/ERT`) and can move
  to `full` when a bare `FOB` was the only leftover; a coded time next to `/UTC` stays in
  `remaining`.
- Wind directions in hundredths of a degree must be four or five digits, and speeds of 300 kt or
  more are refused, on labels 17, 21, 22, 27, 38 and 41. Label 80 `/DWND` and label 11 `WD` are
  whole degrees (label 11 is signed: `-105` is 255, `360` is 0). Dates with a year (`29FEB26`) must exist.
- `Label_H1_Paren` leaves a message undecoded when its position does not read (minutes above 59).
- QP/QQ/QR/QS reports that already decoded now read their tail (above), so a fuel field or
  `----` placeholder no longer holds them at `partial`. QP/QQ/QR/QS slash times
  (`engine_start_time` and the rest) are seconds since midnight; the ARINC 702 summary's
  `engine_start_time` is day of month x 86400 plus seconds.
- ARINC 702 PWI `raw.wind_data` keeps every `/WD` level (before, only the last one survived).
  ARINC 702 messages whose leftover fields now read move from `partial` to `full`.
- TRP weather track reports (TRP, TRP# and the widebody layout; not `C1TRP`) give `windSpeed`
  and `windDirection` on each observation whose wind values are plausible: the 8th and 9th values after the time (speed, then a signed direction; both are
  rounded, so `-96.33` is stored as 264, and north is 360).

## 1.19.0

### Added

- `RawFields` declares the keys the AOC (1L/3L/4L) and Airbus DMU decoders write, with their
  stored types (`report_counter`, `trigger_code`, `pack_flow`, `bleed_valves_open`,
  `crossfeed_open`, `apu_bleed_open`, `dmu_software`, `dmu_unit`, `year`, `fuel_flow`,
  `aoc_type`, `aoc_tables`, `aoc_uplink`, `aoc_command`, `aoc_id`, `waypoint`,
  `next_waypoint`, `station`, `event_time`, `airports`).
- Airbus DMU reports (`Label_H1_Airbus_ACMS`, `Label_H1_A02`) give `gross_weight_unit`
  (`kg` or `lb`), and `Label_H1_A02` gives `fuel_flow_unit` (`kg/h` or `lb/h`), when the unit
  is known.

## 1.18.0

### Added

- `Label_41_42_Bizjet` (`label-41-42-bizjet`): uplinks on labels 41 (`MSG01`-`MSG09`) and 42
  (`TWX`, `WTA`, `SIG` and `MWX` replies). Business-aviation datalink services send them keyed
  with a two-digit table key; the body is read with a new `BIZJET` set in
  `lib/utils/aoc_cipher_tables.ts`. Key `00`, and a type sent with no key (usual for `MSG01`,
  which airlines also use), are plain. The decoded header gives the day and time the message
  was written and its kind; a header whose day or time is impossible is not decoded, and a
  message that ends inside the kind gives no kind and decodes as partial. A message cut off
  by a second header keeps both parts (`raw.parts`) and decodes as partial, as does any
  character no table position covers yet (`AOC_CIPHER_UNREAD`). `raw` gets `message_type`, `table_key`,
  `message_timestamp`, `message_kind`, `part_cut` and `text`.
- `Label_1L_3L_4L_AocCipher` (`label-1l-3l-4l-aoc-cipher`): airline operations (AOC)
  messages from the Lufthansa group, Austrian, Eurowings, Air Dolomiti and the German Air
  Force, on 1L (downlink) and 3L / 4L (uplink). Encoded bodies are read with nine character
  tables per table set (`lib/utils/aoc_cipher_tables.ts`, eight sets); the set is picked from
  the label, the message type and the decoded text, and a message no set reads with confidence is left
  undecoded. Plain-text bodies and the forms sent without the header (acknowledgements, uplink
  commands and field records, 4L weather text) decode too. Position reports (209, 266) give
  position, time, flight level, waypoints, temperature, wind, fuel on board, Mach, ETA and
  ground speed; ETA reports, progress reports, flight events, airport lists, stand reports and
  free text give their fields; uplinks give the title and text. `raw` gets `aoc_type`,
  `aoc_tables`, `waypoint`, `next_waypoint`, `station`, `event_time`, `airports`,
  `aoc_uplink`, `aoc_command` and `aoc_id`; anything not yet read stays in `remaining`.
  MIAM-wrapped 3L uplinks now decode through it as well. `aoc_tables` is the fleet id
  (`LH_MAIN`) or `plain`, `event_time` is seconds since midnight, and in position reports Mach
  is sent in thousandths and altitude is the flight level times 100. A wind direction above
  360 leaves that field, and the fuel, Mach, ETA and ground speed fields after it, in
  `remaining`; position and the report clock are kept.
- `Label_H1_Airbus_ACMS`: the C0, C1 and CE lines that A318-A321 reports share are read
  wherever they appear. C0 gives the unit's maker and engine; C1 the flight phase, report
  counter and previous report, trigger, pack flows, open bleed valves, crossfeed and APU bleed
  valve; CE total air temperature, altitude, calibrated airspeed, Mach, gross weight, centre of
  gravity and the DMU software, whose first letter names the engine maker. Trigger codes are
  named from a table per report (`lib/utils/airbus_dmu_triggers.ts`), so `4510` in a load
  report reads as a red level hard landing with bounce; readings inferred from traffic are
  marked tentative and a code with no reading is shown as not identified. `raw` gets
  `flight_phase`, `report_counter`, `trigger_code`, `pack_flow`, `bleed_valves_open`,
  `crossfeed_open`, `apu_bleed_open`, `total_air_temperature`, `altitude`,
  `calibrated_airspeed`, `mach`, `gross_weight`, `center_of_gravity`, `dmu_software` and
  `dmu_unit`. Stored values: `report_counter` is `{ counter, previous_report }`,
  `trigger_code` and `flight_phase` are the codes as sent (the names are only in the formatted
  items), `pack_flow` is the two digit pairs as sent, `dmu_unit` is `{ vendor, engine,
  software }`, and `gross_weight` is scaled (its unit is only in the formatted item). A
  `DDMMYY` date also sets `year`; `message_timestamp` stays seconds since midnight.
- Position reports, each with its own fields:
  - `Label_16_Slash_POS` (`/N 51.278/E 10.220/35999/3011/1531/08580/1707/`): decimal
    degrees, altitude, `DDMM` date (`day`, `month`), report clock and ETA (both seconds since
    midnight). No wind, temperature, speed, fuel or Mach. The column between the report clock
    and the ETA stays in `remaining` (`08580` in the example), so that report is `partial`.
  - `Label_16_Waypoint_POS` (`MIROT ,N 25.123,...\TS...`): the leading fix as a one-point
    route, position, altitude, ETA (seconds since midnight) and the `\TS` time and date as
    `message_timestamp` in seconds since the epoch. The speed and three-digit columns are
    required and stay in `remaining`, so every accepted report is `partial`. A `\TS` date that
    is not a real day in that year leaves `message_timestamp` unset and appends the time and
    date to `remaining`.
  - `Label_32_CSV_POS` (labels 32 and 17, `P,<family>,<time>,...`): `aircraft_family`
    (the letter after `P`), `message_timestamp` in seconds since the epoch, fuel on board and
    gross weight in pounds as sent, position, altitude, wind, temperature, ground speed and
    airspeed, Mach (sent in thousandths, `731` is 0.731) and ETA (seconds since midnight).
    Blank wind or speed pairs are skipped; a pair blank on one side stays in `remaining`
    (`268,`). Ground speed and airspeed are stored only when both are integers of at most three
    digits. A `METAR`, `TAF` or `WINDS` request in column 5 gives `weather_request` with the
    first station; further stations stay in `remaining`.
- `Label_5U_WXRQ`: crew weather requests. `raw.weather_request` is `{ kind, stations }`. The
  station and kind layouts (`EGSH EHAM-SA`, `SA/ESGG EKCH`) use `kind` `SA`, `SP`, `FT`, `FC`,
  `FS` or `AT`; the `01 WXRQ` layout uses `TYP` plus the type digit (`TYP 1`) and also sets
  flight, day, departure, arrival and tail.
- `Label_MA`: MIAM v1 acknowledgements give the tail and the acknowledged message number; a
  nack, a time expiry or an abort, or an ack whose header announces more bytes than arrived,
  is partial.
- `Label_16_TOD` reads three more layouts: degrees, minutes and seconds (`0127,36018,10880,N
  452934,W 760531`), a comma between latitude and longitude (`152936,...,N 28.363,W
  82.087`), and a flight and date in front (`PC25ZE/30NOV26 15:32:30,...`; the only `Label_16_TOD`
  layout whose `message_timestamp` is seconds since the epoch, its others are seconds since
  midnight). `Label_H1_StarPOS` accepts a line break after `*POS` and the tenths-of-a-minute
  form (`N38066W086248`).

### Changed

- `GAF_350` tables: the uplink `_` (one position per table) is now read, so GAF A350
  uplinks that use it (such as `ISSUED AT DATE_TIME: 29-07-26_19:56 UTC`) decode in full
  instead of not at all. No other position changes.
- `Label_H1_Airbus_ACMS`: a CC date sent with its year (`DDMMYY`, Brussels Airlines) is read
  as a date instead of a clock, and the flight number is the field after the airports, not the
  last field (TAP and Brussels add fields after it). The CC line and the C0, C1 and CE lines
  leave `remaining` once read; fields they could not read stay there.
- `Label_H1_A02`: C1 field 4 is the left pack flow, not a unit configuration, so
  `unit_config` is gone. Gross weight and fuel flow units now come from the gross weight
  value, which is hundreds of pounds or tens of kilograms in ranges that do not overlap, so
  reports sent with no pack flow get units too. CNT is the report counter and the number of
  the previous report (`report_counter`, replacing `cnt`); the trigger is named, and
  `bleed_apu` is replaced by the bleed, crossfeed and APU bleed valve fields.

- `Label_37_SWA` and `Label_40_SWA` decode through the shared table decoder in
  `lib/utils/aoc_cipher.ts`. Southwest's tables are now the `SWA` set in
  `lib/utils/aoc_cipher_tables.ts`: one set of nine tables, which label 40 reads backwards, in
  place of the two copies in `lib/utils/swa_compressed.ts`. A table set can now list the
  characters outside its alphabet that it sends as literals, which Southwest's set does.
  Decoded output is unchanged. Each table set notes the dates it was seen in traffic.

### Fixed

- `ResultFormatter.temperature` and `totalAirTemp` drop non-numeric values (`***`, `----`)
  instead of storing `NaN`.
- `Label_QP`, `Label_QR` and `Label_QS` no longer decode messages too short to hold two
  airport codes.
- `Label_16_AUTPOS` accepts whitespace before `/SAT`.

### Fixed (output values change)

- `Label_10_Slash`: the position is degrees and decimal minutes (`/N44.517/W093.252/` is
  44° 51.7′ N, 93° 25.2′ W = 44.862, -93.420), not decimal degrees. It was read as 44.517,
  -93.252, about 20 nm from the aircraft. A position whose minutes are 60 or more is no
  longer published.
- `Label_32_APR`: the V03 position is degrees and decimal minutes (`N044.523,W092.527` is
  44° 52.3′ N, 92° 52.7′ W = 44.872, -92.878). It was read as decimal degrees (44.523,
  -92.527), a median of 18 nm from the aircraft. V04, which is signed decimal degrees, is
  unchanged. Stored positions from earlier versions for these two will move even though the
  message text is the same.
- `Label_16_TOD` and `Label_H1_StarPOS` check clocks, dates and positions
  (`lib/utils/report_checks.ts`). Text 1.17.0 decoded can now decode differently:
  - A label 16 report clock that is not a real time is not decoded. `1860` used to be stored
    as `message_timestamp` 68400 and shown as 19:00:00; `2460` as 90000, shown as
    `YYYY-MM-01T01:00:00`. On the five-field layout a bad ETA stays in `remaining` and the
    rest of the report is kept. HHMM clocks such as `1655` still decode (16:55:00).
  - Degrees, minutes and seconds with minutes of 60 or more, or a position outside ±90 /
    ±180, is not decoded. On the five-field layout such a position stays in `remaining` and
    the clock and altitude are kept. Two spaces in `N  49.465 W  1.919` used to give no
    position and now give one.
  - `Label_H1_StarPOS`: a date that does not exist (`0231`; the date is `MMDD`) or a clock such
    as `2460` is not decoded; `0229` is accepted, as the report has no year. `N3960` used to be
    latitude 40; the message still decodes, with the coordinates in `remaining` and no
    position.

## 1.17.0

### Added

- `Arinc622Cpdlc` (`arinc622-cpdlc`): FANS-1/A CPDLC in the ARINC 622
  envelope, `AT1` messages, `CR1` connect requests, `CC1` connect confirms
  and `DR1` disconnects, on labels AA (uplink), BA (downlink) and H1 (both
  ways). Every FANS element and argument decodes from a schema generated
  from libacars (`scripts/gen_fans_cpdlc_schema.py`), including position
  reports, holds and route clearances, which are also given in the
  route-plans shape.
- `Label_SA` (`label-sa`): ARINC 620 media advisories, sent each time a
  datalink is established or lost. `raw` gets `version`, `link_state`
  (`established`/`lost`), `link_type`, `link_time` (seconds since midnight),
  `available_links` and `text`; the C-Band wrapper decodes them behind its
  header too.
- Weather observations on H1 (`raw.weather_observations`, one `WeatherObservation` per
  point: position, time, pressure altitude, static air temperature, wind, true airspeed,
  phase): Boeing ACMS AMDAR-style reports (`ABS`/`SB0`/`EB0`, readable and compact lines,
  `Label_H1_AMDAR`), climb and descent reports (`A3M`/`D3M`, `Label_H1_A3M_D3M`) and
  weather track reports (`TRP`, `A38`/`A39` `C1TRP`, `Label_H1_TRP`). `WeatherObservation`
  is exported from the package; `RawFields` declares `aircraft_type` and `report_date`
  (#605).

### Changed

- `parseArinc622` accepts an H1 sublabel followed by an optional MFI
  (`#M1B/BA`, `- #MD/A6`, `F44AUP0024#M1B/B6`) and returns `mfi`, so ADS-C,
  CPDLC and the ARINC 622 text applications decode behind those headers.
  The ADS-C plugin takes the direction from the label, then the MFI (B6
  downlink, A6 uplink), then the sublabel form, and only guesses when none
  of them says.

## 1.16.0

### Added

- More airline position formats: Jetstar 3L (`Label_3L_POS`), Cathay 32
  `APR,V03`/`APR,V04` (`Label_32_APR`, with `raw.departure_year`), JetBlue 36
  (`Label_36_JBU_POS`), label 16 `POS02` and label 12 `ETR01`
  (`Label_16_POS02`, `Label_12_ETR`), and Southwest H1 `82740` and `74302`
  snapshots.
- PSA/Republic 5Z `/IR` in range reports (`Label_5Z_IR`: arrival, ETA,
  `raw.unaccompanied_minors`, `raw.wheelchairs`, free text), Southwest 31
  `WXR04` weather requests (`Label_31_WXR`) and PSA label 22 door reports
  (`Label_4A_DOOR`, which now requires a valid `hhmm` time).
- `Arinc622_Text` decodes B9 `TI2/` D-ATIS requests sent without a ground
  address when their CRC is good.

### Changed

- `Label_4A_DOOR` checks the report: `DOOR/<door> <state> <hhmm>` with a
  valid clock (door letters and digits, spaces may be padded). Reports with
  an impossible time such as `2560`, which 1.15.0 decoded, are now left
  undecoded.
- `Label_H1_SWA_Snapshot` (`72740` too) only publishes the static and total
  air temperatures when both are within 99 degrees of zero; values such as
  `100.0` now stay in `remaining`. A leading `+` and a fourth digit
  (`0018.0`) are accepted.
- `Label_H1_Maintenance` reads the headers of more ACMS reports: Boeing 737
  `B31B` climb and `B43C` cruise reports, `A53A` and `A86B` reports (tail,
  flight, route, date and time, phase, ACMS software part), United and
  American `CRZN` cruise reports, 777 `SB01` snapshots (phase and time) and
  787 `- #EIEMnnR0` uplinks (command and number). Report data rows stay in
  `remaining`, and so do header fields that are blank or out of range. New
  `MaintenanceFamily` values `boeing_ahm`, `cruise_report` and
  `acms_snapshot`; the `#EI` uplinks set the new `raw.maintenance_command`
  (`{ sublabel, command, number }`).
- `raw.message_timestamp` of these reports is seconds since the epoch where
  the header sends a year (B31B, B43C, A380 H01) and seconds since midnight
  UTC, with `raw.day` and `raw.month`, where it sends only the day and month
  (A53A, A86B, CRZN). SB01 sends only the time, so it gives seconds since
  midnight without a day or month.
- `Label_H1_Airbus_ACMS` reads A380 reports, whose serial follows the type
  without a comma and whose blocks end with `;`: tail, date and time from
  H01, route, flight and ACMS software from H02, and the H03 trigger
  (`PARK BRAKE DEACTIVATED LEFT BLG`, `OOOI Out`) as the report name. REP511
  takeoff path reports give the route; `PRM` and `MODA` messages are named.

## 1.15.0

### Added

- `Arinc622_Text` (`arinc-622-text`): character-oriented ATS applications in
  the ARINC 622 envelope: D-ATIS (`TI2`), AFN logon, acknowledgment, contact
  advisory, response and contact complete (`AFN`), departure clearances
  (`DC1`), oceanic clearance requests, clearances and acknowledgments
  (`OC1`) and flight system messages (`FS1`). The ARINC 702 wrapper records
  `/HDQDLUA.POSN...` style headers as the ground address.
- Position and report formats: British Airways `FST01` short-haul reports,
  American 5Z `OS` reports, United landing data requests and `REQPOS` on
  label 15, short 5Z `/B6`, and Southwest H1 `72740` engine snapshots
  (`Label_H1_SWA_Snapshot`).
- `MessageReassembler` and `reassembleMessages`: join the blocks of multi-block
  messages (acarsdec part letters, dumpvdl2/dumphfdl `msg_num_seq`, or the block
  id stepping 0-9 when the letter is missing) so long H1 reports decode whole.
  The same block from another station is dropped, and a last block that
  already holds the whole text (libacars-based decoders, xng) replaces the
  blocks held so far. Same rules as
  microservice-event-digger `pkg/reassembly`.

## 1.14.0

### Changed

- `Label_H1_MDC_Continuation` (`label-h1-mdc-continuation`) reads more of the
  headerless later blocks of Bombardier CRJ MDC pages:
  - Engine trend blocks that start with a `LEG:05651  DATE:01DEC26
    TIME:00:00` line (the leg is published as `raw.leg`), short blocks of
    three rows or more with side-named values (`L FADEC BLEED STATUS   1040
    INT`), and the
    FLEX DELTA counters, which carry no unit. Rows named for a side (`L`,
    `R`, `LA`, `RA`, `LB`, `RB`, `LOB`...) are what let these through.
  - The first row of a block is no longer published as a parameter unless it
    starts like an MDC name (a side or `APU`): a block rarely starts on a line
    boundary, so rows like `AL AIR TEMP` (from `TOTAL AIR TEMP`) were
    published under a cut name. The row still counts towards recognising the
    page, and is kept as unknown.
  - Fault pages (fault history, current faults): ATA, LRU, status, message
    and equation id, as `parseMdc` reads them. A fault whose start was in the
    previous block keeps what this block shows; a cut ATA line still gives
    the system, and the ATA reference when both chapter digits survived.
    Blocks of only LRU diagnostic data decode with no fault. Fault blocks are
    always `partial`.
  - On the 1-in-25 production sample from 2026-11-30/12-01: 1,505 more H1
    messages decode (all `partial`), all from CRJ operators (PSA, SkyWest,
    Jazz, Endeavor, GoJet, others); no message in the sample that decoded
    before changed decoder or level. Pages that did decode before can now
    publish one parameter fewer (the first row, see above).

## 1.13.0

### Added

- `ADSC` plugin (labels A6, B6 and H1): FANS-1/A ADS-C reports, contract
  requests, acks, nacks, noncompliance, cancels and disconnects (`.ADS`,
  `.DIS`), ported from xng (libacars). Reports set the position, altitude,
  callsign, ICAO address, track, ground speed, vertical speed, heading, Mach,
  wind, temperature and the predicted route (waypoints named `NEXT` and
  `NEXT+1`: coordinates and an altitude, not flight-plan names). Only the
  first report group sets `position`, `altitude` and the report time; later
  report groups are extra formatted rows. On H1 the direction is read from the
  groups (a disconnect's stays unknown). A failed CRC still decodes as
  `partial` when at least one group parsed. On 1,500 production ADS-C
  messages: 1,497 full and 3 partial (CRC failed), from 0 full before. Tested
  against fixtures shared with xng and microservice-event-digger (#604).
- Maintenance and engine monitoring reports (#608). New plugins, by class and
  `decoder.name`:
  - `Label_H1_Maintenance` (`label-h1-maintenance`): Bombardier CRJ MDC
    pages, Boeing PLF present leg faults, flight deck effect lists, Boeing
    APM snapshots, ACMF snapshot files, 747/777 ACMS headers, GE engine
    reports, United HYD/PNM, Delta 239, Southwest 737 engine snapshots, 787
    LRU configuration, APU start reports and `<701>` engine reports.
  - `Label_H1_Airbus_ACMS` (`label-h1-airbus-acms`): Airbus ACMS `REPnnn`
    reports (including APU usage/start tables, the `A01/A32001,1,1/` header
    and wrapped A330 reports).
  - `Label_H1_Maintenance_Link` (`label-h1-maintenance-link`): maintenance
    data link uplinks (`CFD`/`DFD` requests) and downlinks (747-8 CMC pages,
    717 fault lists, acknowledgements); the request is in
    `raw.maintenance_request`.
  - `Label_4L_EngineRun` (`label-4l-engine-run`): label 4L `ENG n RUN` reports.
  - `Label_H1_DFB`, registered last on H1: strips a `#DFB`/`#CFB` left in the
    text and decodes the body again; its name is `label-h1-dfb-` plus the
    inner plugin's name, so a check for `label-h1-airbus-acms` will not match
    `label-h1-dfb-label-h1-airbus-acms`.
  - `Label_H1_MDC_Continuation` (`label-h1-mdc-continuation`), also last on
    H1: a headerless MDC parameter page.
    Existing plugins also read label 33 `SYS CONF RPT` and label 5Z `/APU`
    start/stop reports. The reports are stored in `raw.maintenance`
    (`MaintenanceReport`; exported types `MaintenanceReport`,
    `MaintenanceFault`, `MaintenanceParameter`, `MaintenanceApu`,
    `MaintenanceFamily`). New declared raw fields: `report_file`, `leg`,
    `software_version`, `engine_position`. Also written but not declared on
    `RawFields` (typed `unknown`): `ata`, `ata_chapter`, `reported_by`,
    `maintenance_request`, `msn`, `acknowledged_command`. Values a parser
    does not name yet stay in `remaining`, so a report is `partial` when unread
    text remains and `full` when none does. On 1,500 production maintenance
    messages: 0% full, 77.7% partial, 22.3% none (100% none before); most of
    the rest are later blocks that arrived without their header.
- New raw fields: `raw.adsc` (the groups, plus `downlink` true/false/null and
  `crc_ok`), `raw.adsc_report_time` (seconds past the hour in 0.125 s steps,
  not seconds since midnight like `out_time` and the other times),
  `raw.vertical_speed` (feet per minute) and `raw.icao_hex` (six upper-case
  hex digits). The types `AdscMessage`, `AdscTag`, `AdscBasicReport`,
  `AdscRequestGroup` and `AdscNoncomplianceGroup` are exported.
- Internal ARINC 622 envelope parser (`lib/utils/arinc_622.ts`, used by the
  ADS-C plugin; not exported from the package): ground address, IMI,
  registration, payload or text and the CRC check (CRC-16/GENIBUS), with H1
  sublabels accepted (#601).

### Fixed (output values change)

- Label MA (MIAM) now takes the inner plugin's `decodeLevel`, `raw` and
  `remaining` instead of always reporting `full`. Inner messages with unread
  text become `partial` (for example a label 80 report inside MIAM), and the
  A350 ACMS report inside MIAM is decoded (`raw.maintenance`, flight, route,
  time) instead of being copied to `raw.text`. `formatted.description` stays
  the envelope's. Anyone treating `full` as "the text can be discarded" keeps
  these messages now (#608).
- H1 `WRN` and `FLR`: the ATA code that was left in `remaining` is now
  `raw.ata` (`34-51-00`) and `raw.ata_chapter`, with a formatted `ata` row;
  FLR also sets `raw.reported_by`. WRN accepts `.1/WRN` and `#CFB.1/WRN`. An
  impossible record date no longer sets `message_timestamp` (#608).
- C-Band wrapped flight numbers keep their leading zeros: `raw.flight_number`
  `UA7` is now `UA0007` (likewise `DL65` to `DL0065`). Code that matched or
  joined on the old strings needs updating (by @jay23606, #595).
- `Label_2P_FM4`: the departure ICAO no longer keeps a leading space
  (`" KIAD"` is now `KIAD`) (by @jay23606, #592).

## 1.12.0

### Added

- `Label_49`: flight-phase transition reports. The 4-letter code is two 2-letter
  segment codes; the body carries altitude, indicated airspeed and total air
  temperature. Supports the signed and unsigned body layouts, masked fields, the
  `M##AJL` variant and the OUT/OFF/ON/IN events. Only the documented segment
  codes (TO, IC, CL, ER, DC, AP) are expanded in the formatted state change;
  every other code keeps its raw letters and is reported as `Unknown XX`
  (by @ifmonn, #578).
- `Arinc702` performance reports (`/PR`): decode the 12-, 18- and 19-field
  layouts: fuel remaining at report time (`fuel_remaining`, idx3), current
  CG, reserve fuel, cost index, cruise wind, block fuel, taxi fuel, zero fuel
  weight, zero fuel CG, plan or block fuel (idx4), assumed temperature
  (`Pxx`) and probable derate (`Pyy`). The `/PR` wind is reported as
  `cruise_wind_direction` / `cruise_wind_speed` so it no longer overwrites the
  wind at the aircraft (by @ifmonn, #580).

### Fixed (output values change)

- `Label_22_POS`: decode the position field as DDMMSS (degrees, minutes,
  seconds) instead of dividing it by 10000, which placed aircraft about 18 nm
  off while still reporting a successful partial decode (by @ifmonn, #572).
- `Arinc702` destination reports (`/DT`): the fuel field is the **predicted
  fuel remaining at destination** (ARINC 702A-5 Att. 7 §7, /DT element 3,
  0.1 Klbs per Boeing D922A601), now decoded as `destination_fuel` instead of
  overwriting `fuel_on_board` with the current fuel. The trailing element is
  the report stimulus, no longer exposed as `fuel_remaining`. Together with
  `/PR` idx3 this takes the share of fully decoded `PER/…/PR` messages from
  0 % to ~97 % on the 244 816-message corpus (#580).
- `Label_49`: keep the TAT sign when the altitude sign is masked
  (`******297.4- 11.1` now decodes −11.1 instead of +11.1). With the altitude
  sign masked its value stays unknown, and with both signs masked the TAT stays
  unknown instead of being guessed (#578). A body that matches neither layout
  is no longer a partial decode with nothing left over (#591).

### Fixed

- `Arinc702` performance reports (`/PR`): fuel remaining (idx3) is published
  once. It is consumed when the POSN body, `/FB` (whatever its IEI order) or
  another element already reports the same figure in pounds, and left in the
  remaining text when the figures differ, so a report no longer carries two
  fuel items with different units (#580).
- `Arinc702` `/FB` fuel on board: a value that is not all digits (for example
  `FB12A4`) is kept in the remaining text instead of being truncated by
  `parseInt` or published as `NaN` (#580).
- `Arinc702` position reports: the POSN fuel field is decoded only when it is
  all digits (`-1` was published as −100 lb), and is published once when `/FB`
  reports the same figure; a differing figure stays in the remaining text
  (#591).
- `Label_2P` FM3, FM4 and FM5: an empty or whitespace-only latitude/longitude
  no longer produces a position at 0, 0 (based on #582 by @SAY-5, #588).
- `RouteUtils.waypointToString`: a waypoint at latitude or longitude 0 keeps
  its coordinates, and NaN coordinates are skipped (based on #581 by @SAY-5,
  #589).

### Changed

- `/PR` fields 5 and 6 follow the ARINC Characteristic 702A-5 Attachment 7
  default element order: field 5 is now `reserve_fuel` (hundreds of pounds)
  and field 6 is `cost_index`; `taxi_fuel` (hundreds of pounds) moves to field
  15 of the 18-field layout. Field 4 is decoded as `plan_or_block_fuel` (raw
  number, unit per AOC host). Same-flight `REQPER/PQ` requests confirm the
  mapping (#580).
- `Arinc702` position reports: the field after the temperature is decoded as
  wind (`DDDSSS`, leading zeros dropped), the next field as fuel remaining on
  board, and the long variant decodes ground speed, TAS and IAS. Four-digit
  wind values are left unknown because they are ambiguous. The Southwest
  21-field layout keeps its own fuel field. The POSN fuel is the FUEL REMAINING
  element of ARINC 702A-5 Att. 7, sent in 0.1 Klbs; it is now stored in pounds
  like the other fuel fields, so `fuel_remaining` changes from e.g. 191 to
  19100 on a POSN-only report (by @ifmonn, #579).
- `/PR` reports with 11 fields (a 12-field layout missing its last field) now
  decode the surviving fields instead of leaving them in `remaining` (#580).

Stored label 22 positions and POSN `fuel_remaining` values from 1.11.x will
change even though the message text is the same.

## 1.11.0

### Added

- Label C1 "PRELIMINARY/FINAL LOAD INFO" uplinks, reported in the same `raw.loadsheet` shape as IATA loadsheets (based on #416 by @thepacket) (#586).
- Arrival and departure gate decoding: label RA gate uplinks (United, Republic, SkyWest), label B3 PDC departure gates, stands, bays and parking positions, and further airline gate formats in rounds 5 to 7 (#569, #577, #583). Gates are `raw.departure_gate` (formatted code `DGATE`) and `raw.arrival_gate` (`AGATE`). United RA uplinks can also set `gate_status`, `eon_time`, `ramp_frequency`, `ops_frequency`, `ground_power` and `planned_ground_time`, now declared on `RawFields`. The C1 load info also sets `raw.cabin_configuration` and `raw.fuel_on_board` beside `raw.loadsheet`.

### Changed

- Runtime dependency `pako` moved from `^1.0.11` to `^2.2.0` (2.2.0 or any later 2.x); it is the only dependency the package installs. Inflation uses `Z_SYNC_FLUSH`, which pako 2.0 and 2.1 never deliver, hence the 2.2.0 minimum. Babel 8 and typescript-eslint 8.74 are development tools only (#584).
- CI tests on Node 22, 24 and 26. The published package still supports Node 18 and later (#585).

## 1.10.0

### Breaking

- `DecoderPluginInterface.name` is now required, and `MessageDecoder.registerPlugin` throws on a blank or duplicate plugin name. Custom plugins passed to `registerPlugin` must set a unique `name`: subclasses of `DecoderPlugin` no longer inherit the default `'unknown'`. Callers that only use `decode()` with the built-in plugins are not affected (#574, #575).

### Added

- OOOI (OUT/OFF/ON/IN) report decoding for many airline layouts, plus ETA/ETD estimates and scheduled times (#562, #564, #566, #567, #570).
- Loadsheets (IATA AHM 517 FINAL/PRELIM), loadsheet acceptances and loadsheet requests on any label (#563).
- Military AMC message fields: mission number, OOI, DIS, weather, wind and speed (#561).

### Changed

- `decode()` no longer throws when a plugin fails on malformed text; that plugin is treated as not matching and the next one is tried (#565).
- Label 13-18 slash reports validate clock fields; impossible times now go to the unknown text instead of producing a bad time (#562).

### Fixed (output values change)

- Label 4T AGFSR: west and south positions applied the sign to the degrees only (71°43.4' W was 70.277 W, now 71.723 W) (#559).
- Labels 16 and 80: `DDMM.m` positions were divided by 1000 (`N42221` was 42.221°) and are now read as degrees plus decimal minutes (42.368°) (#560).

Stored positions from 1.9.x for these labels will move even though the message text is the same.

## 1.7.0

- Node.js support and CI:
  - Declare runtime support: Node >=18 in `package.json` engines
  - Build target via tsup set to `node18` to ensure compatibility across Node 18/20/22/24
  - CI matrix updated to test Node 18.x, 20.x, 22.x, 24.x, and “latest” for early signal on upcoming changes
  - Development types use latest stable `@types/node` (currently v24) as a devDependency

- Fixes:
  - Add explicit `Buffer` imports from `node:buffer` in `lib/utils/miam.ts` and `lib/plugins/Label_H1_OHMA.ts`
