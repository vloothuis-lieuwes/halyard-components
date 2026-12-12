import { describe, expect, it } from "vitest";
import { datePattern, firstDayOfWeek, formatDay, isoOf, MAX_DATE_TEXT, parseDay, patternHint, plusDays, plusMonths, todayIn, weekday } from "../src/dates";

describe("date patterns per language", () => {
  it("reads order and separator from Intl", () => {
    expect(datePattern("nl")).toEqual({ order: ["d", "m", "y"], sep: "-" });
    expect(datePattern("en-US")).toEqual({ order: ["m", "d", "y"], sep: "/" });
    expect(datePattern("en-GB")).toEqual({ order: ["d", "m", "y"], sep: "/" });
    expect(datePattern("de")).toEqual({ order: ["d", "m", "y"], sep: "." });
  });

  it("reads back what it writes in many languages", () => {
    for (const l of ["nl", "en", "en-US", "en-GB", "de", "fr", "hu", "ko", "ja", "zh", "ar", "fa", "he", "sv", "fi", "pl", "tr", "xx-invalid"]) {
      const p = datePattern(l);
      for (const d of ["2026-12-24", "0050-01-02", "9999-12-31"]) expect(parseDay(formatDay(d, p), p), `${l} ${d}`).toBe(d);
    }
  });

  it("writes a placeholder in the language's letters", () => {
    expect(patternHint("nl")).toBe("dd-mm-jjjj");
    expect(patternHint("en-GB")).toBe("dd/mm/yyyy");
    expect(patternHint("en-US")).toBe("mm/dd/yyyy");
  });

  it("formats a day", () => {
    expect(formatDay("2026-12-12", datePattern("nl"))).toBe("12-12-2026");
    expect(formatDay("2026-03-04", datePattern("en-US"))).toBe("03/04/2026");
    expect(formatDay("not a day", datePattern("nl"))).toBe("not a day");
  });
});

describe("parsing what the user typed", () => {
  const nl = datePattern("nl");
  const us = datePattern("en-US");

  it("reads the language's order with any separator", () => {
    expect(parseDay("12-12-2026", nl)).toBe("2026-12-12");
    expect(parseDay("4-3-2026", nl)).toBe("2026-03-04");
    expect(parseDay("4.3.2026", nl)).toBe("2026-03-04");
    expect(parseDay(" 4/3/2026 ", nl)).toBe("2026-03-04");
    expect(parseDay("3/4/2026", us)).toBe("2026-03-04");
  });

  it("reads ISO in any language", () => {
    expect(parseDay("2026-03-04", nl)).toBe("2026-03-04");
    expect(parseDay("2026-03-04", us)).toBe("2026-03-04");
  });

  it("gives empty for empty text and null for a non-date", () => {
    expect(parseDay("   ", nl)).toBe("");
    for (const s of ["31-02-2026", "29-02-2025", "12-13-2026", "0-1-2026", "1-1-26", "1-1-0000", "aa-bb-cccc", "2026-02-30", "1-1-2026-1"]) {
      expect(parseDay(s, nl), s).toBeNull();
    }
    expect(parseDay("29-02-2024", nl)).toBe("2024-02-29");
    expect(parseDay("24122026", nl)).toBe("2026-12-24");
    expect(parseDay("12242026", us)).toBe("2026-12-24");
    expect(parseDay("31022026", nl)).toBeNull();
  });

  it("does not read long text, and stays fast on hostile text", () => {
    expect(parseDay("1".repeat(MAX_DATE_TEXT + 1), nl)).toBeNull();
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) parseDay(`${"1-".repeat(15)}x`, nl);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe("calendar arithmetic", () => {
  it("checks real dates", () => {
    expect(isoOf(2026, 2, 28)).toBe("2026-02-28");
    expect(isoOf(2026, 2, 29)).toBeNull();
    expect(isoOf(10000, 1, 1)).toBeNull();
    expect(isoOf(50, 1, 1)).toBe("0050-01-01");
  });

  it("moves by days and months", () => {
    expect(plusDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(plusDays("2026-03-29", -1)).toBe("2026-03-28");
    expect(plusMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(plusMonths("2026-01-15", -13)).toBe("2024-12-15");
    expect(plusMonths("9999-12-01", 1)).toBe("9999-12-31");
    expect(plusDays("0001-01-01", -1)).toBe("0001-01-01");
    expect(plusDays("9999-12-31", 1)).toBe("9999-12-31");
    expect(plusDays("9999-12-28", 7)).toBe("9999-12-31");
    expect(plusMonths("0001-01-15", -1)).toBe("0001-01-01");
  });

  it("knows weekdays and week starts", () => {
    expect(weekday("2026-12-10")).toBe(4);
    expect(firstDayOfWeek("nl")).toBe(1);
    expect(firstDayOfWeek("en-US")).toBe(0);
    expect(firstDayOfWeek("pt-BR")).toBe(0);
    expect(firstDayOfWeek("he")).toBe(0);
    expect(firstDayOfWeek("xx-invalid-tag-!")).toBe(1);
  });

  it("finds today in a time zone", () => {
    const now = new Date(Date.UTC(2026, 11, 10, 23, 30));
    expect(todayIn("Europe/Amsterdam", now)).toBe("2026-12-11");
    expect(todayIn("America/New_York", now)).toBe("2026-12-10");
  });
});
