import { afterEach, describe, expect, it } from "vitest";
import type { Page } from "@sourcehaven/halyard";
import { diagramLayout } from "../src/diagram";
import { T } from "../src/vocab";
import { mount, settle } from "./harness";

afterEach(() => document.body.replaceChildren());

const targets = [{ id: "low", label: "Low", tone: "success" }, { id: "high", label: "High", tone: "danger" }];
const items = [
  { id: "a", label: "First", by: "Alice", destination: "high", votes: ["low", "high", "high"], mine: "high" },
  { id: "b", label: "Second", destination: "gone", votes: ["low"] },
];

function session(): Page {
  return {
    halyard: "2.1", title: "Test", path: "/session", position: "v1", lens: T.item, subject: "session",
    blocks: [
      { id: "nav", type: T.steps, props: {
        phases: [{ label: "Plan", state: "done", path: "/plan" }, { label: "Meet", state: "current" }],
        steps: [{ label: "Discuss", state: "current" }, { label: "Finish", path: "javascript:alert(1)" }],
      } },
      { id: "diagram", type: T.diagram, label: "Diagram", props: {
        nodes: [{ id: "s", label: "Source" }, { id: "t", label: "Target", region: "Outside" }],
        edges: [{ from: "s", to: "t", label: "Report" }],
      } },
      { id: "board", type: T.matrix, class: "editable", label: "Priorities", props: {
        cells: targets, columns: ["A", "B"], rows: ["R"], items, move: "move", total: 3,
      } },
      { id: "notes", type: T.clusters, class: "editable", props: { groups: targets, items, move: "move" } },
    ],
    markup: [{ id: "layout", kind: T.stack, props: { workshop: true }, start: "diagram", end: "notes" }],
    classes: { editable: { actions: ["move"] } },
    actions: [{ id: "move", label: "Place", kind: "submit", scope: { level: "block" } }],
  };
}

