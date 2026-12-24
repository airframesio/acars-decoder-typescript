export class DateTimeUtils {
  // Expects a four digit UTC time string (HHMM)
  public static UTCToString(UTCString: string) {
    let utcDate = new Date();
    utcDate.setUTCHours(+UTCString.substr(0, 2), +UTCString.substr(2, 2), 0);
    return utcDate.toTimeString();
  }

  // Expects a six digit date string and a four digit UTC time string
  // (DDMMYY) (HHMM)
  public static UTCDateTimeToString(dateString: string, timeString: string) {
    const day = +dateString.substr(0, 2);
    // ACARS month is 1-12; JS Date months are 0-11, so subtract one.
    const month = +dateString.substr(2, 2) - 1;
    const year =
      dateString.length === 6
        ? 2000 + +dateString.substr(4, 2)
        : new Date().getUTCFullYear();
    const hours = +timeString.substr(0, 2);
    const minutes = +timeString.substr(2, 2);
    const seconds = timeString.length === 6 ? +timeString.substr(4, 2) : 0;
    // Build the date in one call so an incremental setUTC* on a Date that
    // was initialised to "now" can't roll the month forward when the
    // current real-world day is later than the last day of the target.
    const utcDate = new Date(
      Date.UTC(year, month, day, hours, minutes, seconds),
    );
    return utcDate.toUTCString();
  }

  /**
   *
   * @param time HHMMSS or HHMM
   * @returns seconds since midnight
   */
  public static convertHHMMSSToTod(time: string): number {
    if (time.length === 4) {
      time += '00';
    }

    if (!/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(time)) {
      return Number.NaN;
    }

    const h = Number(time.substring(0, 2));
    const m = Number(time.substring(2, 4));
    const s = Number(time.substring(4, 6));
    const tod = h * 3600 + m * 60 + s;
    return tod;
  }

  public static convertDayTimeToTod(time: string): number {
    const d = Number(time.substring(0, 2));
    const h = Number(time.substring(2, 4));
    const m = Number(time.substring(4, 6));
    const s = Number(time.substring(6, 8));
    const tod = d * 86400 + h * 3600 + m * 60 + s;
    return tod;
  }

  /**
   *
   * @param time HHMMSS
   * @param date DDMMYY or DDMMYYYY
   * @returns seconds since epoch
   */
  public static convertDateTimeToEpoch(time: string, date: string): number {
    //YYYY-MM-DDTHH:mm:ss.sssZ
    if (date.length === 6) {
      date = date.substring(0, 4) + `20${date.substring(4, 6)}`;
    }
    const timestamp = `${date.substring(4, 8)}-${date.substring(2, 4)}-${date.substring(0, 2)}T${time.substring(0, 2)}:${time.substring(2, 4)}:${time.substring(4, 6)}.000Z`;
    const millis = Date.parse(timestamp);
    return millis / 1000;
  }

  /**
   * Converts a timestamp to a string
   *
   * ISO-8601 format for 'epoch'
   * HH:MM:SS for 'tod'
   * @param time
   * @param format
   * @returns
   */
  public static timestampToString(time: number): string {
    if (isNaN(time)) {
      return '';
    }
    const date = new Date(time * 1000);

    if (time < 86400) {
      // only time, no date
      return date.toISOString().slice(11, 19);
    }
    if (time < 32 * 86400) {
      // unknown month, day of month is time / 86400
      const day = String(Math.floor(time / 86400)).padStart(2, '0');
      return `YYYY-MM-${day}T${date.toISOString().slice(11, 19)}`;
    }
    //strip off millis
    return date.toISOString().slice(0, -5) + 'Z';
  }
}
