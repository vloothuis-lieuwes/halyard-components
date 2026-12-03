import { display, outline, type Block, type Markup, type Page, type Submit } from "@sourcehaven/halyard";
import { describe, expect, it } from "vitest";
import {
  actionDrag,
  blockPeriod,
  blockProps,
  CATALOG,
  checkLens,
  columns,
  effectiveLens,
  encodeCardV1,
  markupProps,
  names,
  OPTIMISTIC_KINDS,
  optimisticSpan,
  period,
  T,
  typeClass,
} from "../src/vocab";
import { fixturePage, loadFixtures } from "./fixtures";

const fixtures = loadFixtures();

describe("fixtures", () => {
  it("are present", () => {
    expect(fixtures.length).toBeGreaterThan(0);
  });

  it.each(fixtures.map((f) => [f.file, f] as const))("%s: checkLens and outline", (_file, f) => {
    expect(checkLens(f.page)).toBe(f.check);
    expect(outline(f.page)).toBe(f.outline);
    const want = f.check === "ok" && f.page.lens ? f.page.lens : "";
    expect(effectiveLens(f.page).lens).toBe(want);
  });
});

describe("catalog", () => {
  it("lists the vocabulary types and caps", () => {
    expect(names).toContain(T.card);
    expect(CATALOG.kind(T.board)).toBe("lens");
    expect(CATALOG.kind(T.lane)).toBe("markup");
    expect(CATALOG.caps()).toEqual(expect.arrayContaining([T.board, T.card, T.depends]));
    expect(CATALOG.caps()).not.toContain(T.entry);
    expect(typeClass("card@1")).toBe("card");
  });
});

describe("props", () => {
  it("decodes block props by type", () => {
    const card: Block = {
      id: "c",
      type: "card@1",
      label: "C",
      props: encodeCardV1({ key: "T-1", tone: "done", badges: ["a"], fields: [{ field: "f", label: "L", value: "v" }], text: "" }),
    };
    const p = blockProps(card);
    expect(p).toMatchObject({ type: T.card, known: true, key: "T-1", tone: "done", badges: ["a"] });
    expect(p.fields).toMatchObject([{ label: "L", value: "v" }]);
    expect(blockProps({ ...card, props: { tone: "purple" } }).tone).toBe("neutral");
    expect(blockProps({ id: "e", type: "entry@1", label: "E", props: { text: "hi" } })).toMatchObject({ known: true, text: "hi" });
    expect(blockProps({ id: "x", type: "gantt@1", label: "X" }).known).toBe(false);
  });

  it("decodes markup props by kind", () => {
    const m: Markup = { id: "l", kind: "lane@1", label: "L", start: "a", end: "a", props: { tone: "active", count: 3 } };
    expect(markupProps(m)).toMatchObject({ type: T.lane, known: true, tone: "active", count: 3 });
    expect(markupProps({ ...m, props: {} }).count).toBe(-1);
    expect(markupProps({ ...m, kind: "section@1", props: {} }).known).toBe(true);
    expect(markupProps({ ...m, kind: "swim@1" }).known).toBe(false);
  });

  it("validates spans", () => {
    expect(period({ start: "2026-12-01", end: "2026-12-03", progress: 0.5 })).toEqual({
      start: "2026-12-01",
      end: "2026-12-03",
      progress: 0.5,
      dateOnly: true,
    });
    expect(period({ start: "2026-12-01", end: "2026-12-03", progress: -1 })?.progress).toBeNull();
    expect(period({ start: "2026-12-03", end: "2026-12-01", progress: -1 })).toBeNull();
    expect(period({ start: "2026-02-30", end: "2026-03-01", progress: -1 })).toBeNull();
    expect(period({ start: "2026-12-01", end: "2026-12-02", progress: 2 })).toBeNull();
    expect(period({ start: "2026-12-01T10:00:00Z", end: "2026-12-01T12:00:00+01:00", progress: -1 })?.dateOnly).toBe(false);
    const b: Block = { id: "x", type: "bar@1", label: "X", props: { span: { start: "x", end: "y" } } };
    expect(blockPeriod(b)).toBeNull();
  });

  it("reads columns and drag", () => {
    const p: Page = {
      halyard: "2.0",
      path: "/",
      title: "",
      position: "",
      blocks: [],
      props: { columns: [{ field: "a", label: "A" }] },
    };
    expect(columns(p)?.map((c) => c.field)).toEqual(["a"]);
    expect(columns({ ...p, props: {} })).toBeNull();
    const a = { id: "d", label: "", scope: { level: "gesture" as const } };
    expect(actionDrag({ ...a, props: { drag: { axis: "time" } } })?.mode).toBe("move");
    expect(actionDrag({ ...a, props: { drag: { mode: "spin" } } })).toBeNull();
  });

  it("falls back to the outline for an unknown or undrawn lens", () => {
    const f = fixtures.find((x) => x.file === "board.json")!;
    expect(effectiveLens(f.page).lens).toBe(T.board);
    expect(effectiveLens({ ...f.page, lens: "gantt@1" })).toEqual({ lens: "", problem: "" });
    expect(effectiveLens(f.page, () => false).lens).toBe("");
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
  const span = (p: Page | null, id = "B-2"): unknown => p?.blocks.find((b) => b.id === id)?.props?.["span"];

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
    delete page.blocks.find((b) => b.id === "B-2")!.props;
    expect(optimisticSpan(page, sub({ start: "2026-12-05" }))).toBeNull();
  });

  it("is the span kind for display", () => {
    const page = fixturePage("timeline.json");
    const s = [sub({ start: "2026-12-05", end: "2026-12-11" })];
    expect(span(display(page, s, { kinds: OPTIMISTIC_KINDS }))).toMatchObject({ start: "2026-12-05" });
    expect(span(display(page, s))).toMatchObject({ start: "2026-12-04" });
  });
});
