import type { TreeNode } from "@sourcehaven/halyard";
import { describe, expect, it } from "vitest";
import { placeGrid, placeStack } from "../src/place";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

const block = (id: string, decor?: { name: string; props?: unknown }[]): TreeNode =>
  ({ block: { id, type: "halyard.entry@1", label: id, decor }, children: [] }) as unknown as TreeNode;
const weight = (grow: unknown) => [{ name: "halyard-components.grow@1", props: { grow } }];
const span = (cols: unknown) => [{ name: "halyard-components.colspan@1", props: { cols } }];

describe("placements of the layout kinds (vocabulary 16)", () => {
  it("places proportional 4/5/3 shares at full width and stacks them in compact groups", () => {
    const children = [4, 5, 3].map((n) => block(String(n), span({ slim: 12, expanded: n })));
    const p = placeGrid({ proportional: true, cols: { slim: 12 } }, children);
    expect(p.class).toBe("hc-grid hc-proportional");
    expect(p.cells.map((c) => c.vars!["--hc-span-wide"])).toEqual([4, 5, 3]);
    expect(p.cells.map((c) => c.vars!["--hc-span-compact"])).toEqual([12, 12, 12]);
    expect(placeGrid({ proportional: "true" }, children).class).toBe("hc-grid");
  });

  it("sets the axis of a stack per class, column by default", () => {
    const p = placeStack({ axis: { slim: "column", medium: "row" } }, [block("a"), block("b", weight(3))]);
    expect(p.class).toBe("hc-stack");
    expect(p.vars).toEqual({ "--hc-row-slim": 0, "--hc-row-compact": 0, "--hc-row-medium": 1, "--hc-row-expanded": 1, "--hc-row-wide": 1 });
    expect(p.cells).toEqual([{ vars: { "--hc-weight": 1 } }, { vars: { "--hc-weight": 3 } }]);
    expect(placeStack(undefined, []).vars["--hc-row-wide"]).toBe(0);
    expect(placeStack({ axis: "row" }, []).vars["--hc-row-slim"]).toBe(1);
  });

  it("reads weight only from grow@1 and bounds it", () => {
    const p = placeStack({}, [block("a", weight(13)), block("b", weight(2.5)), block("c", span(4)), block("d", weight(12))]);
    expect(p.cells.map((c) => c.vars?.["--hc-weight"])).toEqual([1, 1, 1, 12]);
  });

  it("makes a block with grow@1 0 content-sized, capped at its share with weight 1", () => {
    const mk = { markup: { id: "m", kind: "halyard-components.stack@1", decor: weight(0) }, children: [] } as unknown as TreeNode;
    const p = placeStack({ axis: "row" }, [block("a", weight(0)), block("b", weight(2)), block("c", weight(0)), mk]);
    expect(p.cells[0]).toEqual({ class: "hc-fit", vars: { "--hc-fit": 1 / 5, "--hc-gaps": 3 } });
    expect(p.cells[1]).toEqual({ vars: { "--hc-weight": 2 } });
    expect(p.cells[2]!.class).toBe("hc-fit");
    // On markup 0 reads as 1: markup takes its class from its slot.
    expect(p.cells[3]).toEqual({ vars: { "--hc-weight": 1 } });
    expect(placeStack({}, [block("a", weight(-1))]).cells[0]).toEqual({ vars: { "--hc-weight": 1 } });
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

  it("handles many children in linear time", () => {
    const kids = Array.from({ length: 200_000 }, (_, i) => block(`b${i}`, weight((i % 12) + 1)));
    const t = performance.now();
    placeGrid({ cols: 4 }, kids);
    const p = placeStack({ axis: "row" }, kids);
    expect(p.cells[11]!.vars!["--hc-weight"]).toBe(12);
    expect(p.cells).toHaveLength(200_000);
    expect(performance.now() - t).toBeLessThan(2000);
  });

  it("only emits class names and number variables the core accepts", () => {
    for (const p of [placeStack({ axis: "row" }, [block("a"), block("b", weight(0))]), placeGrid({ cols: 2 }, [block("a")])
]) {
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
  it("opens a list selection inside the adjacent grid cell", async () => {
    const server = new FakeServer();
    const base = { halyard: "2.1", position: "1", title: "Tasks" };
    server.pages["/tasks"] = {
      ...base, path: "/tasks", blocks: [{ id: "a", type: "halyard.entry@1", label: "Review backups" }],
      actions: [{ id: "review", kind: "open", to: "/tasks/{id}", label: "Review", scope: { level: "block" }, region: "tasks-detail" }],
    };
    server.pages["/tasks/a"] = { ...base, path: "/tasks/a", title: "Backup policy", blocks: [] };
    const { app } = await mount({
      ...base, path: "/", blocks: ["tasks-list", "tasks-detail"].map((id, i) => ({
        id, type: "halyard.entry@1", label: "Tasks", decor: span({ slim: 12, expanded: i ? 7 : 5 }),
      })),
      markup: [{ id: "group", kind: "halyard-components.grid@1", start: "tasks-list", end: "tasks-detail",
        props: { cols: { slim: 12 }, proportional: true } }],
      regions: [
        { id: "tasks-list", type: "halyard-components.area@1", path: "/tasks" },
        { id: "tasks-detail", type: "halyard-components.area@1", props: { presentation: { slim: "drill", expanded: "inline" } } },
      ],
    }, server);
    const grid = app.querySelector(".hc-grid.hc-proportional")!;
    expect(grid.querySelectorAll("hy-area")).toHaveLength(2);
    grid.querySelector<HTMLElement>('[data-hy-id="a"] .hy-open')!.click();
    await settle(app);
    expect(grid.querySelector('[data-hy-area="tasks-detail"]')?.textContent).toContain("Backup policy");
    expect(server.fetched.filter((p) => p === "/tasks")).toHaveLength(1);
    expect(app.querySelector(".hy-regions-trailing")).toBeNull();
  });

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

    const body = app.querySelector<HTMLElement>("ul.hy-placed.hc-stack")!;
    expect(body.style.getPropertyValue("--hc-row-expanded")).toBe("1");
    expect(body.style.getPropertyValue("--hc-row-medium")).toBe("0");
    const stack = body.querySelector<HTMLElement>(":scope > li > ul.hy-placed.hc-stack")!;
    expect(stack.style.getPropertyValue("--hc-row-medium")).toBe("1");
    expect([...stack.children].map((c) => c.getAttribute("data-hy-id"))).toEqual(["e:reviewers", "e:checks"]);
  });
});
