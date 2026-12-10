import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { fixturePage } from "./fixtures";
import { clickText, FakeServer, mount, settle } from "./harness";
import { partFolds } from "../src/vocab";
import { tree } from "@sourcehaven/halyard";

afterEach(() => {
  document.body.innerHTML = "";
});

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const fold = (app: Element, id: string): HTMLButtonElement | null => app.querySelector<HTMLButtonElement>(`[data-hy-markup="${id}"] button.hy-fold`);
const shows = (app: Element, block: string): boolean => app.querySelector(`[data-hy-block="${block}"]`) !== null;

describe("collapsed group@1", () => {
  it("draws closed parts as a heading with a twisty button and hides their children", async () => {
    const { app } = await mount(fixturePage("widgets/item-nested-tree.json"));
    const design = fold(app, "n:design")!;
    expect(design).not.toBeNull();
    expect(design.getAttribute("aria-expanded")).toBe("false");
    expect(design.closest("h3, h4")).not.toBeNull();
    expect(shows(app, "LR-2")).toBe(false);
    // An open part shows its children and its count with what is not on the page.
    expect(fold(app, "n:build")!.getAttribute("aria-expanded")).toBe("true");
    expect(shows(app, "LR-3")).toBe(true);
    expect(text(app.querySelector('[data-hy-markup="n:build"] .hy-more'))).toContain("2");
    // Nested parts open on their own.
    expect(shows(app, "LR-5")).toBe(true);
    expect(fold(app, "n:frontend")!.getAttribute("aria-expanded")).toBe("false");
    expect(shows(app, "LR-6")).toBe(false);
    // The count stays in a closed heading.
    expect(text(app.querySelector('[data-hy-markup="n:release"] .hy-count'))).toBe("1");
  });

  it("opens and closes on a click, and a closed parent hides open children", async () => {
    const { app } = await mount(fixturePage("widgets/item-nested-tree.json"));
    fold(app, "n:design")!.click();
    await settle(app);
    expect(fold(app, "n:design")!.getAttribute("aria-expanded")).toBe("true");
    expect(shows(app, "LR-2")).toBe(true);
    fold(app, "n:build")!.click();
    await settle(app);
    expect(shows(app, "LR-3")).toBe(false);
    expect(shows(app, "LR-5")).toBe(false);
    expect(fold(app, "n:backend")).toBeNull();
    fold(app, "n:build")!.click();
    await settle(app);
    expect(shows(app, "LR-5")).toBe(true);
  });

  it("keeps the user's choice through a frame until the frame changes the prop", async () => {
    const server = new FakeServer();
    const page = fixturePage("widgets/item-accordion.json");
    page.actions = [{ id: "refresh", kind: "submit", label: "Refresh", scope: { level: "page" } }];
    const contract = (collapsed: boolean, label: string) => ({ ...page.markup!.find((m) => m.id === "p:contract")!, label, props: { collapsed } });
    let next = contract(true, "Contract");
    let pos = 1;
    server.answer = async () => ({ outcome: "stored", frame: { base: `p${pos}`, position: `p${++pos}`, patch: { markup: [next] } } });
    const { app } = await mount(page, server);
    expect(shows(app, "contract")).toBe(false);
    fold(app, "p:contract")!.click();
    await settle(app);
    expect(shows(app, "contract")).toBe(true);
    // Same prop, other label: the user's choice holds.
    next = contract(true, "Contract terms");
    clickText(app, "button", "Refresh");
    await settle(app);
    expect(text(fold(app, "p:contract"))).toBe("Contract terms");
    expect(shows(app, "contract")).toBe(true);
    // The prop changes to open, then back to closed: the part closes.
    next = contract(false, "Contract terms");
    clickText(app, "button", "Refresh");
    await settle(app);
    next = contract(true, "Contract terms");
    clickText(app, "button", "Refresh");
    await settle(app);
    expect(fold(app, "p:contract")!.getAttribute("aria-expanded")).toBe("false");
    expect(shows(app, "contract")).toBe(false);
  });

  it("never hides an input: a part that holds one draws open with no twisty", async () => {
    const page: Page = fixturePage("widgets/item-accordion.json");
    page.blocks.push({ id: "in:note", type: "halyard.input@1", label: "Note", props: { name: "note", input: "text" } });
    page.markup!.push(
      { id: "p:note", kind: "halyard-components.group@1", label: "Notes", start: "in:note", end: "in:note", props: { collapsed: true } },
      { id: "f:note", kind: "halyard.form@1", label: "Add a note", parent: "p:note", start: "in:note", end: "in:note" },
    );
    page.actions = [{ id: "save", kind: "submit", label: "Save", weight: "main", form: "f:note", scope: { level: "markup", target: "f:note" } }];
    const { app } = await mount(page);
    expect(fold(app, "p:note")).toBeNull();
    expect(app.querySelector('[data-hy-section="p:note"] input')).not.toBeNull();
    // Other parts still fold.
    expect(fold(app, "p:contract")).not.toBeNull();
  });

  it("draws parts without a closed sibling as before, with no twisty", async () => {
    const { app } = await mount(fixturePage("widgets/item-related.json"));
    expect(app.querySelector("button.hy-fold")).toBeNull();
    expect(shows(app, "TKT-13")).toBe(true);
  });

  it("partFolds: a closed part gives its sibling parts a twisty; inputs and layout never fold", () => {
    const page = fixturePage("widgets/item-accordion.json");
    page.markup!.push({ id: "p:bad", kind: "halyard-components.group@1", label: "Bad", parent: "p:history", start: "h1", end: "h1", props: { collapsed: "yes" } });
    page.markup!.push({ id: "p:layout", kind: "halyard-components.group@1", parent: "p:history", start: "h2", end: "h2", props: { collapsed: true } });
    const root = tree(page);
    const ctx = root.children[1]!;
    expect(partFolds(ctx.children)).toEqual([
      { foldable: true, collapsed: false },
      { foldable: true, collapsed: true },
      { foldable: true, collapsed: true },
    ]);
    // In History: a bad prop reads as open, and a part without a label is layout; no part there is closed.
    const history = ctx.children[2]!;
    expect(partFolds(history.children).map((f) => f.foldable)).toEqual([false, false, false]);
    expect(partFolds(root.children)).toEqual([{ foldable: false, collapsed: false }, { foldable: false, collapsed: false }]);
  });
});
