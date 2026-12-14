// All trip times are entered and shown in Nashville time, whatever time zone
// the student's phone is set to.
export const TZ = "America/Chicago";

/** Minutes that America/Chicago is ahead of UTC at the given instant (negative, e.g. -360). */
function chicagoOffsetMinutes(instant: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/** "2026-12-16" + "06:15" in Nashville time → Date. Returns null for bad input. */
export function nashvilleToDate(date: string, time: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const naive = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
  let result = naive - chicagoOffsetMinutes(new Date(naive)) * 60000;
  // Second pass handles the hours around a daylight-saving switch.
  result = naive - chicagoOffsetMinutes(new Date(result)) * 60000;
  return new Date(result);
}

export function formatDay(d: Date | string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(d));
}

export function formatTime(d: Date | string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(d));
}

/** "Tue, Dec 16 · 5:45 to 6:45 AM" */
export function formatWindow(start: Date | string, end: Date | string) {
  const s = formatTime(start);
  const e = formatTime(end);
  const sameHalf = s.slice(-2) === e.slice(-2);
  return `${formatDay(start)} · ${sameHalf ? s.slice(0, -3) : s} to ${e}`;
}

/** Today's date in Nashville as "YYYY-MM-DD", for date input minimums. */
export function todayInNashville() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

/** ISO timestamp for some hours ago (used to hide trips that are long over). */
export function hoursAgoIso(hours: number) {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

/** Groups lock 2 hours before they leave. */
export function isLocked(leaveAt: Date | string) {
  return Date.now() >= new Date(leaveAt).getTime() - 2 * 3_600_000;
}
