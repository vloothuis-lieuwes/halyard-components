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
  encodeRecordV1,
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
    expect(names).toContain(T.record);
    expect(CATALOG.kind(T.board)).toBe("lens");
    expect(CATALOG.kind(T.group)).toBe("markup");
    expect(CATALOG.caps()).toEqual(expect.arrayContaining([T.board, T.record, T.depends]));
    expect(CATALOG.caps()).not.toContain(T.entry);
    expect(typeClass("halyard-components.record@1")).toBe("record");
  });
});

describe("props", () => {
  it("decodes block props by type", () => {
    const card: Block = {
      id: "c",
      type: "halyard-components.record@1",
      label: "C",
      props: encodeRecordV1({ key: "T-1", fields: [{ field: "f", label: "L", value: "v", kind: "", raw: "", currency: "" }], text: "", fieldLinks: [], fieldTags: [], markers: [], href: "" }),
      decor: [
        { name: T.tone, props: { tone: "success" } },
        { name: T.looks, props: { looks: [{ key: "f", color: { slot: 4, of: 6 }, tone: "neutral" }] } },
      ],
    };
    const p = blockProps(card);
    expect(p).toMatchObject({ type: T.record, known: true, key: "T-1", tone: "success" });
    expect(p.fields).toMatchObject([{ label: "L", value: "v" }]);
    expect(p.looks).toEqual({ f: { slot: 4 } });
    // The first entry for a key counts, even when its swatch is out of range (slot 0).
    const looks = (list: unknown[]) => [{ name: T.looks, props: { looks: list } }];
    expect(blockProps({ ...card, decor: looks([{ key: "f", color: { slot: 20, of: 4 } }, { key: "f", tone: "danger" }]) }).looks).toEqual({ f: { slot: 0 } });
    expect(blockProps({ ...card, decor: [{ name: T.tone, props: { tone: "attention" } }] }).tone).toBe("neutral");
    expect(blockProps({ ...card, decor: [{ name: T.tone, props: { tone: "purple" } }] }).tone).toBe("neutral");
    // Only the first tone@1 counts; a tone prop on the record is ignored.
    expect(blockProps({ ...card, decor: [{ name: T.tone, props: { tone: "danger" } }, { name: T.tone, props: { tone: "info" } }] }).tone).toBe("danger");
    expect(blockProps({ ...card, decor: [], props: { tone: "danger" } }).tone).toBe("neutral");
    expect(blockProps({ id: "e", type: "halyard.entry@1", label: "E", props: { text: "hi" } })).toMatchObject({ known: true, text: "hi" });
    expect(blockProps({ id: "x", type: "halyard-components.gantt@1", label: "X" }).known).toBe(false);
  });

  it("decodes markup props by kind", () => {
    const m: Markup = { id: "l", kind: "halyard-components.group@1", label: "L", start: "a", end: "a", props: { count: 3, summary: "€ 4" }, decor: [{ name: T.tone, props: { tone: "active" } }] };
    expect(markupProps(m)).toMatchObject({ type: T.group, known: true, tone: "active", count: 3, summary: "€ 4" });
    expect(markupProps({ ...m, decor: [], props: { tone: "active" } }).tone).toBe("neutral");
    expect(markupProps({ ...m, props: {} }).count).toBe(-1);
    expect(markupProps({ ...m, kind: "halyard.section@1", props: {} }).known).toBe(true);
    expect(markupProps({ ...m, kind: "halyard-components.swim@1" }).known).toBe(false);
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
    const b: Block = { id: "x", type: "halyard-components.record@1", label: "X", props: { span: { start: "x", end: "y" } } };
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
    const a = { id: "d", kind: "open", label: "", scope: { level: "gesture" as const } };
    expect(actionDrag({ ...a, props: { drag: { axis: "time" } } })?.mode).toBe("move");
    expect(actionDrag({ ...a, props: { drag: { mode: "spin" } } })).toBeNull();
  });

  it("falls back to the outline for an unknown or undrawn lens", () => {
    const f = fixtures.find((x) => x.file === "board.json")!;
    expect(effectiveLens(f.page).lens).toBe(T.board);
    expect(effectiveLens({ ...f.page, lens: "halyard-components.gantt@1" })).toEqual({ lens: "", problem: "" });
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

  it("changes the span only, never the plan or markers", () => {
    const page = fixturePage("timeline.json");
    const b = page.blocks.find((x) => x.id === "B-2")!;
    const plan = { start: "2026-12-04", end: "2026-12-08" };
    const markers = [{ at: "2026-12-09", label: "Commit" }];
    b.props = { ...(b.props as object), plan, markers };
    const out = optimisticSpan(page, sub({ start: "2026-12-06", end: "2026-12-12" }))!;
    const props = out.blocks.find((x) => x.id === "B-2")!.props!;
    expect(props["plan"]).toEqual(plan);
    expect(props["markers"]).toEqual(markers);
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

describe("shape check of the rela lenses", () => {
  const b = (id: string, type: string, props: Record<string, unknown> = {}): Block => ({ id, type, label: id, props });
  const m = (id: string, kind: string, start: string, end: string, parent?: string): Markup => ({
    id,
    kind,
    label: id,
    start,
    end,
    ...(parent ? { parent } : {}),
  });
  const page = (lens: string, blocks: Block[], markup: Markup[] = [], props: Record<string, unknown> = {}): Page => ({
    halyard: "2.0",
    path: "/x",
    title: "x",
    position: "p1",
    lens,
    blocks,
    markup,
    props,
  });
  const bar = (id: string, start: string, end: string) => b(id, T.record, { span: { start, end } });
  const msg = (id: string) => b(id, T.message, { author: "Ann" });
  const metric = b("m", T.metric, { value: "5" });
  const cases: [string, Page, string][] = [
    [
      "nav",
      page(T.nav, [b("sw", T.places), b("who", T.presence), b("a", T.record), b("b", T.entry)], [m("p", T.group, "a", "a"), m("s", T.section, "b", "b")]),
      "ok",
    ],
    ["nav entry at root", page(T.nav, [b("a", T.record)]), "nav_shape"],
    ["nav switch after sections", page(T.nav, [b("a", T.record), b("sw", T.places)], [m("p", T.group, "a", "a")]), "nav_shape"],
    ["nav nested group indents", page(T.nav, [b("a", T.record)], [m("p", T.group, "a", "a"), m("q", T.group, "a", "a", "p")]), "ok"],
    [
      "nav too deep",
      page(T.nav, [b("a", T.record)], [m("p", T.group, "a", "a"), m("q1", T.group, "a", "a", "p"), m("q2", T.group, "a", "a", "q1"), m("q3", T.group, "a", "a", "q2"), m("q4", T.group, "a", "a", "q3")]),
      "nav_shape",
    ],
    ["nav metric in group", page(T.nav, [metric], [m("p", T.group, "m", "m")]), "nav_shape"],
    [
      "calendar",
      page(T.calendar, [bar("a", "2026-12-01", "2026-12-03"), bar("b", "2026-12-04T09:00:00Z", "2026-12-04T10:00:00Z"), b("c", T.entry)], [], {
        view: "month",
        anchor: "2026-12-01",
      }),
      "ok",
    ],
    ["calendar bad span", page(T.calendar, [bar("a", "2026-12-03", "2026-12-01")]), "calendar_shape"],
    ["calendar bad anchor", page(T.calendar, [], [], { anchor: "December" }), "calendar_shape"],
    ["calendar with markup", page(T.calendar, [bar("a", "2026-12-01", "2026-12-01")], [m("g", T.group, "a", "a")]), "calendar_shape"],
    [
      "dashboard",
      page(T.dashboard, [metric, b("c", T.chart), b("r", T.record), b("e", T.entry)], [m("t1", T.group, "m", "m"), m("t2", T.group, "c", "e")]),
      "ok",
    ],
    ["board lanes", page(T.board, [b("a", T.record), b("c", T.record)], [m("l1", T.group, "a", "a"), m("l2", T.group, "c", "c")]), "ok"],
    ["board swimlanes", page(T.board, [b("a", T.record)], [m("s", T.group, "a", "a"), m("l", T.group, "a", "a", "s")]), "ok"],
    [
      "board mix of lanes and swimlanes",
      page(T.board, [b("a", T.record), b("c", T.record)], [m("l1", T.group, "a", "a"), m("s", T.group, "c", "c"), m("l2", T.group, "c", "c", "s")]),
      "board_shape",
    ],
    [
      "board three levels",
      page(T.board, [b("a", T.record)], [m("s", T.group, "a", "a"), m("l", T.group, "a", "a", "s"), m("x", T.group, "a", "a", "l")]),
      "board_shape",
    ],
    ["board block at root", page(T.board, [b("a", T.record)]), "board_shape"],
    ["dashboard block outside tile", page(T.dashboard, [metric]), "dashboard_shape"],
    ["dashboard section", page(T.dashboard, [metric], [m("s", T.section, "m", "m")]), "dashboard_shape"],
    ["dashboard message in tile", page(T.dashboard, [msg("x")], [m("t", T.group, "x", "x")]), "dashboard_shape"],
    ["thread", page(T.thread, [msg("a"), msg("b"), b("c", T.entry)], [m("d", T.group, "b", "c")]), "ok"],
    ["thread steps first", page(T.thread, [b("s", T.steps), b("t", T.steps), msg("a"), msg("b")], [m("d", T.group, "b", "b")]), "ok"],
    ["thread steps after a message", page(T.thread, [msg("a"), b("s", T.steps)]), "thread_shape"],
    ["thread steps in a group", page(T.thread, [b("s", T.steps), msg("a")], [m("d", T.group, "s", "a")]), "thread_shape"],
    ["thread row", page(T.thread, [b("a", T.record)]), "thread_shape"],
    ["board lead", page(T.board, [b("x", T.text), b("s", T.steps), b("w", T.presence), b("a", T.record)], [m("l", T.group, "a", "a")]), "ok"],
    ["board text after the body", page(T.board, [b("a", T.record), b("x", T.text)], [m("l", T.group, "a", "a")]), "board_shape"],
    ["board metric in the lead", page(T.board, [metric, b("a", T.record)], [m("l", T.group, "a", "a")]), "board_shape"],
    ["table lead", page(T.table, [b("x", T.text), b("a", T.record)], [], { columns: [{ field: "f", label: "F" }] }), "ok"],
    ["timeline lead", page(T.timeline, [b("p", T.places), bar("a", "2026-12-01", "2026-12-02")]), "ok"],
    ["item record after the lead", { ...page(T.item, [b("x", T.text), b("a", T.record)]), subject: "a" }, "ok"],
    ["item text only", { ...page(T.item, [b("x", T.text)]), subject: "x" }, "ok"],
    ["item message first", { ...page(T.item, [msg("m"), b("a", T.record)]), subject: "x" }, "ok"],
    ["item no subject", page(T.item, [b("a", T.record)]), "item_shape"],
    ["dashboard lead", page(T.dashboard, [b("x", T.text), metric], [m("g", T.group, "m", "m")]), "ok"],
    ["thread text first", page(T.thread, [b("x", T.text), msg("a")]), "ok"],
    ["thread nested group", page(T.thread, [msg("a")], [m("d", T.group, "a", "a"), m("e", T.group, "a", "a", "d")]), "thread_shape"],
  ];
  it.each(cases)("%s", (_name, p, want) => {
    expect(checkLens(p)).toBe(want);
  });
});

describe("tabbed pages", () => {
  const tabbed = (inner: object[]) => ({
    halyard: "2.0", lens: "halyard-components.board@1",
    blocks: [{ id: "c1", type: "halyard-components.record@1", label: "One" }, { id: "c2", type: "halyard-components.record@1", label: "Two" }],
    markup: inner,
  });
  it("checks each tab's children with the lens", () => {
    const page = tabbed([
      { id: "t1", kind: "halyard-components.tab@1", start: "c1", end: "c1", label: "A" },
      { id: "l1", kind: "halyard-components.group@1", axis: "column", start: "c1", end: "c1", label: "Todo", parent: "t1" },
      { id: "t2", kind: "halyard-components.tab@1", start: "c2", end: "c2", label: "B" },
      { id: "l2", kind: "halyard-components.group@1", axis: "column", start: "c2", end: "c2", label: "Done", parent: "t2" },
    ]);
    expect(checkLens(page as never)).toBe("ok");
  });
  it("fails when a tab breaks the lens shape", () => {
    const page = tabbed([
      { id: "t1", kind: "halyard-components.tab@1", start: "c1", end: "c2", label: "A" },
    ]);
    expect(checkLens(page as never)).toBe("board_shape");
  });
  it("skips empty closed tabs", () => {
    const item = (blocks: object[], markup: object[]) => ({ halyard: "2.0", lens: "halyard-components.item@1", subject: "T-1", blocks, markup });
    const filled = item([{ id: "h", type: "halyard-components.record@1", label: "Fix login" }], [
      { id: "t1", kind: "halyard-components.tab@1", start: "h", end: "h", label: "Overview" },
      { id: "t2", kind: "halyard-components.tab@1", label: "History" },
    ]);
    expect(checkLens(filled as never)).toBe("ok");
    const empty = item([], [
      { id: "t1", kind: "halyard-components.tab@1", label: "Overview" },
      { id: "t2", kind: "halyard-components.tab@1", label: "History" },
    ]);
    expect(checkLens(empty as never)).toBe("ok");
  });
});
