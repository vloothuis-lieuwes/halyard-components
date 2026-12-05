import { parseRaw } from "@sourcehaven/halyard";

/** Returns up to two initials of a name. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = [...parts[0]!][0] ?? "";
  const last = parts.length > 1 ? ([...parts[parts.length - 1]!][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Formats an ISO date-time in the user's time zone, or returns it as is when it does not parse. */
export function formatAt(at: string, now: Date = new Date()): string {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return at;
  const d = new Date(t);
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return time;
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
  return `${d.toLocaleDateString(undefined, opts)} ${time}`;
}

/**
 * The text of a field (spec 17): an `instant` as a medium date and a short
 * time in the user's time zone and locale, else the server's `value`. A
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
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(t);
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
};

/** Returns the glyph of a vocabulary icon name, or "" for an unknown name. */
export function glyph(name: string): string {
  return Object.prototype.hasOwnProperty.call(ICON_MAP, name) ? ICON_MAP[name]! : "";
}

/**
 * The SPA tag pair a vocabulary palette colour name draws with: the SPA has
 * eight; orange takes amber as in the SPA, indigo takes blue, violet takes
 * purple, pink takes red. An unknown name reads as grey.
 */
export function tagOf(name: string | null | undefined): string {
  const TAG: Record<string, string> = {
    gray: "grey", red: "red", orange: "amber", amber: "amber", yellow: "yellow", green: "green",
    teal: "teal", blue: "blue", indigo: "blue", violet: "purple", purple: "purple", pink: "red",
  };
  return (name && Object.prototype.hasOwnProperty.call(TAG, name) ? TAG[name] : undefined) ?? "grey";
}

/** The class that paints an item with a palette colour, or "" when it has none. */
export function colorClass(name: string | null | undefined): string {
  return name ? `hy-color--${tagOf(name)}` : "";
}
