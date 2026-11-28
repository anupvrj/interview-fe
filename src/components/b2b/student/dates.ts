/** Short dates for student-facing copy: "Mon 1 Dec" and "Mon 1 Dec, 10:00" (24-hour clock). */

function dateParts(value: string | Date, timeZone?: string): Record<string, string> | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const options: Intl.DateTimeFormatOptions = {
    weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
  };
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone });
  } catch {
    // Unknown timezone name from the server: fall back to the browser's own.
    formatter = new Intl.DateTimeFormat("en-US", options);
  }
  return Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
}

/** "Mon 1 Dec" in the given timezone (the browser's when none). Empty string for a bad date. */
export function formatShortDate(value: string | Date, timeZone?: string): string {
  const p = dateParts(value, timeZone);
  return p ? `${p.weekday} ${p.day} ${p.month}` : "";
}

/**
 * "Mon 1 Dec, 10:00" in the given timezone (the browser's when none); with `withZone`,
 * "Mon 1 Dec, 10:00 GMT+5:30". Empty string for a bad date.
 */
export function formatShortDateTime(value: string | Date, timeZone?: string, { withZone = false } = {}): string {
  const p = dateParts(value, timeZone);
  if (!p) return "";
  const text = `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute}`;
  return withZone && p.timeZoneName ? `${text} ${p.timeZoneName}` : text;
}