describe("workshop", () => {
  it("composes three panels, an accessible diagram and two rows of safe navigation", async () => {
    const { app } = await mount(session());
    expect(app.querySelectorAll(".hc-workshop > .hy-cell")).toHaveLength(3);
    expect(app.querySelectorAll(".hyc-phases [aria-current=step]")).toHaveLength(2);
    expect(app.querySelectorAll(".hyc-phases :is(a, button)")).toHaveLength(1);
    expect(app.querySelector(".hyc-connections")?.textContent).toContain("Source to Target");
    expect(app.querySelector(".hyc-vertex small")?.textContent).toBe("Outside");
  });

  it("shows only the selected item's votes and keeps placement server-owned", async () => {
    const { app, server } = await mount(session());
    expect(app.querySelector("progress")?.value).toBe(1);
    const chip = app.querySelector<HTMLButtonElement>(".hyc-cells .hyc-chip")!;
    chip.click();
    await settle(app);
    expect(app.querySelectorAll(".hyc-votes i")).toHaveLength(3);
    expect(app.querySelectorAll(".hyc-votes .mine")).toHaveLength(1);
    const select = app.querySelector<HTMLSelectElement>(".hyc-selected select")!;
    select.value = "low";
    select.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.submits).toMatchObject([{ action: "move", subject: "board", values: { item: "a", destination: "low" } }]);
    expect(chip.closest(".hyc-zone")?.getAttribute("aria-label")).toBe("High");
  });

  it("only accepts local drags and never opens a detail panel during the drag", async () => {
    const { app, server } = await mount(session());
    const note = app.querySelector<HTMLButtonElement>(".hyc-sticky")!;
    const group = app.querySelector(".hyc-clusters .hyc-zone")!;
    group.dispatchEvent(new Event("drop"));
    expect(server.submits).toHaveLength(0);
    note.dispatchEvent(new Event("dragstart"));
    await settle(app);
    expect(app.querySelector(".hyc-selected")).toBeNull();
    group.dispatchEvent(new Event("drop"));
    await settle(app);
    expect(server.submits).toMatchObject([{ subject: "notes", values: { item: "b", destination: "low" } }]);
  });

  it("keeps notes readable without a permitted move and lists items for a malformed matrix", async () => {
    const page = session();
    page.classes = {};
    page.blocks[2]!.props = { items, rows: ["one"], columns: ["two"], cells: targets };
    const { app } = await mount(page);
    expect(app.querySelector(".hyc-sticky")?.getAttribute("draggable")).toBe("false");
    expect(app.querySelector(".hyc-cells")).toBeNull();
    expect(app.querySelector('[data-hy-block="board"]')?.textContent).toContain("Second");
  });

  it("places the waiting pool beside assignments and supports undoing a placement", async () => {
    const page = session();
    page.blocks[3]!.props = { items, groups: targets, move: "move", pool: true };
    const { app, server } = await mount(page);
    app.querySelector<HTMLButtonElement>(".hyc-pool .hyc-chip")!.click();
    await settle(app);
    const select = app.querySelector<HTMLSelectElement>(".hyc-pool select")!;
    expect(select.value).toBe("high");
    select.value = "";
    select.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.submits).toMatchObject([{ subject: "notes", values: { item: "a", destination: "" } }]);
  });

  it("names both rows, leads with the current phase and links the phase after it", async () => {
    const page = session();
    page.blocks = [{ id: "nav", type: T.steps, label: "Flow", props: {
      phases: [{ label: "Plan", state: "done" }, { label: "Meet", state: "current" }, { label: "Act", path: "/act" }, { label: "Close", path: "/close" }],
      steps: [{ label: "Discuss", state: "done" }, { label: "Decide", state: "current" }],
    } }];
    page.markup = [];
    const { app } = await mount(page);
    const lists = app.querySelectorAll(".hyc-phases ol");
    expect(lists[0]!.getAttribute("aria-label")).toBe("Phases");
    expect(lists[1]!.getAttribute("aria-label")).toBe("Steps of phase 2, Meet");
    expect(app.querySelector(".hyc-phase-lead")?.textContent).toBe("Phase 2 · Meet");
    expect([...lists[1]!.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["✓", "2.2"]);
    expect(lists[1]!.querySelector("[aria-current] .hyc-label")?.textContent).toBe("Decide");
    const after = app.querySelector(".hyc-phase-after :is(a, button)");
    expect(after?.textContent).toBe("Next: Act →");
  });

  it("draws no lead or next link without a current phase or a safe next path", async () => {
    for (const phases of [
      [{ label: "Plan", path: "/plan" }, { label: "Meet", path: "/meet" }],
      [{ label: "Plan", state: "current" }, { label: "Meet", path: "javascript:alert(1)" }],
      [{ label: "Plan", state: "done" }, { label: "Meet", state: "current" }],
    ]) {
      const page = session();
      page.blocks = [{ id: "nav", type: T.steps, props: { phases, steps: [{ label: "Discuss", state: "current" }] } }];
      page.markup = [];
      const { app } = await mount(page);
      expect(app.querySelector(".hyc-phase-after")).toBeNull();
      document.body.replaceChildren();
    }
    const page = session();
    page.blocks = [{ id: "nav", type: T.steps, props: { phases: [{ label: "Plan" }], steps: [{ label: "Discuss" }] } }];
    page.markup = [];
    const { app } = await mount(page);
    expect(app.querySelector(".hyc-phase-lead")).toBeNull();
    expect(app.querySelectorAll(".hyc-phases ol")[1]!.getAttribute("aria-label")).toBe("Steps");
  });

  it("bounds layout even with cycles, unknown endpoints and duplicate ids", () => {
    const nodes = ["a", "b", "a"].map((id) => ({ id, label: id, region: "", detail: "" }));
    const edges = [["a","b"], ["b","a"], ["b","c"]].map(([from, to]) => ({ from: from!, to: to!, label: "" }));
    const graph = diagramLayout({ nodes, edges });
    expect(graph.edges).toHaveLength(2);
    expect(graph.positions.size).toBe(2);
    expect(graph.positions.get("b")!.x).toBeGreaterThan(graph.positions.get("a")!.x);
  });
});
