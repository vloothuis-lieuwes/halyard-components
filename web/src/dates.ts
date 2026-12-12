/**
 * Dates as the user types and reads them, in the shell's `lang` (spec 10),
 * for the date field. The wire value stays `YYYY-MM-DD`. All calendar
 * arithmetic is on UTC dates, so no time zone or DST shift moves a day.
 */

/** A calendar day as `YYYY-MM-DD`. */
export type IsoDay = string;

/** The order of the day, month and year parts, and the separator between them. */
export interface DatePattern {
  order: readonly ("d" | "m" | "y")[];
  sep: string;
}

const ISO: DatePattern = { order: ["y", "m", "d"], sep: "-" };

/** The longest text the parser reads. Longer text is not a date. */
export const MAX_DATE_TEXT = 32;

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

/** The day of y, m (1-12), d as `YYYY-MM-DD`, or null when it is not a real date in years 1-9999. */
export function isoOf(y: number, m: number, d: number): IsoDay | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(2000, m - 1, d));
  t.setUTCFullYear(y);
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The year, month (1-12) and day of a valid `YYYY-MM-DD`, or null. */
export function partsOf(s: string): { y: number; m: number; d: number } | null {
  const r = ISO_RE.exec(s);
  if (!r) return null;
  const y = Number(r[1]);
  const m = Number(r[2]);
  const d = Number(r[3]);
  return isoOf(y, m, d) === s ? { y, m, d } : null;
}

/** The UTC Date at midnight of a valid day. */
function utc(day: IsoDay): Date {
  const p = partsOf(day)!;
  const t = new Date(Date.UTC(2000, p.m - 1, p.d));
  t.setUTCFullYear(p.y);
  return t;
}

