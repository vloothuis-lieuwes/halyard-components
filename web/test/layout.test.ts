import { describe, expect, it } from "vitest";
import { classOf, countFor, gridColumns, isAxis, resolveClass, slots, splitSideBySide } from "../src/layout";

describe("size classes (vocabulary 16)", () => {
  it("takes the class from the area width", () => {
    expect([359, 360, 599, 600, 839, 840, 1199, 1200, 6000].map((w) => classOf(w))).toEqual([
      "slim", "compact", "compact", "medium", "medium", "expanded", "expanded", "wide", "wide",
    ]);
    expect([44, 45, 75, 105, 150].map((w) => classOf(w, "columns"))).toEqual(["slim", "compact", "medium", "expanded", "wide"]);
  });

  it("falls back mobile first", () => {
    const cols = { compact: 1, expanded: 3 };
    expect(["slim", "compact", "medium", "expanded", "wide"].map((c) => countFor(cols, c as never))).toEqual([1, 1, 1, 3, 3]);
    expect(countFor({ medium: 2 }, "slim")).toBe(2);
  });

  it("takes a plain value for every class, ignores unknown names and bad values", () => {
    expect(countFor(4, "slim")).toBe(4);
    expect(countFor({ huge: 9, compact: 1000000, slim: 2 }, "wide")).toBe(2);
    expect(countFor(1e308, "wide")).toBe(1);
    expect(countFor({ wide: 0 }, "wide")).toBe(1);
    expect(countFor("3", "wide")).toBe(1);
    expect(countFor(null, "wide")).toBe(1);
    expect(resolveClass({ slim: "column", medium: "row" }, "compact", isAxis)).toBe("column");
    expect(resolveClass({ slim: "column", medium: "row" }, "wide", isAxis)).toBe("row");
    expect(resolveClass("diagonal", "wide", isAxis)).toBeUndefined();
  });

  it("drops a grid to the columns that fit", () => {
    expect(gridColumns({ compact: 1, expanded: 3 }, 1050)).toBe(3);
    expect(gridColumns({ slim: 1, compact: 2 }, 350)).toBe(1);
    expect(gridColumns(12, 900)).toBe(5);
    expect(gridColumns(3, 30, "columns")).toBe(1);
  });

  it("stacks a split below expanded", () => {
    expect(splitSideBySide(1400)).toBe(true);
    expect(splitSideBySide(720)).toBe(false);
  });

  it("shares a row by weight, from the parent's width only", () => {
    expect(slots(1400, [3, 1])).toEqual([1050, 350]);
    expect(slots(100, [1, 1, 1])).toEqual([33, 33, 34]);
    expect(slots(100, [0, 1e9])).toEqual([50, 50]);
  });
});
