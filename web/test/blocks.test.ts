import { readFileSync } from "node:fs";
import type { Page } from "@sourcehaven/halyard";
import { chartForm } from "../src/vocab";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hue, registerBlocks } from "../src/blocks";
import { categories, niceMax, sankey } from "../src/chart";
import { cleanLine, initials } from "../src/format";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle, type MountOptions } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const opts: MountOptions = { setup: (app) => registerBlocks(app.renderers) };
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const show = async (page: Page) => (await mount(page, new FakeServer(), opts)).app;

/** item.json with one more block at the end of the page. */
function withBlock(type: string, props: Record<string, unknown>, id = "x"): Page {
  const page = fixturePage("item.json");
  page.blocks.push({ id, type, label: "Extra", props });
  return page;
}

describe("halyard-components.metric@1", () => {
  it("draws value, unit, delta and tone as the server formatted them", async () => {
    const app = await show(fixturePage("dashboard.json"));
    const cycle = app.querySelector('[data-hy-block="m:cycle"]')!;
    expect(text(cycle.querySelector(".hy-metric-value"))).toBe("3.4");
    expect(text(cycle.querySelector(".hy-metric-unit"))).toBe("days");
    expect(text(cycle.querySelector(".hy-metric-label"))).toBe("Cycle time");
    expect(app.querySelector('[data-hy-block="m:bugs"]')!.classList).toContain("hy-tone--warning");
    // A tone other than neutral has its icon, named for assistive technology.
    expect(app.querySelector('[data-hy-block="m:bugs"] .hy-tone-icon')!.getAttribute("aria-label")).toBe("Warning");
    expect(cycle.querySelector(".hy-tone-icon")!.getAttribute("aria-label")).toBe("Success");
  });

  it("leaves out a label that repeats the tile title", async () => {
    const page = fixturePage("dashboard.json");
    page.blocks.find((b) => b.id === "m:cycle")!.label = "Speed";
    const app = await show(page);
    expect(app.querySelector('[data-hy-block="m:cycle"] .hy-metric-label')).toBeNull();
  });
});

