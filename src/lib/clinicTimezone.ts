/**
 * Clinic local timezone (Tecate, B.C.).
 *
 * IANA has no `America/Tecate` zone — Tecate shares `America/Tijuana`
 * (Baja California Norte). Keep this string as the technical ID only;
 * never surface "Tijuana" in user-facing copy.
 */
export const CLINIC_TIMEZONE = "America/Tijuana";

const clinicDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: CLINIC_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Clinic-local calendar date of an instant, as "YYYY-MM-DD". */
export function clinicDateKey(d: Date | string): string {
  return clinicDateFmt.format(typeof d === "string" ? new Date(d) : d);
}

/** Today's date in the clinic, as "YYYY-MM-DD" (not the UTC date). */
export function clinicTodayIso(): string {
  return clinicDateKey(new Date());
}

const clinicTimeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: CLINIC_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Clinic-local wall-clock time of an instant, as "HH:MM" (24 h). */
export function clinicTimeKey(d: Date | string): string {
  return clinicTimeFmt.format(typeof d === "string" ? new Date(d) : d);
}

/** Adds whole days to a "YYYY-MM-DD" key. Calendar math, no timezone. */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Day of the week of a "YYYY-MM-DD" key: 0 = Sunday … 6 = Saturday. */
export function weekdayOfDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Converts a "YYYY-MM-DD" + "HH:MM" pair, read as clinic wall-clock time,
 * to the UTC ISO instant, whatever the browser's own timezone. Two passes:
 * read the numbers as if they were UTC, ask what the clinic clock shows at
 * that instant, then correct by the difference.
 */
export function clinicWallClockToIso(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const naiveUtc = Date.UTC(y, m - 1, d, hh, mm, 0);

  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: CLINIC_TIMEZONE,
      hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    })
      .formatToParts(new Date(naiveUtc))
      .map((p) => [p.type, p.value]),
  );
  const clinicReadingAsUtc = Date.UTC(
    Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour), Number(parts.minute), Number(parts.second),
  );
  return new Date(naiveUtc - (clinicReadingAsUtc - naiveUtc)).toISOString();
}

/** UTC bounds [from, to) of one clinic calendar day. */
export function clinicDayBounds(dateKey: string): { from: string; to: string } {
  return {
    from: clinicWallClockToIso(dateKey, "00:00"),
    to: clinicWallClockToIso(addDaysToDateKey(dateKey, 1), "00:00"),
  };
}

/**
 * Parses a date-only "YYYY-MM-DD" string (e.g. a birth date) as a local
 * calendar date. `new Date("YYYY-MM-DD")` reads it as UTC midnight, which
 * shows the previous day anywhere west of UTC.
 */
export function parseDateOnly(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}
