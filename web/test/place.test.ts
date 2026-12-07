import type { TreeNode } from "@sourcehaven/halyard";
import { describe, expect, it } from "vitest";
import { placeGrid, placeSplit, placeStack } from "../src/place";
import { fixturePage } from "./fixtures";
import { mount } from "./harness";

const block = (id: string, decor?: { name: string; props?: unknown }[]): TreeNode =>
  ({ block: { id, type: "halyard.entry@1", label: id, decor }, children: [] }) as unknown as TreeNode;
const weight = (grow: unknown) => [{ name: "halyard-components.weight@1", props: { grow } }];
const span = (cols: unknown) => [{ name: "halyard-components.span@1", props: { cols } }];

describe("placements of the layout kinds (vocabulary 16)", () => {
  it("sets the axis of a stack per class, column by default", () => {
    const p = placeStack({ axis: { slim: "column", medium: "row" } }, [block("a"), block("b", weight(3))]);
    expect(p.class).toBe("hc-stack");
    expect(p.vars).toEqual({ "--hc-row-slim": 0, "--hc-row-compact": 0, "--hc-row-medium": 1, "--hc-row-expanded": 1, "--hc-row-wide": 1 });
    expect(p.cells).toEqual([{ vars: { "--hc-weight": 1 } }, { vars: { "--hc-weight": 3 } }]);
    expect(placeStack(undefined, []).vars["--hc-row-wide"]).toBe(0);
    expect(placeStack({ axis: "row" }, []).vars["--hc-row-slim"]).toBe(1);
  });

  it("reads weight only from weight@1 and bounds it", () => {
    const p = placeStack({}, [block("a", weight(13)), block("b", weight(2.5)), block("c", span(4)), block("d", weight(12))]);
    expect(p.cells.map((c) => c.vars?.["--hc-weight"])).toEqual([1, 1, 1, 12]);
  });

  it("sets grid columns per class, mobile first, with spans clamped to them", () => {
    const p = placeGrid({ cols: { compact: 1, expanded: 4 } }, [block("a", span({ medium: 3 })), block("b"), block("c", weight(5))]);
    expect(p.class).toBe("hc-grid");
    expect(p.vars).toEqual({ "--hc-cols-slim": 1, "--hc-cols-compact": 1, "--hc-cols-medium": 1, "--hc-cols-expanded": 4, "--hc-cols-wide": 4 });
    expect(p.cells[0]!.vars).toEqual({ "--hc-span-slim": 1, "--hc-span-compact": 1, "--hc-span-medium": 1, "--hc-span-expanded": 3, "--hc-span-wide": 3 });
    expect(p.cells[1]!.vars!["--hc-span-wide"]).toBe(1);
    expect(p.cells[2]!.vars!["--hc-span-wide"]).toBe(1);
  });

  it("ignores counts outside 1 to 12 and a plain value applies to every class", () => {
    expect(Object.values(placeGrid({ cols: 1000000 }, []).vars)).toEqual([1, 1, 1, 1, 1]);
    expect(Object.values(placeGrid({ cols: 3 }, []).vars)).toEqual([3, 3, 3, 3, 3]);
    expect(placeGrid({ cols: 2 }, [block("a", span(99))]).cells[0]!.vars!["--hc-span-wide"]).toBe(1);
  });

  it("puts the first child of a split in the main area, the others in the aside", () => {
    const p = placeSplit(undefined, [block("main", weight(2)), block("x", weight(1)), block("y", weight(3))]);
    expect(p.class).toBe("hc-split");
    expect(p.vars).toEqual({ "--hc-main": 2, "--hc-aside": 3, "--hc-rows": 2 });
    expect(p.cells).toEqual([{ class: "hc-main" }, { class: "hc-aside" }, { class: "hc-aside" }]);
    expect(placeSplit(undefined, [block("only")]).vars).toEqual({ "--hc-main": 1, "--hc-aside": 0, "--hc-rows": 1 });
  });

  it("handles many children in linear time", () => {
    const kids = Array.from({ length: 200_000 }, (_, i) => block(`b${i}`, weight((i % 12) + 1)));
    const t = performance.now();
    const p = placeSplit(undefined, kids);
    placeGrid({ cols: 4 }, kids);
    placeStack({ axis: "row" }, kids);
    expect(p.vars["--hc-aside"]).toBe(12);
    expect(p.cells).toHaveLength(200_000);
    expect(performance.now() - t).toBeLessThan(2000);
  });

  it("only emits class names and number variables the core accepts", () => {
    for (const p of [placeStack({ axis: "row" }, [block("a")]), placeGrid({ cols: 2 }, [block("a")]), placeSplit({}, [block("a"), block("b")])]) {
      for (const c of [p.class, ...p.cells.map((x) => x.class ?? "ok")]) expect(c).toMatch(/^[a-z][a-z0-9-]*$/);
      for (const vs of [p.vars, ...p.cells.map((x) => x.vars ?? {})])
        for (const [k, v] of Object.entries(vs)) {
          expect(k.startsWith("--")).toBe(true);
          expect(Number.isFinite(v)).toBe(true);
        }
    }
  });
});

describe("layout markup in the web client", () => {
  it("places the children in block order, with labels and focus order kept", async () => {
    const { app } = await mount(fixturePage("layout.json"));
    const grid = app.querySelector<HTMLElement>("ul.hy-placed.hc-grid")!;
    expect(grid).not.toBeNull();
    expect(grid.style.getPropertyValue("--hc-cols-expanded")).toBe("4");
    const cells = [...grid.children];
    expect(cells.every((c) => c.matches("li.hy-cell"))).toBe(true);
    expect(cells.map((c) => c.getAttribute("data-hy-id"))).toEqual(["in:owner", "in:team", "in:version", "in:due", "in:desc"]);
    expect((cells[4] as HTMLElement).style.getPropertyValue("--hc-span-medium")).toBe("2");
    // Each input keeps its label, and the controls are in block order in the DOM.
    const names = [...grid.querySelectorAll<HTMLElement>("input, textarea")].map((el) => {
      const id = el.getAttribute("id");
      const label = el.closest("label") ?? (id ? app.querySelector(`label[for="${id}"]`) : null);
      return label?.textContent?.replace(/\*/g, "").trim() ?? el.getAttribute("aria-label");
    });
    expect(names.map((n) => n?.split(/\s/)[0])).toEqual(["Owner", "Team", "Version", "Due", "Description"]);
    // The grid is inside the form, so its inputs still submit with it.
    expect(grid.closest("form")).not.toBeNull();

    const split = app.querySelector<HTMLElement>("ul.hy-placed.hc-split")!;
    expect([...split.children].map((c) => c.className.includes("hc-main"))).toEqual([true, false]);
    expect(split.style.getPropertyValue("--hc-main")).toBe("2");
    const stack = split.querySelector<HTMLElement>(":scope > li.hc-aside > ul.hy-placed.hc-stack")!;
    expect(stack.style.getPropertyValue("--hc-row-medium")).toBe("1");
    expect([...stack.children].map((c) => c.getAttribute("data-hy-id"))).toEqual(["e:reviewers", "e:checks"]);
  });
});