describe("halyard-components.chart@1", () => {
  it("draws stacked and line charts without computing across x", async () => {
    const app = await show(fixturePage("dashboard.json"));
    expect(app.querySelectorAll('[data-hy-block="c:status"] rect.hy-chart-bar')).toHaveLength(6);
    expect(app.querySelectorAll('[data-hy-block="c:flow"] circle')).toHaveLength(4);
    // SVG parts are SVG elements, not HTML.
    expect(app.querySelector('[data-hy-block="c:flow"] circle')!.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(categories([{ label: "a", points: [{ x: "b", y: 1 }, { x: "a", y: 2 }] }])).toEqual(["b", "a"]);
    expect(niceMax(37)).toEqual({ max: 40, step: 10 });
  });

  it("draws one series as bars as a bar list, with no repeated label", async () => {
    const page = fixturePage("dashboard.json");
    const c = page.blocks.find((b) => b.id === "c:status")!;
    c.label = "Status";
    c.props = { ...(c.props as object), shows: "compare", series: [{ label: "Tickets", points: [{ x: "Ready", y: 4 }, { x: "Done", y: 8 }] }] };
    const app = await show(page);
    const rows = [...app.querySelectorAll('[data-hy-block="c:status"] .hy-bar-row')];
    expect(rows.map(text)).toEqual(["Ready4", "Done8"]);
    expect(rows[0]!.querySelector<HTMLElement>(".hy-bar-fill")!.style.width).toBe("50%");
    expect(app.querySelector('[data-hy-block="c:status"] .hy-chart-label')).toBeNull();
    expect(app.querySelector('[data-hy-block="c:status"] .hy-chart-legend')).toBeNull();
  });

  it("draws a pie of the first series, leaving out slices of 0 or less", async () => {
    const page = withBlock("halyard-components.chart@1", {
      shows: "parts",
      series: [{ label: "S", points: [{ x: "a", y: 3 }, { x: "b", y: 0 }, { x: "c", y: 1 }] }],
    });
    const app = await show(page);
    const fig = app.querySelector('[data-hy-block="x"]')!;
    expect(fig.querySelectorAll("svg.hy-chart-pie path")).toHaveLength(2);
    expect([...fig.querySelectorAll(".hy-chart-legend li")].map(text)).toEqual(["a (3)", "c (1)"]);
  });

  it("draws at most 32 series and 1000 points per series", async () => {
    const many = withBlock("halyard-components.chart@1", {
      shows: "compare",
      series: Array.from({ length: 40 }, (_, i) => ({ label: `s${i}`, points: [{ x: "a", y: i + 1 }] })),
    });
    const app = await show(many);
    expect(app.querySelectorAll('[data-hy-block="x"] rect.hy-chart-bar')).toHaveLength(32);
    document.body.innerHTML = "";
    const long = withBlock("halyard-components.chart@1", {
      shows: "trend",
      series: [{ label: "s", points: Array.from({ length: 1200 }, (_, i) => ({ x: `x${i}`, y: i })) }],
    });
    const app2 = await show(long);
    expect(app2.querySelectorAll('[data-hy-block="x"] circle')).toHaveLength(1000);
  });

  it("picks the form from what the chart shows", () => {
    expect(chartForm("compare", 3)).toBe("bar");
    expect(chartForm("trend", 1)).toBe("line");
    expect(chartForm("parts", 1)).toBe("pie");
    expect(chartForm("parts", 2)).toBe("stacked");
    expect(chartForm("radar", 2)).toBe("bar");
  });

  it("keeps the fields as text for screen readers", async () => {
    const app = await show(withBlock("halyard-components.chart@1", { shows: "compare", series: [], fields: [{ label: "Total", value: "12" }] }));
    expect(text(app.querySelector('[data-hy-block="x"] dl.hy-visually-hidden'))).toBe("Total12");
  });
});

describe("halyard-components.diff@1", () => {
  it("marks inserts and deletes without colour alone", async () => {
    const app = await show(fixturePage("history.json"));
    expect(app.querySelector("ins.hy-diff-ins")).not.toBeNull();
    expect(app.querySelector("del.hy-diff-del")).not.toBeNull();
  });

  it("uses the first 2000 hunks and says it is incomplete", async () => {
    const page = withBlock("halyard-components.diff@1", { hunks: Array.from({ length: 2500 }, (_, i) => ({ op: i % 2 ? "insert" : "equal", text: `h${i} ` })) }, "d");
    const app = await show(page);
    const d = app.querySelector('[data-hy-block="d"]')!;
    expect(text(d.querySelector(".hy-diff-body"))).toContain("h1999");
    expect(text(d.querySelector(".hy-diff-body"))).not.toContain("h2000");
    expect(d.querySelector(".hy-diff-cut")).not.toBeNull();
  });

  const md = (hunks: { op: string; text: string }[]) => show(withBlock("halyard-components.diff@1", { format: "markdown", hunks }, "d"));
  const body = (app: Element) => app.querySelector('[data-hy-block="d"] .hy-diff-body')!;

  it("marks an inserted Markdown block and leaves the others plain", async () => {
    const app = await md([
      { op: "equal", text: "# Title\n\nFirst para.\n\n" },
      { op: "insert", text: "A **new** block.\n\n" },
      { op: "equal", text: "Last para." },
    ]);
    const b = body(app);
    const added = b.querySelector('.hy-diff-unit[data-op="add"]')!;
    expect(text(added.querySelector("ins.hy-diff-ins p"))).toBe("A new block.");
    expect(added.querySelector("strong")).not.toBeNull();
    expect(b.querySelectorAll("p")).toHaveLength(3);
    expect(b.querySelectorAll("[data-op]")).toHaveLength(1);
    expect(b.querySelector("h3")).not.toBeNull();
  });

  it("marks a changed word inside a paragraph", async () => {
    const app = await md([
      { op: "equal", text: "The quick " },
      { op: "delete", text: "brown" },
      { op: "insert", text: "red" },
      { op: "equal", text: " fox jumps." },
    ]);
    const b = body(app);
    expect(b.querySelectorAll("p")).toHaveLength(1);
    expect(b.querySelector('[data-op="change"] p')).not.toBeNull();
    expect(text(b.querySelector("del.hy-diff-del"))).toBe("brown");
    expect(text(b.querySelector("ins.hy-diff-ins"))).toBe("red");
  });

  it("marks a changed list item inside one list", async () => {
    const app = await md([
      { op: "equal", text: "- apples\n- " },
      { op: "delete", text: "green pears" },
      { op: "insert", text: "ripe pears" },
      { op: "equal", text: "\n- plums\n" },
    ]);
    const b = body(app);
    expect(b.querySelectorAll("ul")).toHaveLength(1);
    const items = b.querySelectorAll("li");
    expect(items).toHaveLength(3);
    expect(items[1]!.getAttribute("data-op")).toBe("change");
    expect(text(items[1]!.querySelector("del"))).toBe("green");
    expect(text(items[1]!.querySelector("ins"))).toBe("ripe");
    expect(items[0]!.hasAttribute("data-op")).toBe(false);
  });

  it("draws a word diff for text", async () => {
    const app = await show(withBlock("halyard-components.diff@1", { hunks: [{ op: "equal", text: "a b" }, { op: "insert", text: "c d" }, { op: "equal", text: " e" }] }, "d"));
    const b = body(app);
    expect(text(b.querySelector("ins"))).toBe("bc d");
    expect(text(b.querySelector("del"))).toBe("b");
    expect(b.querySelector("p")).toBeNull();
  });

  it("keeps hostile HTML as text", async () => {
    const app = await md([
      { op: "equal", text: "Safe <!-- hidden --> text.\n\n" },
      { op: "insert", text: '<script>alert(1)</script> <img src="https://evil.example/x.png" onerror="alert(1)"> ![x](https://evil.example/y.png)\n' },
    ]);
    const b = body(app);
    expect(b.querySelector("script, img, iframe")).toBeNull();
    expect(text(b)).toContain("<script>alert(1)</script>");
    expect(text(b)).not.toContain("hidden");
  });

  it("draws the worst case within the time bound", async () => {
    const hunks = Array.from({ length: 2000 }, (_, i) =>
      i % 2 ? { op: "insert", text: `para ${i} ${"word ".repeat(9)}changed ${i}\n\n` } : { op: "delete", text: `para ${i - 1} ${"word ".repeat(9)}old ${i}\n\n` },
    );
    const t0 = performance.now();
    const app = await md(hunks);
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(body(app).querySelector("ins, del")).not.toBeNull();
    const big = Array.from({ length: 2000 }, (_, i) => ({ op: i % 2 ? "insert" : "delete", text: `${i}x${"y".repeat(60)} `.repeat(1) }));
    const t1 = performance.now();
    await show(withBlock("halyard-components.diff@1", { hunks: big }, "d"));
    expect(performance.now() - t1).toBeLessThan(3000);
  });
});

describe("halyard-components.log@1", () => {
  it("shows dropped lines, the running mark and strips control characters", async () => {
    const app = await show(fixturePage("outline-jobs.json"));
    expect(text(app.querySelector(".hy-log-dropped"))).toMatch(/earlier lines not shown/);
    expect(app.querySelector(".hy-log-running")).not.toBeNull();
    expect(cleanLine("\u001b[31mred\u001b[0m\u0007 ok‮")).toBe("red ok");
    document.body.innerHTML = "";
    const app2 = await show(withBlock("halyard-components.log@1", { state: "succeeded", lines: ["\u001b[31mred\u001b[0m\u0007 ok", "two"] }, "l"));
    const pre = app2.querySelector('[data-hy-block="l"] pre.hy-log-body')!;
    expect(pre.textContent).toBe("red ok\ntwo\n");
    expect(text(app2.querySelector('[data-hy-block="l"] .hy-log-done'))).toBe("Finished");
    expect(app2.querySelector('[data-hy-block="l"]')!.classList).toContain("hy-tone--success");
  });

  it("shows a failed job, and an unknown state as running", async () => {
    const app = await show(withBlock("halyard-components.log@1", { state: "failed", lines: ["boom"] }, "l"));
    expect(text(app.querySelector('[data-hy-block="l"] .hy-log-done'))).toBe("Failed");
    expect(app.querySelector('[data-hy-block="l"]')!.classList).toContain("hy-tone--danger");
    document.body.innerHTML = "";
    const app2 = await show(withBlock("halyard-components.log@1", { state: "paused", lines: ["x"] }, "l"));
    expect(app2.querySelector('[data-hy-block="l"] .hy-log-running')).not.toBeNull();
  });

  it("draws the first 1000 lines", async () => {
    const app = await show(withBlock("halyard-components.log@1", { lines: Array.from({ length: 1500 }, (_, i) => `line ${i}`) }, "l"));
    const t = app.querySelector('[data-hy-block="l"]')!.textContent!;
    expect(t).toContain("line 999\n");
    expect(t).not.toContain("line 1000");
  });

  it("follows the end only when the user was there", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    const app = await show(withBlock("halyard-components.log@1", { lines: ["a", "b"] }, "l"));
    const pre = app.querySelector<HTMLElement>('[data-hy-block="l"] .hy-log-body')!;
    expect(pre.scrollTop).toBe(500);
    pre.scrollTop = 0;
    pre.dispatchEvent(new Event("scroll"));
    app.requestUpdate();
    await settle(app);
    expect(pre.scrollTop).toBe(0);
    pre.scrollTop = 400;
    pre.dispatchEvent(new Event("scroll"));
    app.requestUpdate();
    await settle(app);
    expect(pre.scrollTop).toBe(500);
  });
});

