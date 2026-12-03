import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PageView from "../src/components/PageView.vue";
import { loadFixtures, type Fixture } from "./fixtures";

const fixtures = loadFixtures();
const byFile = (f: string): Fixture => fixtures.find((x) => x.file === f)!;

function outlineContent(outline: string): { titles: string[]; details: string[] } {
  const titles: string[] = [];
  const details: string[] = [];
  for (const raw of outline.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("- ") || line.startsWith("# ")) titles.push(line.slice(2).replace(/^! [^:]+: /, ""));
    else if (line.startsWith("> ")) details.push(line.slice(2));
    else if (line.startsWith("link ") || line.startsWith("warning ")) details.push(line.slice(line.indexOf(": ") + 2));
    else if (line.includes(": ")) details.push(line.slice(line.indexOf(": ") + 2));
  }
  return { titles, details };
}

const render = (f: Fixture) => mount(PageView, { props: { page: structuredClone(f.page) } });

describe("PageView", () => {
  it.each(fixtures.map((f) => [f.file, f] as const))("%s: draws the checked lens and every outline title", (_file, f) => {
    const w = render(f);
    expect(w.attributes("data-lens")).toBe(f.check === "ok" && f.page.lens ? f.page.lens : "outline");
    const text = w.text().replace(/\s+/g, " ");
    for (const t of outlineContent(f.outline).titles) expect(text).toContain(t);
    w.unmount();
  });

  it.each(fixtures.filter((f) => f.check !== "ok").map((f) => [f.file, f] as const))(
    "%s: the outline fallback shows the whole outline content",
    (_file, f) => {
      const w = render(f);
      expect(w.attributes("data-lens-problem")).toBe(f.check);
      const text = w.text().replace(/\s+/g, " ");
      const { titles, details } = outlineContent(f.outline);
      for (const t of [...titles, ...details]) expect(text).toContain(t.replace(/ -> /, " → "));
      w.unmount();
    },
  );

  it("outline: highlights, links and warnings", () => {
    const f = byFile("outline.json");
    const w = render(f);
    const text = w.text().replace(/\s+/g, " ");
    for (const t of [...outlineContent(f.outline).titles, ...outlineContent(f.outline).details]) {
      expect(text).toContain(t.replace(/ -> /, " → "));
    }
    expect(w.find(".hy-outline-markup--highlight.hy-tone--attention").exists()).toBe(true);
    expect(w.find(".hy-problems--warning").text()).toContain("partial");
    expect(w.find('[data-action="new"]').exists()).toBe(true);
  });

  it("board: lanes, counts and capabilities", () => {
    const w = render(byFile("board.json"));
    expect(w.findAll(".hy-lane")).toHaveLength(3);
    const ready = w.find('[data-hy-lane="lane:ready"]');
    expect(ready.findAll("[data-hy-block]")).toHaveLength(2);
    expect(ready.find(".hy-more").text()).toBe("+3 more");
    expect(w.find('[data-hy-lane="lane:done"]').classes()).toContain("hy-tone--done");
    const t1 = w.find('[data-hy-block="T-1"]');
    expect(t1.find('[data-field="priority"] [data-action="priority"]').exists()).toBe(true);
    expect(w.find('[data-hy-block="T-3"] [data-field="priority"] [data-action="priority"]').exists()).toBe(false);
    expect(t1.findAll(".hy-badge").map((b) => b.text())).toEqual(["bug", "m"]);
  });

  it("board: swimlanes", () => {
    const w = render(byFile("board-swimlanes.json"));
    expect(w.findAll(".hy-swim")).toHaveLength(3);
    expect(w.find('[data-hy-group="group:low"] [data-hy-lane="lane:low:doing"] [data-hy-block="T-2"]').exists()).toBe(true);
  });

  it("timeline: bars, summaries and dependency arrows", () => {
    const w = render(byFile("timeline.json"));
    expect(w.findAll(".hy-tl-bar")).toHaveLength(3);
    expect(w.findAll(".hy-tl-summary")).toHaveLength(2);
    expect(w.findAll(".hy-tl-arrows path[data-link]")).toHaveLength(2);
    expect(w.find('[data-hy-bar="B-2"]').classes()).toContain("hy-tl-movable");
    expect(w.find('[data-hy-bar="B-1"]').classes()).not.toContain("hy-tl-movable");
  });

  it("item: header, sections and parts", () => {
    const w = render(byFile("item.json"));
    expect(w.find(".hy-item-title").text()).toBe("Fix login");
    expect(w.findAll(".hy-item-section")).toHaveLength(2);
    expect(w.findAll(".hy-item-part")).toHaveLength(2);
    expect(w.find('.hy-item-header [data-action="start"]').exists()).toBe(true);
    expect(w.find('[data-hy-markup="part:blocks"] [data-action="adddep"]').exists()).toBe(true);
    expect(w.find('.hy-toolbar [data-action="wontdo"]').classes()).toContain("hy-act--decline");
  });

  it("table: columns, groups and cells", () => {
    const w = render(byFile("table.json"));
    expect(w.findAll("thead th").map((t) => t.text())).toEqual(["Title", "Status", "Priority", "Effort", "Actions"]);
    expect(w.findAll("tr.hy-row")).toHaveLength(3);
    expect(w.findAll("tr.hy-table-group")).toHaveLength(2);
    expect(w.find('[data-hy-block="T-3"] [data-field="effort"]').text()).toContain("xl");
    expect(w.find('[data-hy-block="T-3"] [data-field="effort"]').classes()).toContain("hy-align--end");
  });

  it("shows an invalid page's error and title only", () => {
    const f = byFile("board.json");
    const page = structuredClone(f.page);
    page.markup = [...(page.markup ?? []), { id: "x", kind: "lane@1", label: "X", start: "T-1" }];
    const w = mount(PageView, { props: { page } });
    expect(w.find(".hy-invalid").text()).toContain("half_range");
    expect(w.find(".hy-page-title").text()).toBe("Board");
    expect(w.find(".hy-lane").exists()).toBe(false);
  });

  it("renders a newer major version as the outline", () => {
    const page = structuredClone(byFile("board.json").page);
    page.halyard = "3.0";
    const w = mount(PageView, { props: { page } });
    expect(w.attributes("data-lens")).toBe("outline");
    expect(w.find(".hy-notice").exists()).toBe(true);
  });
});
