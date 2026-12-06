import { parseQuery } from "@sourcehaven/halyard";
import { intlLocale, intlTimeZone } from "./i18n";

/** A local calendar day as `YYYY-MM-DD`. */
export type Day = string;

const pad = (n: number, w = 2): string => String(Math.trunc(Math.abs(n))).padStart(w, "0");

/** Returns the local day of a Date. */
export function dayOf(d: Date): Day {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parses a day to a local Date at midnight, or null. */
export function parseDay(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dayOf(d) === s ? d : null;
}

/** Returns day plus n days. */
export function addDays(day: Day, n: number): Day {
  const d = parseDay(day)!;
  d.setDate(d.getDate() + n);
  return dayOf(d);
}

/** Returns the number of days from a to b. */
export function daysBetween(a: Day, b: Day): number {
  const x = parseDay(a)!;
  const y = parseDay(b)!;
  return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 86_400_000);
}

/** Returns the Monday on or before day. */
export function weekStart(day: Day): Day {
  const d = parseDay(day)!;
  return addDays(day, -((d.getDay() + 6) % 7));
}

/** The days a view shows for an anchor: whole weeks of the month, one week, or one day. */
export function viewDays(view: string, anchor: Day): Day[] {
  if (view === "day") return [anchor];
  if (view === "week") return Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i));
  const first = anchor.slice(0, 8) + "01";
  const start = weekStart(first);
  const d = parseDay(first)!;
  const last = dayOf(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const n = daysBetween(start, weekStart(last)) + 7;
  return Array.from({ length: n }, (_, i) => addDays(start, i));
}

/** Returns the anchor of the period before (-1) or after (+1) the one holding anchor. */
export function stepAnchor(view: string, anchor: Day, dir: number): Day {
  if (view === "day") return addDays(anchor, dir);
  if (view === "week") return addDays(anchor, 7 * dir);
  const d = parseDay(anchor)!;
  return dayOf(new Date(d.getFullYear(), d.getMonth() + dir, 1));
}

/** A heading for the period: "December 2026", a week range or a day. */
export function periodLabel(view: string, anchor: Day): string {
  const d = parseDay(anchor)!;
  if (view === "month") return d.toLocaleDateString(intlLocale(), { month: "long", year: "numeric" });
  if (view === "day") return d.toLocaleDateString(intlLocale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const days = viewDays("week", anchor);
  const a = parseDay(days[0]!)!;
  const b = parseDay(days[6]!)!;
  return `${a.toLocaleDateString(intlLocale(), { day: "numeric", month: "short" })} – ${b.toLocaleDateString(intlLocale(), { day: "numeric", month: "short", year: "numeric" })}`;
}

/**
 * The calendar puts instants on days and hours in the app's time zone: the
 * shell's `timeZone`, or the device's when it has none. A zone of
 * undefined is the device's.
 */
type Zone = string | undefined;

const wallFormats = new Map<string, Intl.DateTimeFormat>();

/** The wall clock of an instant in zone: year, month, day, hour, minute, second. */
function wall(ms: number, tz: Zone): number[] {
  // The device's zone is not cached: it can change while the page is open.
  let f = tz === undefined ? undefined : wallFormats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    if (tz !== undefined) wallFormats.set(tz, f);
  }
  const parts: Record<string, number> = {};
  for (const p of f.formatToParts(ms)) if (p.type !== "literal") parts[p.type] = Number(p.value);
  return [parts.year!, parts.month!, parts.day!, parts.hour! % 24, parts.minute!, parts.second!];
}

/** The zone's offset from UTC at an instant, in ms. */
function offsetAt(ms: number, tz: Zone): number {
  const [y, mo, d, h, mi, se] = wall(ms, tz);
  return Date.UTC(y!, mo! - 1, d!, h!, mi!, se!) - Math.floor(ms / 1000) * 1000;
}

/** Returns the day an instant falls on in zone. */
export function dayAt(ms: number, tz: Zone = intlTimeZone()): Day {
  const [y, m, d] = wall(ms, tz);
  return `${pad(y!, 4)}-${pad(m!)}-${pad(d!)}`;
}

/** Returns the minutes past midnight of an instant on the zone's wall clock. */
export function minutesAt(ms: number, tz: Zone = intlTimeZone()): number {
  const [, , , h, m] = wall(ms, tz);
  return h! * 60 + m!;
}

/**
 * Returns the instant of a wall-clock time in zone: minutes past midnight
 * of day. A time the zone skips (spring forward) gives the instant one
 * offset later; a time it repeats (fall back) gives the first.
 */
export function instantAt(day: Day, minutes: number, tz: Zone = intlTimeZone()): number {
  const [y, m, d] = day.split("-").map(Number);
  const asUtc = Date.UTC(y!, m! - 1, d!, 0, minutes);
  const half = 43_200_000;
  // The offsets half a day either side cover any one transition.
  const tries = [asUtc - offsetAt(asUtc - half, tz), asUtc - offsetAt(asUtc + half, tz)].sort((p, q) => p - q);
  return tries.find((t) => asUtc - offsetAt(t, tz) === t) ?? tries[1]!;
}

/** An event as the calendar draws it, in the app's time zone. */
export interface CalEvent {
  id: string;
  allDay: boolean;
  /** First and last day it covers in the app's time zone, both included. */
  first: Day;
  last: Day;
  /** For timed events: epoch milliseconds. */
  start: number;
  end: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Reads a span as an event, or null when it does not parse. */
export function toEvent(id: string, start: string, end: string, tz: Zone = intlTimeZone()): CalEvent | null {
  if (DATE.test(start) && DATE.test(end)) {
    if (!parseDay(start) || !parseDay(end) || end < start) return null;
    return { id, allDay: true, first: start, last: end, start: 0, end: 0 };
  }
  const a = Date.parse(start);
  const b = Date.parse(end);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return null;
  const lastMoment = b > a ? b - 1 : b;
  return { id, allDay: false, first: dayAt(a, tz), last: dayAt(lastMoment, tz), start: a, end: b };
}

/** Reports whether an event covers day. */
export function covers(e: CalEvent, day: Day): boolean {
  return e.first <= day && day <= e.last;
}

/** Formats a time of day for an event start, in zone. */
export function timeLabel(ms: number, tz: Zone = intlTimeZone()): string {
  return new Date(ms).toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit", timeZone: tz });
}

/**
 * Shifts an ISO date or date-time. A date moves by days; a date-time
 * moves by ms and keeps its own UTC offset (or Z), so the server gets the
 * same form as the span.
 */
export function shiftIso(s: string, days: number, ms = 0): string {
  if (DATE.test(s)) return addDays(s, days);
  const t = Date.parse(s);
  if (Number.isNaN(t)) return s;
  const m = /(Z|[+-]\d{2}:\d{2})$/.exec(s);
  const off = !m || m[1] === "Z" ? 0 : (m[1]!.startsWith("-") ? -1 : 1) * (Number(m[1]!.slice(1, 3)) * 60 + Number(m[1]!.slice(4, 6)));
  const local = new Date(t + days * 86_400_000 + ms + off * 60_000);
  const body = `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}`;
  return body + (m ? m[1] : "Z");
}

/** Returns the `anchor` query value of a path, or "". */
export function anchorOf(path: string): string {
  return parseQuery(path).find(([k]) => k === "anchor")?.[1] ?? "";
}
