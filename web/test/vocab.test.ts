import { display, outline, type Block, type Page, type Submit } from "@sourcehaven/halyard";
import { describe, expect, it } from "vitest";
import {
  badges,
  blockSpan,
  checkLens,
  columns,
  count,
  dragFacet,
  effectiveLens,
  OPTIMISTIC_KINDS,
  optimisticSpan,
  parseSpan,
  tone,
} from "../src/vocab";
import { fixturePage } from "./fixtures";
import { loadFixtures } from "./fixtures";

const fixtures = loadFixtures();

describe("fixtures", () => {
  it("are present", () => {
    expect(fixtures.length).toBeGreaterThan(0);
  });

  it.each(fixtures.map((f) => [f.file, f] as const))("%s: checkLens and outline", (_file, f) => {
    expect(checkLens(f.page)).toBe(f.check);
    expect(outline(f.page)).toBe(f.outline);
    expect(effectiveLens(f.page).lens).toBe(f.check === "ok" ? f.page.lens : "list");
  });
});

describe("accessors", () => {
  it("reads tones, badges and counts defensively", () => {
    expect(tone({ tone: "done" })).toBe("done");
    expect(tone({ tone: "purple" })).toBe("neutral");
    expect(tone(undefined)).toBe("neutral");
    expect(badges({ badges: ["a", 3, "b"] })).toEqual(["a", "b"]);
    expect(count({ count: 4 })).toBe(4);
    expect(count({ count: -1 })).toBeNull();
    expect(count({ count: 1.5 })).toBeNull();
  });

  it("validates spans", () => {
    expect(parseSpan({ start: "2026-12-01", end: "2026-12-03", progress: 0.5 })).toEqual({
      start: "2026-12-01",
      end: "2026-12-03",
      progress: 0.5,
      dateOnly: true,
    });
    expect(parseSpan({ start: "2026-12-03", end: "2026-12-01" })).toBeNull();
    expect(parseSpan({ start: "2026-02-30", end: "2026-03-01" })).toBeNull();
    expect(parseSpan({ start: "2026-12-01", end: "2026-12-02", progress: 2 })).toBeNull();
    expect(parseSpan({ start: "2026-12-01T10:00:00Z", end: "2026-12-01T12:00:00+01:00" })?.dateOnly).toBe(false);
    const b: Block = { id: "x", type: "bar", facets: { span: { start: "x", end: "y" } } };
    expect(blockSpan(b)).toBeNull();
  });

  it("reads columns and drag facets", () => {
    const p: Page = { halyard: "1.0", path: "/", title: "", position: "", blocks: [], facets: { columns: [{ field: "a", label: "A" }] } };
    expect(columns(p)).toEqual([{ field: "a", label: "A" }]);
    expect(columns({ ...p, facets: { columns: [{ label: "A" }] } })).toBeNull();
    expect(dragFacet({ id: "d", label: "", scope: { level: "gesture" }, facets: { drag: { axis: "time" } } })?.mode).toBe("move");
    expect(dragFacet({ id: "d", label: "", scope: { level: "gesture" }, facets: { drag: { mode: "spin" } } })).toBeNull();
  });

  it("falls back to list for pages that do not use the vocabulary", () => {
    const f = fixtures.find((x) => x.file === "board.json")!;
    expect(effectiveLens({ ...f.page, uses: [] })).toEqual({ lens: "list", problem: "" });
    expect(effectiveLens({ ...f.page, uses: [{ name: "halyard-components", version: "2.0" }] }).lens).toBe("list");
    expect(effectiveLens({ ...f.page, lens: "gantt" }).lens).toBe("list");
  });
});

describe("optimistic span", () => {
  const sub = (values: Record<string, unknown> | undefined, subject = "B-2"): Submit => ({
    path: "/timeline",
    position: "p1",
    action: "reschedule",
    subject,
    ...(values ? { values } : {}),
  });
  const span = (p: Page | null, id = "B-2"): unknown => p?.blocks.find((b) => b.id === id)?.facets?.["span"];

  it.each([
    ["moves both ends and keeps progress", { start: "2026-12-06", end: "2026-12-12" }, { start: "2026-12-06", end: "2026-12-12", progress: 0.4 }],
    ["moves one end", { end: "2026-12-11" }, { start: "2026-12-04", end: "2026-12-11", progress: 0.4 }],
    ["ignores values that are not strings", { start: 5, end: "2026-12-11" }, { start: "2026-12-04", end: "2026-12-11", progress: 0.4 }],
    ["does not apply without start or end", { title: "x" }, null],
    ["does not apply to an invalid span", { start: "2026-12-20" }, null],
    ["does not apply to a bad date", { start: "2026-13-01" }, null],
    ["does not apply without values", undefined, null],
  ])("%s", (_name, values, want) => {
    const page = fixturePage("timeline.json");
    const out = optimisticSpan(page, sub(values));
    expect(out === null ? null : span(out)).toEqual(want);
    expect(page).toEqual(fixturePage("timeline.json"));
  });

  it("does not apply to a missing block or a block without a span", () => {
    const page = fixturePage("timeline.json");
    expect(optimisticSpan(page, sub({ start: "2026-12-05" }, "nope"))).toBeNull();
    delete page.blocks.find((b) => b.id === "B-2")!.facets;
    expect(optimisticSpan(page, sub({ start: "2026-12-05" }))).toBeNull();
  });

  it("is the span kind for display", () => {
    const page = fixturePage("timeline.json");
    expect(span(display(page, [sub({ start: "2026-12-05", end: "2026-12-11" })], OPTIMISTIC_KINDS))).toMatchObject({ start: "2026-12-05" });
    expect(span(display(page, [sub({ start: "2026-12-05", end: "2026-12-11" })]))).toMatchObject({ start: "2026-12-04" });
  });
});
