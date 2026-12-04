import type { Page } from "@sourcehaven/halyard";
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

describe("metric@1", () => {
  it("draws value, unit, delta and tone as the server formatted them", async () => {
    const app = await show(fixturePage("dashboard.json"));
    const cycle = app.querySelector('[data-hy-block="m:cycle"]')!;
    expect(text(cycle.querySelector(".hy-metric-value"))).toBe("3.4");
    expect(text(cycle.querySelector(".hy-metric-unit"))).toBe("days");
    expect(text(cycle.querySelector(".hy-metric-label"))).toBe("Cycle time");
    expect(app.querySelector('[data-hy-block="m:bugs"]')!.classList).toContain("hy-tone--attention");
  });

  it("leaves out a label that repeats the tile title", async () => {
    const page = fixturePage("dashboard.json");
    page.blocks.find((b) => b.id === "m:cycle")!.label = "Speed";
    const app = await show(page);
    expect(app.querySelector('[data-hy-block="m:cycle"] .hy-metric-label')).toBeNull();
  });
});

describe("chart@1", () => {
  it("draws stacked and line charts without computing across x", async () => {
    const app = await show(fixturePage("dashboard.json"));
    expect(app.querySelectorAll('[data-hy-block="c:status"] rect.hy-chart-bar')).toHaveLength(6);
    expect(app.querySelectorAll('[data-hy-block="c:flow"] circle')).toHaveLength(4);
    // SVG parts are SVG elements, not HTML.
    expect(app.querySelector('[data-hy-block="c:flow"] circle')!.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(categories([{ label: "a", tone: "neutral", points: [{ x: "b", y: 1 }, { x: "a", y: 2 }] }])).toEqual(["b", "a"]);
    expect(niceMax(37)).toEqual({ max: 40, step: 10 });
  });

  it("draws one series as bars as a bar list, with no repeated label", async () => {
    const page = fixturePage("dashboard.json");
    const c = page.blocks.find((b) => b.id === "c:status")!;
    c.label = "Status";
    c.props = { ...(c.props as object), kind: "bar", series: [{ label: "Tickets", tone: "neutral", points: [{ x: "Ready", y: 4 }, { x: "Done", y: 8 }] }] };
    const app = await show(page);
    const rows = [...app.querySelectorAll('[data-hy-block="c:status"] .hy-bar-row')];
    expect(rows.map(text)).toEqual(["Ready4", "Done8"]);
    expect(rows[0]!.querySelector<HTMLElement>(".hy-bar-fill")!.style.width).toBe("50%");
    expect(app.querySelector('[data-hy-block="c:status"] .hy-chart-label')).toBeNull();
    expect(app.querySelector('[data-hy-block="c:status"] .hy-chart-legend')).toBeNull();
  });

  it("draws a pie of the first series, leaving out slices of 0 or less", async () => {
    const page = withBlock("chart@1", {
      kind: "pie",
      series: [{ label: "S", tone: "neutral", points: [{ x: "a", y: 3 }, { x: "b", y: 0 }, { x: "c", y: 1 }] }],
    });
    const app = await show(page);
    const fig = app.querySelector('[data-hy-block="x"]')!;
    expect(fig.querySelectorAll("svg.hy-chart-pie path")).toHaveLength(2);
    expect([...fig.querySelectorAll(".hy-chart-legend li")].map(text)).toEqual(["a (3)", "c (1)"]);
  });

  it("draws at most 32 series and 1000 points per series", async () => {
    const many = withBlock("chart@1", {
      kind: "bar",
      series: Array.from({ length: 40 }, (_, i) => ({ label: `s${i}`, tone: "neutral", points: [{ x: "a", y: i + 1 }] })),
    });
    const app = await show(many);
    expect(app.querySelectorAll('[data-hy-block="x"] rect.hy-chart-bar')).toHaveLength(32);
    document.body.innerHTML = "";
    const long = withBlock("chart@1", {
      kind: "line",
      series: [{ label: "s", tone: "neutral", points: Array.from({ length: 1200 }, (_, i) => ({ x: `x${i}`, y: i })) }],
    });
    const app2 = await show(long);
    expect(app2.querySelectorAll('[data-hy-block="x"] circle')).toHaveLength(1000);
  });

  it("keeps the fields as text for screen readers", async () => {
    const app = await show(withBlock("chart@1", { kind: "bar", series: [], fields: [{ label: "Total", value: "12" }] }));
    expect(text(app.querySelector('[data-hy-block="x"] dl.hy-visually-hidden'))).toBe("Total12");
  });
});

describe("diff@1", () => {
  it("marks inserts and deletes without colour alone", async () => {
    const app = await show(fixturePage("history.json"));
    expect(app.querySelector("ins.hy-diff-ins")).not.toBeNull();
    expect(app.querySelector("del.hy-diff-del")).not.toBeNull();
  });

  it("draws the first 2000 hunks and says it is incomplete", async () => {
    const page = withBlock("diff@1", { hunks: Array.from({ length: 2500 }, (_, i) => ({ op: "equal", text: `h${i} ` })) }, "d");
    const app = await show(page);
    const d = app.querySelector('[data-hy-block="d"]')!;
    expect(d.querySelectorAll(".hy-diff-body > span")).toHaveLength(2000);
    expect(d.querySelector(".hy-diff-cut")).not.toBeNull();
  });

  it("shows Markdown as source", async () => {
    const app = await show(withBlock("diff@1", { format: "markdown", hunks: [{ op: "insert", text: "**x**" }] }, "d"));
    const d = app.querySelector('[data-hy-block="d"]')!;
    expect(d.querySelector(".hy-diff-body--source")).not.toBeNull();
    expect(text(d.querySelector("ins"))).toBe("**x**");
    expect(d.querySelector("strong")).toBeNull();
  });
});

describe("log@1", () => {
  it("shows dropped lines, the running mark and strips control characters", async () => {
    const app = await show(fixturePage("outline-jobs.json"));
    expect(text(app.querySelector(".hy-log-dropped"))).toMatch(/earlier lines not shown/);
    expect(app.querySelector(".hy-log-running")).not.toBeNull();
    expect(cleanLine("\u001b[31mred\u001b[0m\u0007 ok‮")).toBe("red ok");
    document.body.innerHTML = "";
    const app2 = await show(withBlock("log@1", { done: true, lines: ["\u001b[31mred\u001b[0m\u0007 ok", "two"] }, "l"));
    const pre = app2.querySelector('[data-hy-block="l"] pre.hy-log-body')!;
    expect(pre.textContent).toBe("red ok\ntwo\n");
    expect(text(app2.querySelector('[data-hy-block="l"] .hy-log-done'))).toBe("Finished");
  });

  it("draws the first 1000 lines", async () => {
    const app = await show(withBlock("log@1", { lines: Array.from({ length: 1500 }, (_, i) => `line ${i}`) }, "l"));
    const t = app.querySelector('[data-hy-block="l"]')!.textContent!;
    expect(t).toContain("line 999\n");
    expect(t).not.toContain("line 1000");
  });

  it("follows the end only when the user was there", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    const app = await show(withBlock("log@1", { lines: ["a", "b"] }, "l"));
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

describe("flow@1", () => {
  it("selects the block with a flow node's id", async () => {
    const page = fixturePage("outline-jobs.json");
    const flow = page.blocks.find((b) => b.type === "flow@1")!;
    const nodeId = (flow.props as { nodes: { id: string }[] }).nodes[0]!.id;
    page.blocks.push({ id: nodeId, type: "entry@1", label: "Node block" });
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
    const n = (id: string) => ({ id, label: id, tone: "neutral" as const, color: "gray" as const });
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

describe("avatars@1", () => {
  it("shows six people and a count of the rest, at most 50", async () => {
    const people = Array.from({ length: 60 }, (_, i) => ({ name: `Person ${i}` }));
    const app = await show(withBlock("avatars@1", { people }, "a"));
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
