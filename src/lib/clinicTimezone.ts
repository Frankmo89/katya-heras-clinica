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

/**
 * Parses a date-only "YYYY-MM-DD" string (e.g. a birth date) as a local
 * calendar date. `new Date("YYYY-MM-DD")` reads it as UTC midnight, which
 * shows the previous day anywhere west of UTC.
 */
export function parseDateOnly(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}