describe("halyard-components.flow@1", () => {
  it("selects the block with a flow node's id", async () => {
    const page = fixturePage("outline-jobs.json");
    const flow = page.blocks.find((b) => b.type === "halyard-components.flow@1")!;
    const nodeId = (flow.props as { nodes: { id: string }[] }).nodes[0]!.id;
    page.blocks.push({ id: nodeId, type: "halyard.entry@1", label: "Node block" });
    const app = await show(page);
    const node = app.querySelector(`[data-node="${nodeId}"]`)!;
    expect(node.classList).toContain("hy-flow-node--link");
    expect(node.getAttribute("role")).toBe("button");
    node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await settle(app);
    expect(app.querySelector(`[data-node="${nodeId}"]`)!.classList).toContain("hy-selected");
    expect(app.querySelector(`li[data-hy-id="${nodeId}"]`)!.classList).toContain("hy-selected");
  });

  it("draws a node without a block as plain", async () => {
    const app = await show(fixturePage("outline-jobs.json"));
    const nodes = [...app.querySelectorAll("g.hy-flow-node")];
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes.every((n) => !n.classList.contains("hy-flow-node--link") && !n.hasAttribute("tabindex"))).toBe(true);
    expect(app.querySelectorAll("path.hy-flow-edge").length).toBeGreaterThan(0);
  });

  it("lays out a sankey by longest path and drops cycles and bad edges", () => {
    const n = (id: string) => ({ id, label: id });
    const out = sankey([n("a"), n("b"), n("c")], [
      { from: "a", to: "b", value: 3 },
      { from: "b", to: "c", value: 2 },
      { from: "c", to: "a", value: 1 },
      { from: "a", to: "x", value: 1 },
      { from: "a", to: "c", value: 0 },
    ], 300, 100);
    expect(out.edges.map((e) => `${e.from}${e.to}`)).toEqual(["ab", "bc"]);
    expect(out.nodes.map((x) => x.col)).toEqual([0, 1, 2]);
  });
});

