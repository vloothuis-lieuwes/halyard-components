import { Renderers } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it } from "vitest";
import { registerComponents } from "../src/register";
import { CATALOG, T } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { mount } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("registry", () => {
  const r = registerComponents(new Renderers());

  it("draws every vocabulary type and the baseline", () => {
    for (const n of CATALOG.caps()) expect(r.draws(CATALOG.kind(n)!, n), n).toBe(true);
    for (const n of [T.entry]) expect(r.draws("block", n)).toBe(true);
    expect(r.draws("markup", T.section)).toBe(true);
    expect(r.draws("link", T.related)).toBe(true);
    expect(r.draws("lens", "halyard-components.gantt@1")).toBe(false);
    expect(r.draws("block", "halyard-components.card@2")).toBe(false);
  });

  it("builds caps from what it draws, without the baseline", () => {
    const caps = r.caps.filter((n) => n.startsWith("halyard-components.") || (!n.endsWith("edit@1") && !n.endsWith("nav@1")));
    expect([...caps].sort()).toEqual([...CATALOG.caps()].sort());
    expect(caps).not.toContain(T.entry);
    expect(caps).toEqual(expect.arrayContaining([T.surface, T.shade]));
  });

  it("claims the region types with their placement, rule, pages, transient and phone form", () => {
    expect(r.caps).toEqual(expect.arrayContaining([T.flyout, T.inspector, T.area]));
    expect(r.regionOptions(T.flyout)).toEqual({ placement: "overlay", rule: "reset", pages: 2, transient: true, tools: expect.any(Function) });
    const bind = r.regionOptions(T.area)!.area!;
    const detail = bind("tasks-detail", { initial: "select", presentation: { slim: "drill", expanded: "inline" } })!;
    expect(detail).toMatchObject({ block: "tasks-detail", type: T.entry, initialAction: "select" });
    expect([320, 420, 839, 840, 1200].map(detail.drill)).toEqual([true, true, true, false, false]);
    expect(bind("tasks-list", {})!.drill(320)).toBe(false);
    const inspector = r.regionOptions(T.inspector)!;
    expect(inspector).toMatchObject({ placement: "trailing", rule: "push", narrow: "sheet" });
    // On a phone the inspector is a sheet behind a button named by its label.
    expect(inspector.sheetLabel?.({ label: "Details" })).toBe("Details");
  });
});

describe("unsupported types", () => {
  it("draws a block of an unknown type as a placeholder with its label", async () => {
    const page = fixturePage("board.json");
    page.blocks[1] = { ...page.blocks[1]!, type: "halyard-components.widget@3" };
    const { app } = await mount(page);
    expect(app.querySelector(".hy-board")).not.toBeNull();
    const text = app.textContent ?? "";
    expect(text).toContain("Write docs");
    expect(text).toContain("halyard-components.widget@3");
  });

  it("marks markup and links of an unknown kind in the outline", async () => {
    const page = fixturePage("outline.json");
    page.markup = [...(page.markup ?? []), { id: "m", kind: "halyard-components.swim@1", label: "Swim", at: page.blocks[0]!.id }];
    page.links = [...(page.links ?? []), { id: "l9", kind: "halyard-components.blocks@1", label: "Blocks", from: page.blocks[0]!.id, to: page.blocks[1]!.id }];
    const { app } = await mount(page);
    expect(app.textContent).toContain("halyard-components.swim@1");
    expect(app.textContent).toContain("halyard-components.blocks@1");
  });

  it.each(["board.json", "timeline.json", "item.json", "table.json"])("%s: draws entry blocks in the lens", async (file) => {
    const page = fixturePage(file);
    page.blocks = page.blocks.map((b) => ({ id: b.id, type: T.entry, label: b.label, props: { text: "plain" } }));
    const { app } = await mount(page);
    expect(app.querySelector(".hy-unsupported")).toBeNull();
    for (const b of page.blocks) expect(app.textContent).toContain(b.label);
  });
});
