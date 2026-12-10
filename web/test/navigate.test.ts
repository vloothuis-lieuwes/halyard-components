import { tree, type Page } from "@sourcehaven/halyard";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { afterEach, describe, expect, it } from "vitest";
import { buildNav, changeRuns, currentEntry, keepChange, MAX_CHANGES, MAX_ENTRIES, MAX_HUNKS, navigateOf } from "../src/navigate";
import type { ItemElement } from "../src/item";
import { fixturePage } from "./fixtures";
import { clickText, FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const text = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const first = (tabs: unknown[]) => (tabs[0] ?? null) as never;

type N = { markup?: { id: string; kind: string; label?: string; props?: unknown }; block?: { id: string; type: string; props?: unknown }; children: N[] };
const mk = (kind: string, id: string, label: string, ...children: N[]): N => ({ markup: { id, kind: `halyard${kind}`, label, props: {} }, children });
const diff = (id: string, ...ops: string[]): N => {
  const hunks = [];
  for (let i = 0; i + 1 < ops.length; i += 2) hunks.push({ op: ops[i], text: ops[i + 1] });
  return { block: { id, type: "halyard-components.diff@1", props: { hunks } }, children: [] };
};

describe("counting", () => {
  it("reads navigate on item pages only", () => {
    expect(navigateOf({ lens: "halyard-components.item@1", props: { navigate: ["changes", "outline"] } })).toEqual({ contents: false, changes: true });
    expect(navigateOf({ lens: "halyard-components.table@1", props: { navigate: ["changes"] } })).toEqual({ contents: false, changes: false });
    // A value of the wrong type offers nothing.
    expect(navigateOf({ lens: "halyard-components.item@1", props: { navigate: "contents" } })).toEqual({ contents: false, changes: false });
    expect(navigateOf({ lens: "halyard-components.item@1", props: { navigate: [1, null, { contents: true }] } })).toEqual({ contents: false, changes: false });
  });

  it("counts the review fixture", () => {
    const m = buildNav(tree(fixturePage("item-review.json")), first);
    expect(m.entries.map((e) => `${e.level}${e.changed ? "*" : ""} ${e.label}`)).toEqual([
      "0* Basic details",
      "1* Name of the processing",
      "1* Purpose",
      "0 Legal basis",
      "0* Retention",
      "0* Security",
      "1* Measures",
      "0* Recipients",
      "1* Internal",
      "0 Notes",
    ]);
    expect(m.changes.map((c) => `${c.block} ${c.section}`)).toEqual([
      "d:name Name of the processing",
      "d:purpose Purpose",
      "d:purpose Purpose",
      "d:retention Retention",
      "d:retention Retention",
      "d:retention Retention",
      "d:sec Measures",
      "d:int Internal",
      "d:leads Team leads",
    ]);
    expect(m.changes[4]).toMatchObject({ index: 1, nth: 1, key: m.changes[3]!.key });
    expect(m.changes[0]!.text).toBe("support");
  });

  it("skips blank labels, forms, layout and closed tabs; counts groups", () => {
    const root: N = {
      children: [
        mk(".section@1", "blank", "  ", diff("d0", "equal", "a", "delete", "b", "insert", "c", "equal", "d", "insert", "e")),
        mk("-components.stack@1", "layout", "", mk("-components.group@1", "p", "Part", diff("d1", "equal", "same"))),
        mk("-components.group@1", "g", "Group"),
        mk(".form@1", "f", "Form"),
        mk("-components.tab@1", "ta", "A", mk(".section@1", "sa", "In A", diff("da", "insert", "x"))),
        mk("-components.tab@1", "tb", "B", mk(".section@1", "sb", "In B", diff("db", "delete", "y"))),
      ],
    };
    const m = buildNav(root as never, (tabs) => tabs[1] as never);
    expect(m.entries.map((e) => [e.id, e.level, e.changed])).toEqual([
      ["p", 0, false],
      ["g", 0, false],
      ["sb", 0, true],
    ]);
    expect(m.changes.map((c) => c.block)).toEqual(["d0", "d0", "db"]);
    expect(changeRuns([{ op: "delete", text: "a" }, { op: "equal", text: "" }, { op: "insert", text: "b" }])).toEqual([[0, 2]]);
  });

  it("skips asides and all they hold, and counts their changes", () => {
    const root: N = {
      children: [
        mk("-components.aside@1", "side", "Status", diff("d1", "insert", "x")),
        mk("-components.aside@1", "bad", "", mk(".section@1", "inner", "Inner", diff("d2", "delete", "y"))),
        mk(".section@1", "s", "Body"),
      ],
    };
    const m = buildNav(root as never, first);
    expect(m.entries.map((e) => e.id)).toEqual(["s"]);
    expect(m.changes.map((c) => c.block)).toEqual(["d1", "d2"]);
  });

  it("caps entries and changes and reports a cut diff", () => {
    const ops: string[] = [];
    for (let i = 0; i < MAX_HUNKS + 10; i++) ops.push("insert", "x", "equal", "y");
    const many = Array.from({ length: MAX_ENTRIES + 3 }, () => mk(".section@1", "s", "S"));
    const m = buildNav({ children: [...many, diff("big", ...ops)] } as never, first);
    expect(m.entries).toHaveLength(MAX_ENTRIES);
    expect(m.entriesCut).toBe(true);
    expect(m.incomplete).toBe(true);
    expect(m.changes).toHaveLength(MAX_HUNKS / 2);
    const full = ops.slice(0, MAX_HUNKS * 2);
    const n = buildNav({ children: [diff("a", ...full), diff("b", ...full), diff("c", ...full)] } as never, first);
    expect(n.changes).toHaveLength(MAX_CHANGES);
    expect(n.changesCut).toBe(true);
  });

  it("counts a page at every hunk limit in bounded time", () => {
    const ops: string[] = [];
    for (let i = 0; i < MAX_HUNKS / 2; i++) ops.push("insert", "\u2028x<b>", "equal", " ");
    const kids = Array.from({ length: 300 }, () => mk(".section@1", "s", "S", mk("-components.group@1", "p", "P", diff("d", ...ops))));
    const start = performance.now();
    const m = buildNav({ children: kids } as never, first);
    expect(performance.now() - start).toBeLessThan(5000);
    expect(m.entries).toHaveLength(MAX_ENTRIES);
    expect(m.changes).toHaveLength(MAX_CHANGES);
    expect(m.changes[0]!.text).toBe("x<b>");
  });

  it("keeps the current change by block, text and position among equal texts", () => {
    const before = buildNav({ children: [diff("d", "delete", "30", "insert", "90", "equal", " and ", "delete", "30", "insert", "90")] } as never, first);
    const cur = before.changes[1]!;
    const after = buildNav({ children: [diff("d", "insert", "new", "equal", " ", "delete", "30", "insert", "90", "equal", " and ", "delete", "30", "insert", "90")] } as never, first);
    expect(keepChange(cur, after.changes)).toBe(2);
    const gone = buildNav({ children: [diff("d", "delete", "30", "insert", "90")] } as never, first);
    expect(keepChange(cur, gone.changes)).toBe(-1);
    const other = buildNav({ children: [diff("e", "delete", "30", "insert", "90", "equal", " ", "delete", "30", "insert", "90")] } as never, first);
    expect(keepChange(cur, other.changes)).toBe(-1);
  });
});

describe("the current entry", () => {
  const heads = (...tops: (number | null)[]) => tops.map((top, i) => ({ id: `e${i}`, top }));
  const at = (h: ReturnType<typeof heads>, more: Partial<Parameters<typeof currentEntry>[0]> = {}) =>
    currentEntry({ heads: h, top: 0, bottom: 900, left: 5000, chosen: "", ...more });

  it("is the last entry whose heading is above a line a third down the view", () => {
    expect(at(heads(155, 195, 679))).toBe("e1");
    expect(at(heads(-500, -20, 299, 301))).toBe("e2");
    expect(at(heads(100, 250, 330), { top: 100, bottom: 700 })).toBe("e1");
  });

  it("is the first entry before any heading is above the line, and none without headings", () => {
    expect(at(heads(400, 800))).toBe("e0");
    expect(at(heads(null, 400))).toBe("e1");
    expect(at(heads(null, null))).toBe("");
    expect(at([])).toBe("");
  });

  it("skips entries whose heading is not drawn", () => {
    expect(at(heads(-100, null, 500))).toBe("e0");
  });

  it("moves the line to the bottom over the last screenful, so the last heading is current at the end", () => {
    const h = heads(-100, 100, 500, 700);
    expect(at(h, { left: 900 })).toBe("e1");
    expect(at(h, { left: 450 })).toBe("e2");
    expect(at(h, { left: 0 })).toBe("e3");
    // A page that cannot scroll keeps the line a third down.
    expect(at(h, { left: null })).toBe("e1");
  });

  it("keeps a chosen entry while its heading is in view", () => {
    expect(at(heads(-100, 100, 200), { chosen: "e0" })).toBe("e2");
    expect(at(heads(-100, 100, 200), { chosen: "e1" })).toBe("e1");
    expect(at(heads(-100, 100, 600), { left: 0, chosen: "e1" })).toBe("e1");
    // A heading stuck just under the top still counts as in view.
    expect(at(heads(-100, -3, 200), { chosen: "e1" })).toBe("e1");
    expect(at(heads(-100, 100, 200), { chosen: "gone" })).toBe("e2");
  });
});

/** Waits for the debounced recount. */
const recount = async (app: HalyardAppElement): Promise<void> => {
  await new Promise((r) => setTimeout(r, 300));
  await settle(app);
};
const status = (app: HalyardAppElement) => text(app.querySelector(".hyc-nav-status"));

describe("the aids on the web", () => {
  it("steps through the changes, marks one element per change and announces n of m", async () => {
    const { app } = await mount(fixturePage("item-review.json"));
    await recount(app);
    expect(status(app)).toBe("9 changes");
    const next = app.querySelector<HTMLButtonElement>('[data-hyc-step="next"]')!;
    const prev = app.querySelector<HTMLButtonElement>('[data-hyc-step="previous"]')!;
    expect(app.querySelectorAll('[data-hy-block="d:retention"] [data-hyc-change]')).toHaveLength(3);
    next.click();
    await recount(app);
    expect(status(app)).toBe("Change 1 of 9");
    expect(text(app.querySelector(".hyc-change--current"))).toBe("servicesupport");
    expect(text(app.querySelector(".hyc-nav-bar [aria-live]"))).toBe("Change 1 of 9");
    expect(prev.disabled).toBe(true);
    next.click();
    await recount(app);
    // A Markdown diff keeps its own diff; the block that holds the change is marked.
    const cur = app.querySelector(".hyc-change--current")!;
    expect(cur.closest('[data-hy-block="d:purpose"]')).not.toBeNull();
    expect(text(cur)).toContain("staff");
    // The list moves to a change in a collapsed part and opens it.
    app.querySelector<HTMLButtonElement>('[data-hyc-open="list"]')!.click();
    await settle(app);
    const items = app.querySelectorAll<HTMLButtonElement>(".hyc-nav-changelist button");
    expect(items).toHaveLength(9);
    expect(text(items[6]!.querySelector(".hyc-nav-section"))).toBe("Measures");
    expect(text(items[6]!.querySelector(".hyc-nav-text"))).toBe("two-factor sign-in,");
    items[6]!.click();
    await recount(app);
    expect(status(app)).toBe("Change 7 of 9");
    expect(app.querySelector('[data-hy-section="p:measures"]')!.classList).not.toContain("hy-closed");
    expect(app.querySelector('[data-hy-block="d:sec"] .hyc-change--current')).not.toBeNull();
  });

  it("keeps the current change after a frame, and clears it when it is gone", async () => {
    const page = fixturePage("item-review.json");
    const server = new FakeServer();
    const { app } = await mount(page, server);
    await recount(app);
    for (let i = 0; i < 5; i++) {
      app.querySelector<HTMLButtonElement>('[data-hyc-step="next"]')!.click();
      await recount(app);
    }
    expect(status(app)).toBe("Change 5 of 9");
    const scroll = window.scrollY;
    // A new change before it: still current, now 6 of 10, and the view stays.
    const edit = (id: string, hunks: unknown[]): Page => ({ ...page, blocks: page.blocks.map((b) => (b.id === id ? { ...b, props: { ...b.props, hunks } } : b)) });
    const p2 = edit("d:name", [{ op: "insert", text: "New " }, { op: "equal", text: "x " }, { op: "delete", text: "y" }]);
    server.pages[page.path] = p2;
    clickText(app, "button", "Approve version 3");
    await recount(app);
    expect(status(app)).toBe("Change 6 of 10");
    expect(window.scrollY).toBe(scroll);
    expect(app.querySelector('[data-hy-block="d:retention"] [data-hyc-change="1"]')!.classList).toContain("hyc-change--current");
    server.pages[page.path] = { ...p2, blocks: edit("d:retention", [{ op: "delete", text: "30" }, { op: "insert", text: "90" }]).blocks.map((b) => (b.id === "d:name" ? p2.blocks.find((x) => x.id === "d:name")! : b)) };
    clickText(app, "button", "Approve version 3");
    await recount(app);
    expect(status(app)).toBe("8 changes");
    expect(app.querySelector(".hyc-change--current")).toBeNull();
  });

  it("lists the contents in a popover when narrow and moves focus to the heading", async () => {
    const { app } = await mount(fixturePage("item-review.json"));
    await recount(app);
    const open = app.querySelector<HTMLButtonElement>('[data-hyc-open="contents"]')!;
    expect(open.getAttribute("aria-expanded")).toBe("false");
    open.click();
    await settle(app);
    const entries = [...app.querySelectorAll<HTMLButtonElement>(".hyc-nav-popover .hyc-nav-entry")];
    expect(entries.map(text)).toEqual([
      "Basic details, changed",
      "Name of the processing, changed",
      "Purpose, changed",
      "Legal basis",
      "Retention, changed",
      "Security, changed",
      "Measures, changed",
      "Recipients, changed",
      "Internal, changed",
      "Notes",
    ]);
    expect(entries[0]!.querySelector("strong")).not.toBeNull();
    expect(entries[3]!.querySelector("strong")).toBeNull();
    entries[6]!.click();
    await settle(app);
    expect(app.querySelector(".hyc-nav-popover")).toBeNull();
    const head = app.querySelector('[data-hy-section="p:measures"] .hy-fold');
    expect(document.activeElement).toBe(head);
    expect(head!.getAttribute("aria-expanded")).toBe("true");
    // The popover marks the chosen entry.
    app.querySelector<HTMLButtonElement>('[data-hyc-open="contents"]')!.click();
    await settle(app);
    expect([...app.querySelectorAll(".hyc-nav-popover .hyc-nav-entry[aria-current]")].map(text)).toEqual(["Measures, changed"]);
  });

  it("draws labels and change text as text", async () => {
    const page = fixturePage("item-review.json");
    const evil = '<img src=x onerror="alert(1)">\u2028';
    page.markup = page.markup!.map((m) => (m.id === "s:legal" ? { ...m, label: evil } : m));
    page.blocks = page.blocks.map((b) => (b.id === "d:name" ? { ...b, props: { hunks: [{ op: "insert", text: evil }] } } : b));
    const { app } = await mount(page);
    await recount(app);
    const literal = '<img src=x onerror="alert(1)">';
    app.querySelector<HTMLButtonElement>('[data-hyc-open="contents"]')!.click();
    await settle(app);
    expect([...app.querySelectorAll(".hyc-nav-entry")].some((e) => e.textContent?.includes(literal))).toBe(true);
    app.querySelector<HTMLButtonElement>('[data-hyc-open="list"]')!.click();
    await settle(app);
    expect(app.querySelector(".hyc-nav-changelist .hyc-nav-text")!.textContent).toBe(literal);
    expect(app.querySelector(".hyc-nav img, .hy-diff img")).toBeNull();
  });

  it("draws the contents as a column when wide", async () => {
    const { app } = await mount(fixturePage("item-review.json"));
    const el = app.querySelector<ItemElement>("hyc-item")!;
    el.nav.wide = true;
    el.requestUpdate();
    await recount(app);
    expect(app.querySelector(".hyc-nav--wide nav.hyc-nav-aside .hyc-nav-list")).not.toBeNull();
    expect(app.querySelector('[data-hyc-open="contents"]')).toBeNull();
  });

  it("says No changes and counts only the open tab", async () => {
    const page = fixturePage("item-tabs.json");
    page.props = { navigate: ["changes"] };
    page.blocks.push({ id: "dd", type: "halyard-components.diff@1", label: "Comment", props: { hunks: [{ op: "insert", text: "hi" }] } });
    page.markup = page.markup!.map((m) => (m.id === "tab:files" ? { ...m, end: "dd" } : m));
    const { app } = await mount(page);
    await recount(app);
    expect(status(app)).toBe("No changes");
    expect(app.querySelector<HTMLButtonElement>('[data-hyc-step="next"]')!.disabled).toBe(true);
    app.querySelector<HTMLElement>('[data-tab="tab:files"]')!.click();
    await recount(app);
    expect(status(app)).toBe("1 changes");
  });

  it("marks the section on screen with aria-current, also for parts in a form", async () => {
    const page = fixturePage("item-form-section.json");
    page.props = { navigate: ["contents"] };
    page.markup = [
      ...page.markup!,
      { id: "g:due", kind: "halyard-components.group@1", label: "When", parent: "form:task", start: "in:due", end: "in:due" },
      { id: "g:status", kind: "halyard-components.group@1", label: "State", parent: "form:task", start: "in:status", end: "in:status" },
    ];
    const { app } = await mount(page);
    const el = app.querySelector<ItemElement>("hyc-item")!;
    el.nav.wide = true;
    el.requestUpdate();
    await recount(app);
    const entries = () => [...app.querySelectorAll<HTMLButtonElement>(".hyc-nav-entry")];
    expect(entries().map(text)).toEqual(["Task details", "When", "State", "Notes"]);
    // The core draws the form and the groups in it.
    expect(app.querySelector('section.hy-markup[data-hy-id="g:due"] .hy-mhead[data-hy-markup="g:due"]')).not.toBeNull();
    const tops: Record<string, number> = { "sec:task": 10, "g:due": 60, "g:status": 600, "sec:notes": 1200 };
    for (const h of app.querySelectorAll<HTMLElement>(".hy-mhead[data-hy-markup]")) {
      const id = h.dataset["hyMarkup"]!;
      if (!(id in tops)) continue;
      h.getBoundingClientRect = () => ({ top: tops[id]!, bottom: tops[id]! + 20 }) as DOMRect;
      h.getClientRects = () => [h.getBoundingClientRect()] as unknown as DOMRectList;
    }
    const current = () => entries().filter((e) => e.hasAttribute("aria-current")).map((e) => [text(e), e.getAttribute("aria-current")]);
    el.nav.recount();
    await settle(app);
    expect(current()).toEqual([["When", "location"]]);
    Object.assign(tops, { "sec:task": -700, "g:due": -650, "g:status": -100, "sec:notes": 500 });
    el.nav.updateEntry();
    await settle(app);
    expect(current()).toEqual([["State", "location"]]);
    // Choosing an entry moves the focus to its heading and makes it current, though its heading is below the line.
    entries()[3]!.click();
    await settle(app);
    expect(document.activeElement?.closest(".hy-mhead")?.getAttribute("data-hy-markup")).toBe("sec:notes");
    el.nav.updateEntry();
    await settle(app);
    expect(current()).toEqual([["Notes", "location"]]);
    // A scroll by the user ends the choice.
    window.scrollTo(0, 50);
    el.nav.updateEntry();
    await settle(app);
    window.scrollTo(0, 0);
    expect(current()).toEqual([["State", "location"]]);
    entries()[3]!.click();
    await settle(app);
    // A heading that is not shown is never current.
    const notes = [...app.querySelectorAll<HTMLElement>(".hy-mhead[data-hy-markup]")].find((h) => h.dataset["hyMarkup"] === "sec:notes")!;
    notes.getClientRects = () => [] as unknown as DOMRectList;
    el.nav.updateEntry();
    await settle(app);
    expect(current()).toEqual([["State", "location"]]);
    // Scrolling another box, such as the side column, does not count.
    let reads = 0;
    el.nav.updateEntry = () => void reads++;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    app.querySelector(".hyc-side")!.dispatchEvent(new Event("scroll"));
    await frame();
    await frame();
    expect(reads).toBe(0);
    document.dispatchEvent(new Event("scroll"));
    await frame();
    await frame();
    expect(reads).toBe(1);
  });
});