describe("halyard-components.presence@1", () => {
  it("shows six people and a count of the rest, at most 50", async () => {
    const people = Array.from({ length: 60 }, (_, i) => ({ name: `Person ${i}` }));
    const app = await show(withBlock("halyard-components.presence@1", { people }, "a"));
    const av = [...app.querySelectorAll('[data-hy-block="a"] .hy-avatar')];
    expect(av).toHaveLength(7);
    expect(text(av[6])).toBe("+44");
    expect(av[6]!.getAttribute("aria-label")).toBe("44 more");
    expect(av[0]!.getAttribute("style")).toBe(`--hy-avatar-hue: ${hue("Person 0")}`);
  });

  it("makes initials and a stable hue", () => {
    expect(initials("Ann de Vries")).toBe("AV");
    expect(initials("")).toBe("?");
    expect(hue("Ann")).toBe(hue("Ann"));
    expect(hue("Ann")).toBeGreaterThanOrEqual(0);
    expect(hue("Ann")).toBeLessThan(360);
  });
});

describe("text@1 as a pill", () => {
  it("draws an untitled text with its icon inside a pill surface, and the pill's dot as the only tone mark", async () => {
    const page = fixturePage("item.json");
    page.blocks.push({
      id: "status",
      type: "halyard-components.text@1",
      props: { text: "In review" },
      decor: [
        { name: "halyard-components.surface@1", props: { variant: "pill", tone: "waiting" } },
        { name: "halyard-components.tone@1", props: { tone: "waiting" } },
        { name: "halyard-components.icon@1", props: { name: "clock" } },
      ],
    });
    const { app } = await mount(page, new FakeServer());
    const box = app.querySelector('.hy-decor-box.hy-surface--pill')!;
    expect(box).not.toBeNull();
    const p = box.querySelector('[data-hy-block="status"] .hy-text')!;
    expect(text(p)).toContain("In review");
    expect(p.querySelector(".hy-text-icon")).not.toBeNull();
    // The text's own tone icon stays for assistive technology; the CSS below hides it from sight.
    expect(p.querySelector(".hy-tone-icon")?.getAttribute("aria-label")).toBeTruthy();
    expect(box.classList.contains("hy-surface--tone-waiting")).toBe(true);
    // An unlabelled block has no accessible name of its own: never its id.
    const card = box.querySelector('article[data-hy-block="status"]')!;
    expect(card.hasAttribute("aria-label")).toBe(false);
    expect(app.querySelector("[aria-label='status']")).toBeNull();
  });

  it("keeps the tone icon of a text with tone@1 outside a pill", async () => {
    const page = fixturePage("item.json");
    page.blocks.push({ id: "plain", type: "halyard-components.text@1", props: { text: "Late" }, decor: [{ name: "halyard-components.tone@1", props: { tone: "warning" } }] });
    const { app } = await mount(page, new FakeServer());
    expect(app.querySelector('[data-hy-block="plain"] .hy-tone-icon')).not.toBeNull();
  });

  it("keeps the label as the accessible name of a labelled block", async () => {
    const page = fixturePage("item.json");
    page.blocks.push({ id: "named", type: "halyard-components.text@1", label: "Note", props: { text: "Body" } });
    const { app } = await mount(page, new FakeServer());
    expect(app.querySelector('article[data-hy-block="named"]')!.getAttribute("aria-label")).toBe("Note");
  });
});

