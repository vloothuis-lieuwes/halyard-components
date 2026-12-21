import { slotToken } from "./palette";
import { parseRaw } from "@sourcehaven/halyard";
import { intlLocale, intlTimeZone } from "./i18n";

/** Returns up to two initials of a name. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = [...parts[0]!][0] ?? "";
  const last = parts.length > 1 ? ([...parts[parts.length - 1]!][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Formats an ISO date-time in the shell's time zone and language, or returns it as is when it does not parse. */
export function formatAt(at: string, now: Date = new Date(), includeDate = false): string {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return at;
  const d = new Date(t);
  const timeZone = intlTimeZone();
  // The calendar day in the shell's time zone, as YYYY-MM-DD.
  const day = (x: Date): string => x.toLocaleDateString("en-CA", { timeZone });
  const time = d.toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit", timeZone });
  if (!includeDate && day(d) === day(now)) return time;
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone };
  if (day(d).slice(0, 4) !== day(now).slice(0, 4)) opts.year = "numeric";
  return `${d.toLocaleDateString(intlLocale(), opts)} ${time}`;
}

/**
 * The text of a field (spec 17): an `instant` as a medium date and a short
 * time in the shell's time zone and language, else the server's `value`. A
 * malformed raw value shows `value` and is reported.
 */
export function fieldText(f: { value: string; kind?: string; raw?: string }): string {
  if (f.kind !== "instant" || !f.raw) return f.value;
  const r = parseRaw(f.kind, f.raw);
  if (r === "malformed") console.warn(`halyard-components: malformed instant ${JSON.stringify(f.raw)}`);
  if (r === null || r === "malformed") return f.value;
  // Date.parse reads milliseconds only; more digits are cut, not rounded.
  const t = Date.parse(r.raw.replace(/(\.\d{3})\d+/, "$1"));
  if (Number.isNaN(t)) return f.value;
  return new Intl.DateTimeFormat(intlLocale(), { dateStyle: "medium", timeStyle: "short", timeZone: intlTimeZone() }).format(t);
}

/** The text of a field that may be missing: "" when it is. */
export function textOf(f: { value: string; kind?: string; raw?: string } | undefined): string {
  return f ? fieldText(f) : "";
}

/** Removes control characters from a log line, keeping tabs (vocabulary 11.6). */
export function cleanLine(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, "");
}

/** The vocabulary icon names (vocabulary 10) mapped to glyphs of the icon set. */
export const ICON_MAP: Record<string, string> = {
  archive: "archive",
  bell: "bell",
  board: "kanban",
  bug: "bug",
  calendar: "calendar",
  chart: "chart-bar",
  clock: "clock",
  dashboard: "dashboard",
  document: "document",
  flow: "workflow",
  folder: "folder",
  home: "dashboard",
  inbox: "inbox",
  link: "link",
  list: "list",
  lock: "lock",
  plus: "plus",
  search: "search",
  settings: "settings",
  star: "star",
  table: "table",
  tag: "tag",
  timeline: "gantt",
  trash: "trash-2",
  user: "user",
  users: "users",
  version: "layers",
};

/** Returns the glyph of a vocabulary icon name, or "" for an unknown name. */
export function glyph(name: string): string {
  return Object.prototype.hasOwnProperty.call(ICON_MAP, name) ? ICON_MAP[name]! : "";
}

/**
 * The classes that paint an item, such as a bar or a calendar event, with
 * slot (vocabulary 2.1), or "" when it has none. `hy-slotted` takes the
 * slot's colours from the `hyc-s<slot>` token.
 */
export function colorClass(slot: number | null | undefined): string {
  return slot === null || slot === undefined ? "" : `hy-slotted ${slotToken(slot)}`;
}