/** The day of a UTC Date. */
function dayOfUtc(t: Date): IsoDay {
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Day plus n days, clamped to years 1-9999. */
export function plusDays(day: IsoDay, n: number): IsoDay {
  const t = utc(day);
  t.setUTCDate(t.getUTCDate() + n);
  if (t.getUTCFullYear() < 1) return "0001-01-01";
  if (t.getUTCFullYear() > 9999) return "9999-12-31";
  return dayOfUtc(t);
}

/** Day plus n months; the day of the month is clamped to the month's last day. */
export function plusMonths(day: IsoDay, n: number): IsoDay {
  const p = partsOf(day)!;
  const k = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(k / 12);
  const m = (k % 12) + 1;
  if (y < 1) return "0001-01-01";
  if (y > 9999) return "9999-12-31";
  const last = daysInMonth(y, m);
  return isoOf(y, m, Math.min(p.d, last))!;
}

/** The number of days in month m (1-12) of year y. */
export function daysInMonth(y: number, m: number): number {
  const t = new Date(Date.UTC(2000, m, 0));
  t.setUTCFullYear(y, m, 0);
  return t.getUTCDate();
}

/** The weekday of a day: 0 Sunday to 6 Saturday. */
export function weekday(day: IsoDay): number {
  return utc(day).getUTCDay();
}

const patterns = new Map<string, DatePattern>();

/** The pattern of a short numeric date in locale: part order and separator. ISO when Intl cannot tell. */
export function datePattern(locale: string | undefined): DatePattern {
  const key = locale ?? "";
  let p = patterns.get(key);
  if (!p) patterns.set(key, (p = readPattern(locale)));
  return p;
}

function readPattern(locale: string | undefined): DatePattern {
  try {
    const parts = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC", numberingSystem: "latn" }).formatToParts(Date.UTC(2026, 11, 24));
    const order: ("d" | "m" | "y")[] = [];
    let sep = "";
    for (const p of parts) {
      if (p.type === "day") order.push("d");
      else if (p.type === "month") order.push("m");
      else if (p.type === "year") order.push("y");
      else if (p.type === "literal" && !sep && order.length) sep = p.value.trim() || p.value;
    }
    if (order.length !== 3 || new Set(order).size !== 3 || !/^[-./ ]$/.test(sep)) return ISO;
    const p = { order, sep };
    // Only a pattern the parser reads back is used.
    return parseDay(formatDay("2026-12-24", p), p) === "2026-12-24" ? p : ISO;
  } catch {
    return ISO;
  }
}

/** The letters for day, month and year in a placeholder, per language. */
const LETTERS: Record<string, Record<"d" | "m" | "y", string>> = {
  en: { d: "dd", m: "mm", y: "yyyy" },
  nl: { d: "dd", m: "mm", y: "jjjj" },
  de: { d: "TT", m: "MM", y: "JJJJ" },
  fr: { d: "jj", m: "mm", y: "aaaa" },
};

/** The pattern written out for a placeholder, such as `dd-mm-jjjj` for nl. */
export function patternHint(locale: string | undefined, p: DatePattern = datePattern(locale)): string {
  const lang = (locale ?? "").toLowerCase().split("-")[0] ?? "";
  const l = LETTERS[lang] ?? LETTERS.en!;
  return p.order.map((k) => l[k]).join(p.sep);
}

/** A day in the locale's short numeric form, such as `24-12-2026` for nl. */
export function formatDay(day: IsoDay, p: DatePattern): string {
  const v = partsOf(day);
  if (!v) return day;
  const s = { d: pad(v.d), m: pad(v.m), y: pad(v.y, 4) };
  return p.order.map((k) => s[k]).join(p.sep);
}

const TYPED = /^(\d{1,4})[-./ ](\d{1,4})[-./ ](\d{1,4})$/;
const COMPACT = /^(\d{8})$/;

/**
 * Reads what the user typed: an ISO day, eight digits, or three groups of
 * digits split by `-`, `.`, `/` or a space, in the locale's order. Day and month take 1
 * or 2 digits, the year 4. Returns the ISO day, `""` for empty text, or
 * null when it is not a real date.
 */
export function parseDay(text: string, p: DatePattern): IsoDay | null {
  const s = text.trim();
  if (s === "") return "";
  if (s.length > MAX_DATE_TEXT) return null;
  if (ISO_RE.test(s)) return partsOf(s) ? s : null;
  if (COMPACT.test(s)) {
    // Eight digits in the language's order, such as 24122026: phone keypads have no separators.
    const at = { d: 0, m: 0, y: 0 };
    let i = 0;
    for (const k of p.order) {
      const n = k === "y" ? 4 : 2;
      at[k] = Number(s.slice(i, i + n));
      i += n;
    }
    return isoOf(at.y, at.m, at.d);
  }
  const r = TYPED.exec(s.replace(/\s+/g, " "));
  if (!r) return null;
  const got: Record<"d" | "m" | "y", string> = { d: "", m: "", y: "" };
  p.order.forEach((k, i) => (got[k] = r[i + 1]!));
  if (got.y.length !== 4 || got.d.length > 2 || got.m.length > 2) return null;
  return isoOf(Number(got.y), Number(got.m), Number(got.d));
}

/** Today in time zone (an IANA name), else the device's zone. */
export function todayIn(timeZone: string | undefined, now: Date = new Date()): IsoDay {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const get = (t: string): number => Number(parts.find((x) => x.type === t)?.value);
    const d = isoOf(get("year"), get("month"), get("day"));
    if (d) return d;
  } catch {
    /* a zone Intl cannot use: the device's */
  }
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Regions whose week starts on Sunday or Saturday (CLDR), for browsers without week info. Others: Monday. */
const SUNDAY = new Set(["US", "CA", "MX", "BR", "JP", "KR", "TW", "HK", "IL", "IN", "PH", "ZA", "SA"]);
const SATURDAY = new Set(["AE", "AF", "BH", "DJ", "DZ", "EG", "IQ", "IR", "JO", "KW", "LY", "OM", "QA", "SD", "SY"]);
/** The likely region of a bare language, for the table above. */
const REGION: Record<string, string> = { en: "US", ja: "JP", ko: "KR", he: "IL", pt: "BR", ar: "EG", fa: "IR" };

const weekStarts = new Map<string, number>();

/** The first day of the week in locale: 0 Sunday to 6 Saturday. From Intl week info, else a CLDR region table, else Monday. */
export function firstDayOfWeek(locale: string | undefined): number {
  const key = locale ?? "";
  let n = weekStarts.get(key);
  if (n === undefined) weekStarts.set(key, (n = readWeekStart(locale)));
  return n;
}

function readWeekStart(locale: string | undefined): number {
  try {
    const l = new Intl.Locale(locale ?? new Intl.DateTimeFormat().resolvedOptions().locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const info = l.getWeekInfo?.() ?? l.weekInfo;
    if (info && info.firstDay >= 1 && info.firstDay <= 7) return info.firstDay % 7;
    const region = l.region ?? REGION[l.language] ?? "";
    return SUNDAY.has(region) ? 0 : SATURDAY.has(region) ? 6 : 1;
  } catch {
    return 1;
  }
}
