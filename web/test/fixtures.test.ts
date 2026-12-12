import { afterEach, describe, expect, it } from "vitest";
import { loadFixtures, type Fixture } from "./fixtures";
import { mount, settle } from "./harness";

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
    // A closed part hides its children until the user opens it (vocabulary 2): open them all.
    for (let i = 0; i < 20; i++) {
      const closed = [...app.querySelectorAll<HTMLButtonElement>('button.hy-fold[aria-expanded="false"]')];
      if (closed.length === 0) break;
      closed.forEach((b) => b.click());
      await settle(app);
    }
    const page = app.querySelector(".hy-page")!;
    const text = (page.textContent ?? "").replace(/\s+/g, " ");
    // An input's outline title is its label and value (core 13); the value is in the control, not the text.
    const labels = f.page.blocks.filter((b) => b.type === "halyard.input@1").map((b) => b.label!);
    const asInput = (t: string): string => labels.find((l) => t === l || t.startsWith(`${l}: `)) ?? t;
    // A lens draws a page form as its own controls (vocabulary 5.1), and a form may leave out a label that equals the page title (core 6.5).
    const forms = (f.page.markup ?? []).filter((m) => m.kind === "halyard.form@1" && !m.parent);
    const pageForms = new Set(forms.map((m) => m.label));
    // In a lens, the inputs of such a form are toolbar controls, named by their accessible names.
    const inLens = new Set<string>();
    if (f.page.lens && f.page.lens !== "halyard-components.item@1")
      for (const m of forms) {
        let on = false;
        for (const b of f.page.blocks) {
          if (b.id === m.start) on = true;
          if (on && b.type === "halyard.input@1") inLens.add(b.label!);
          if (b.id === m.end) break;
        }
      }
    // The outline text names an unlabelled block by its id (core 13); a client never shows or announces an id (core 3).
    const unlabelled = new Set(f.page.blocks.filter((b) => !b.label).map((b) => b.id));
    const named = [...page.querySelectorAll("[aria-label], [title]")].flatMap((e) => [e.getAttribute("aria-label"), e.getAttribute("title")]);
    for (const t of outlineContent(f.outline).titles) {
      if (unlabelled.has(t)) {
        expect(text, `id ${t} on screen`).not.toContain(t);
        expect(named, `id ${t} as a name`).not.toContain(t);
        continue;
      }
      if (pageForms.has(t) || t === f.page.title || inLens.has(asInput(t))) continue;
      expect(text, t).toContain(asInput(t));
    }
    const lens = f.page.lens ? LENS_CLASS[f.page.lens] : undefined;
    if (lens && f.check === "ok") expect(page.querySelector(lens), lens).not.toBeNull();
    // A lens that cannot draw the page's shape falls back to the list.
    if (lens && f.check !== "ok") expect(page.querySelector(".hy-blocks, .hy-empty")).not.toBeNull();
  });
});
