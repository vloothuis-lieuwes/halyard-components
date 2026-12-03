import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PageView from "../src/components/PageView.vue";
import Unsupported from "../src/components/Unsupported.vue";
import { blockRenderer, caps, lensRenderer, renders } from "../src/registry";
import { CATALOG, T } from "../src/vocab";
import { fixturePage } from "./fixtures";

/** Types of the rela port that the web client does not draw yet. The web renderers empty this list. */
const PENDING: readonly string[] = [
  T.menu, T.calendar, T.dashboard, T.thread,
  T.menuitem, T.switch, T.metric, T.chart, T.message, T.diff, T.log, T.flow, T.avatars,
  T.tab, T.tile, T.download,
];

describe("registry", () => {
  it("draws every vocabulary type and the baseline", () => {
    for (const n of [...CATALOG.caps(), T.entry, T.section, T.related]) expect(renders(n), n).toBe(!PENDING.includes(n));
    expect(renders("gantt@1")).toBe(false);
    expect(renders("card@2")).toBe(false);
    expect(lensRenderer(T.board)).not.toBeNull();
    expect(lensRenderer("gantt@1")).toBeNull();
    expect(blockRenderer("gantt@1")).toBe(Unsupported);
    expect(blockRenderer(T.card)).not.toBe(Unsupported);
  });

  it("builds caps from what it draws, without the baseline", () => {
    expect(caps()).toEqual(CATALOG.caps().filter((n) => !PENDING.includes(n)));
    expect(caps()).not.toContain(T.entry);
    expect(caps()).toEqual(expect.arrayContaining([T.surface, T.shade]));
  });
});

describe("unsupported types", () => {
  it("draws a block of an unknown type as a placeholder with its label", () => {
    const page = fixturePage("board.json");
    page.blocks[1] = { ...page.blocks[1]!, type: "widget@3" };
    const w = mount(PageView, { props: { page } });
    expect(w.attributes("data-lens")).toBe(T.board);
    const b = w.find('[data-hy-block="T-2"]');
    expect(b.classes()).toContain("hy-unsupported");
    expect(b.text()).toContain("Write docs");
    expect(b.text()).toContain("unsupported widget@3");
    w.unmount();
  });

  it("marks markup and links of an unknown kind in the outline", () => {
    const page = fixturePage("outline.json");
    page.markup = [...(page.markup ?? []), { id: "m", kind: "swim@1", label: "Swim", at: page.blocks[0]!.id }];
    page.links = [...(page.links ?? []), { id: "l9", kind: "blocks@1", label: "Blocks", from: page.blocks[0]!.id, to: page.blocks[1]!.id }];
    const w = mount(PageView, { props: { page } });
    expect(w.attributes("data-lens")).toBe("outline");
    expect(w.text()).toContain("unsupported swim@1");
    expect(w.text()).toContain("unsupported blocks@1");
    w.unmount();
  });

  it.each(["board.json", "timeline.json", "item.json", "table.json"])("%s: draws entry blocks in the lens", (file) => {
    const page = fixturePage(file);
    page.blocks = page.blocks.map((b) => ({ id: b.id, type: T.entry, label: b.label, props: { text: "plain" } }));
    const w = mount(PageView, { props: { page } });
    expect(w.attributes("data-lens")).toBe(page.lens);
    expect(w.find(".hy-unsupported").exists()).toBe(false);
    for (const b of page.blocks) expect(w.text()).toContain(b.label);
    w.unmount();
  });
});
