import { afterEach, describe, expect, it } from "vitest";
import { loadFixtures, type Fixture } from "./fixtures";
import { mount } from "./harness";

const fixtures = loadFixtures();

afterEach(() => {
  document.body.innerHTML = "";
});

/** The titles and details of an outline (core spec 13). */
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

const LENS_CLASS: Record<string, string> = {
  "halyard-components.board@1": ".hy-board",
  "halyard-components.timeline@1": ".hy-timeline",
  "halyard-components.item@1": ".hy-item",
  "halyard-components.table@1": ".hy-table",
  "halyard-components.menu@1": ".hy-menu-nav, .hy-menu-lens, nav",
  "halyard-components.calendar@1": ".hy-calendar",
  "halyard-components.dashboard@1": ".hy-dashboard",
  "halyard-components.thread@1": ".hy-thread",
};

describe("fixtures", () => {
  it.each(fixtures.map((f) => [f.file, f] as const))("%s: draws every outline title, in the lens when its shape allows", async (_file, f: Fixture) => {
    const { app } = await mount(structuredClone(f.page));
    const page = app.querySelector(".hy-page")!;
    const text = (page.textContent ?? "").replace(/\s+/g, " ");
    // An input's outline title is its label and value (core 13); the value is in the control, not the text.
    const inputs = new Map<string, string>();
    for (const b of f.page.blocks) {
      if (b.type !== "halyard.input@1") continue;
      const value = (b.props as { value?: unknown } | undefined)?.value;
      inputs.set(value === undefined || value === "" ? b.label! : `${b.label}: ${String(value)}`, b.label!);
    }
    for (const t of outlineContent(f.outline).titles) expect(text, t).toContain(inputs.get(t) ?? t);
    const lens = f.page.lens ? LENS_CLASS[f.page.lens] : undefined;
    if (lens && f.check === "ok") expect(page.querySelector(lens), lens).not.toBeNull();
    // A lens that cannot draw the page's shape falls back to the list.
    if (lens && f.check !== "ok") expect(page.querySelector(".hy-blocks, .hy-empty")).not.toBeNull();
  });
});