describe("text@1 icon and pill styles", () => {
  const css = readFileSync(`${import.meta.dirname}/../src/style.css`, "utf8");
  const atlas = readFileSync(`${import.meta.dirname}/../src/styles/atlas.css`, "utf8");

  it("draws the icon inline before the text, not on its own line", () => {
    expect(css).toContain(".hy-text > .hy-text-icon { display: inline-block;");
  });

  it("starts a pill with a dot in its tone, grey when neutral", () => {
    expect(css).toMatch(/\.hy-decor-box\.hy-surface--pill::before \{ content: "";[^}]*border-radius: 50%; background: var\(--hy-surface-line/);
    expect(css).toContain(".hy-decor-box.hy-surface--pill.hy-surface--tone-neutral::before { background: var(--hyc-t-neutral-strong); }");
    expect(atlas).toContain(".hy-atlas halyard-app .hy-decor-box.hy-surface--pill {");
  });

  it("hides the item's own tone icon in a drawn pill from sight only, not in a table row with pill classes", () => {
    const rule = css.match(/(\.hy-decor-box\.hy-surface--pill > \.hy-block[^{]*)\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toContain(".hy-text > .hy-tone-icon");
    expect(rule![1]).toContain(".hy-block-head > .hy-tone-icon");
    expect(rule![2]).toContain("clip-path: inset(50%)");
    expect(rule![2]).not.toContain("display: none");
    expect(css).not.toMatch(/(^|\n)\.hy-surface--pill \.hy-tone-icon/);
  });
});

describe("unlabelled blocks", () => {
  const unlabelled = (type: string, props: Record<string, unknown>, id: string): Page => {
    const page = withBlock(type, props, id);
    delete page.blocks.at(-1)!.label;
    return page;
  };

  it.each([
    ["halyard-components.metric@1", { value: "3" }],
    ["halyard-components.chart@1", { shows: "compare", series: [{ label: "A", points: [{ x: "a", y: 1 }] }] }],
    ["halyard-components.log@1", { lines: ["x"] }],
    ["halyard-components.presence@1", { people: [{ name: "Ann" }] }],
  ])("%s never shows or announces its id", async (type, props) => {
    const app = await show(unlabelled(type, props, "zz:secret-id"));
    const el = app.querySelector('[data-hy-block="zz:secret-id"]')!;
    expect(el).not.toBeNull();
    expect(el.textContent).not.toContain("zz:secret-id");
    const named = [el, ...el.querySelectorAll("*")].map((e) => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("title") ?? ""}`).join(" ");
    expect(named).not.toContain("zz:secret-id");
    for (const s of el.querySelectorAll("svg")) expect(s.getAttribute("role") === "img" && !s.getAttribute("aria-label")).toBe(false);
  });
});
