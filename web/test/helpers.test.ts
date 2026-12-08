import { afterEach, describe, expect, it, vi } from "vitest";
import { anchorOf, shiftIso, viewDays } from "../src/calendar";
import { categories, niceMax, sankey } from "../src/chart";
import { fieldText } from "../src/format";

describe("calendar helpers", () => {
  it("computes periods and shifts spans in their own form", () => {
    expect(viewDays("month", "2026-12-15")).toHaveLength(35);
    expect(viewDays("week", "2026-12-03")[0]).toBe("2026-11-30");
    expect(shiftIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftIso("2026-12-14T09:30:00+01:00", 1, 30 * 60_000)).toBe("2026-12-15T10:00:00+01:00");
    expect(anchorOf("/c?view=month&anchor=2027-01-01")).toBe("2027-01-01");
  });
});

describe("chart helpers", () => {
  it("keeps categories in first-seen order and rounds the axis maximum", () => {
    expect(categories([{ label: "a", tone: "neutral", points: [{ x: "b", y: 1 }, { x: "a", y: 2 }] }])).toEqual(["b", "a"]);
    expect(niceMax(37)).toEqual({ max: 40, step: 10 });
  });

  it("lays out a sankey by longest path and drops cycles and bad edges", () => {
    const n = (id: string) => ({ id, label: id, tone: "neutral" as const, color: { slot: 0, of: 0 } });
    const out = sankey(
      [n("a"), n("b"), n("c")],
      [
        { from: "a", to: "b", value: 3 },
        { from: "b", to: "c", value: 2 },
        { from: "c", to: "a", value: 1 },
        { from: "a", to: "x", value: 1 },
        { from: "a", to: "c", value: 0 },
      ],
      300,
      100,
    );
    expect(out.edges.map((e) => `${e.from}${e.to}`)).toEqual(["ab", "bc"]);
    expect(out.nodes.map((x) => x.col)).toEqual([0, 1, 2]);
  });
});

describe("fieldText", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  const local = (ms: number, timeZone: string) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone }).format(ms);

  it("formats an instant in the user's time zone", () => {
    process.env.TZ = "Europe/Amsterdam";
    const at = Date.UTC(2026, 11, 5, 21, 48, 32);
    expect(fieldText({ value: "Dec 5, 2026, 9:48 PM UTC", kind: "instant", raw: "2026-12-05T21:48:32.597498123Z" })).toBe(local(at, "Europe/Amsterdam"));
    expect(fieldText({ value: "x", kind: "instant", raw: "2026-12-05T23:48:32+02:00" })).toBe(local(at, "Europe/Amsterdam"));
    process.env.TZ = "America/New_York";
    expect(fieldText({ value: "x", kind: "instant", raw: "2026-12-05T21:48:32Z" })).toBe(local(at, "America/New_York"));
  });

  it("keeps the server's text for other kinds and malformed raw values", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(fieldText({ value: "Dec 5, 2026", kind: "date", raw: "2026-12-05" })).toBe("Dec 5, 2026");
    expect(fieldText({ value: "plain" })).toBe("plain");
    expect(fieldText({ value: "kept", kind: "instant", raw: "" })).toBe("kept");
    expect(fieldText({ value: "kept", kind: "instant", raw: "2026-12-05T21:48:32" })).toBe("kept");
    expect(fieldText({ value: "kept", kind: "instant", raw: "2026-02-30T10:00:00Z" })).toBe("kept");
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
