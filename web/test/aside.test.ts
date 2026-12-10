import type { Page } from "@sourcehaven/halyard";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { afterEach, describe, expect, it } from "vitest";
import { leadingAsides, MAX_LIFTED, wellFormed } from "../src/aside";
import type { ItemElement } from "../src/item";
import { fixturePage } from "./fixtures";
import { mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const text = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
/** The actions in el, by their data-action id. */
const buttons = (el: Element | null | undefined): string[] => [...(el?.querySelectorAll<HTMLElement>("button[data-action]") ?? [])].map((b) => b.dataset["action"]!);
/** Clicks the action with id in el. */
const press = (el: Element | null, id: string): void => el!.querySelector<HTMLElement>(`button[data-action="${id}"]`)!.click();

/** Draws the item lens as if its area were expanded or wider. */
async function widen(app: HalyardAppElement): Promise<void> {
  const el = app.querySelector<ItemElement>("hyc-item")!;
  el.nav.wide = true;
  el.requestUpdate();
  await settle(app);
}

type N = { markup?: { id: string; kind: string; label?: string }; block?: { id: string; type: string; label?: string }; children: N[] };
const aside = (id: string, ...children: N[]): N => ({ markup: { id, kind: "halyard-components.aside@1" }, children });
const block = (id: string, type = "halyard-components.record@1"): N => ({ block: { id, type }, children: [] });

describe("aside@1 (vocabulary 11.9)", () => {
  it("knows well-formed and leading asides", () => {
    const grid: N = { markup: { id: "g", kind: "halyard-components.grid@1" }, children: [block("b")] };
    const labelledGrid: N = { markup: { id: "g", kind: "halyard-components.grid@1", label: "Grid" }, children: [block("b")] };
    const section: N = { markup: { id: "s", kind: "halyard.section@1" }, children: [block("b")] };
    expect(wellFormed(aside("a", block("b"), grid) as never)).toBe(true);
    expect(wellFormed(aside("a", block("in", "halyard.input@1")) as never)).toBe(false);
    expect(wellFormed(aside("a", labelledGrid) as never)).toBe(false);
    expect(wellFormed(aside("a", section) as never)).toBe(false);
    expect(wellFormed(aside("a", aside("b")) as never)).toBe(false);
    // Only asides with only asides before them lead; a malformed one ends the run.
    const ids = (ns: N[]) => leadingAsides(ns as never).map((n) => n.markup!.id);
    expect(ids([aside("a"), aside("b"), block("x"), aside("c")])).toEqual(["a", "b"]);
    expect(ids([block("x"), aside("a")])).toEqual([]);
    expect(ids([aside("a"), aside("bad", block("in", "halyard.input@1")), aside("c")])).toEqual(["a"]);
    expect(ids(Array.from({ length: MAX_LIFTED + 3 }, (_, i) => aside(`a${i}`)))).toHaveLength(MAX_LIFTED);
  });

  it("draws the aside in place when narrow, with its form's buttons after the form", async () => {
    const { app } = await mount(fixturePage("item-aside.json"));
    expect(app.querySelector(".hyc-asides")).toBeNull();
    const item = app.querySelector(".hy-item")!;
    const box = item.querySelector<HTMLElement>(":scope > .hyc-aside")!;
    // A group, not a region: the side column is the one landmark.
    expect(box.getAttribute("role")).toBe("group");
    expect(box.getAttribute("aria-label")).toBe("Waiting for review");
    // The heading repeats the card's label, so the lens leaves it out.
    expect(box.querySelector(".hyc-aside-title")).toBeNull();
    expect(text(box)).toContain("Mark Jansen");
    // Request review names the form: drawn after it. Cancel names none: it stays.
    expect(buttons(box)).toEqual(["cancel"]);
    const moved = item.querySelector(".hyc-form-moved")!;
    expect(buttons(moved)).toEqual(["request"]);
    expect(moved.previousElementSibling?.querySelector("form")).not.toBeNull();
    // The aside comes first, as the server sent it.
    expect(item.firstElementChild).toBe(box);
  });

  it("lifts the leading aside into one landmark before the body when wide", async () => {
    const { app } = await mount(fixturePage("item-aside.json"));
    await widen(app);
    const frame = app.querySelector(".hyc-nav--wide")!;
    const side = frame.querySelector(":scope > .hyc-side")!;
    const landmarks = app.querySelectorAll("aside");
    expect(landmarks).toHaveLength(1);
    const column = side.querySelector(":scope > aside.hyc-asides")!;
    expect(column.getAttribute("aria-label")).toBe("Details");
    expect(column.querySelector('.hyc-aside[role="group"]')?.getAttribute("aria-label")).toBe("Waiting for review");
    expect(buttons(column)).toEqual(["request", "cancel"]);
    // The side column comes before the body in the DOM, the asides above the contents.
    expect(side.compareDocumentPosition(frame.querySelector(".hyc-nav-main")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(column.nextElementSibling?.matches("nav.hyc-nav-aside")).toBe(true);
    const main = frame.querySelector(".hyc-nav-main")!;
    expect(main.querySelector(".hyc-aside")).toBeNull();
    expect(main.querySelector(".hyc-form-moved")).toBeNull();
    expect(text(main)).not.toContain("Waiting for review");
  });

  it("leaves asides out of the contents", async () => {
    const { app } = await mount(fixturePage("item-aside.json"));
    await widen(app);
    const el = app.querySelector<ItemElement>("hyc-item")!;
    el.nav.recount();
    await settle(app);
    expect([...app.querySelectorAll(".hyc-nav-entry")].map((e) => text(e))).toEqual(["Purpose", "Legal basis"]);
  });

  it("sends the form's values from a button in the aside, with the form as subject", async () => {
    const { app, server } = await mount(fixturePage("item-aside.json"));
    await widen(app);
    press(app.querySelector(".hyc-asides"), "request");
    await settle(app);
    expect(server.submits).toHaveLength(1);
    const s = server.submits[0]!;
    expect(s.action).toBe("request");
    expect(s.subject).toBe("form:review");
    expect(s.values).toMatchObject({ owner: "mark", team: "shared", version: "0.2", due: "2026-12-12" });
  });

  it("sends a plain markup action of the aside with the aside as subject and no values", async () => {
    const { app, server } = await mount(fixturePage("item-aside.json"));
    await widen(app);
    press(app.querySelector(".hyc-asides"), "cancel");
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "cancel", subject: "status" });
    expect(server.submits[0]!.values).toBeUndefined();
  });

  it("keeps the side column on a tab without asides", async () => {
    const { app } = await mount(fixturePage("item-aside.json"));
    await widen(app);
    app.querySelector<HTMLElement>('[data-tab="tab:data"]')!.click();
    await settle(app);
    expect(app.querySelector(".hyc-nav--wide > .hyc-side")).not.toBeNull();
    expect(app.querySelector(".hyc-asides")).toBeNull();
  });

  it("draws the side column for asides without the reading aids", async () => {
    const page = fixturePage("item-aside.json");
    page.props = {};
    const { app } = await mount(page);
    expect(app.querySelector(".hyc-nav-bar")).toBeNull();
    await widen(app);
    expect(app.querySelector(".hyc-nav--wide .hyc-asides .hyc-aside[role=group]")).not.toBeNull();
    expect(app.querySelector("nav.hyc-nav-aside")).toBeNull();
  });

  it("draws a malformed aside in place as a section, also when wide", async () => {
    const page = fixturePage("item-aside.json");
    // The aside now holds the form's inputs.
    page.markup = page.markup!.map((m) => (m.id === "status" ? { ...m, end: "in:desc" } : m.id === "form:review" ? { ...m, parent: "status" } : m));
    const { app } = await mount(page);
    await widen(app);
    expect(app.querySelector(".hyc-asides")).toBeNull();
    expect(app.querySelector(".hyc-aside")).toBeNull();
    const section = app.querySelector<HTMLElement>('.hyc-nav-main [data-hy-section="status"]')!;
    expect(section).not.toBeNull();
    expect(section.querySelector("form")).not.toBeNull();
  });

  it("draws an unlabelled aside as layout: no heading, no group name", async () => {
    const page: Page = fixturePage("item-aside.json");
    page.markup = page.markup!.map((m) => (m.id === "status" ? { ...m, label: "" } : m));
    page.actions = [];
    const { app } = await mount(page);
    await widen(app);
    const box = app.querySelector(".hyc-asides > .hyc-aside")!;
    expect(box.hasAttribute("role")).toBe(false);
    expect(box.hasAttribute("aria-label")).toBe(false);
    expect(text(box)).toContain("Waiting for review");
  });

  it("does not offer a button whose form is in another tab", async () => {
    const page = fixturePage("item-aside.json");
    // The aside moves to the Data tab; its form stays in Review.
    page.blocks.push({ id: "note", type: "halyard-components.record@1", label: "Note" });
    page.markup = [
      ...page.markup!.map((m) => (m.id === "tab:data" ? { ...m, start: "note", props: { open: true } } : m.id === "tab:review" ? { ...m, props: {} } : m.id === "status" ? { ...m, parent: "tab:data", start: "note", end: "note" } : m)),
    ];
    page.blocks = [page.blocks.at(-1)!, ...page.blocks.slice(0, -1)];
    const { app } = await mount(page);
    await widen(app);
    expect(buttons(app.querySelector(".hyc-asides"))).toEqual(["cancel"]);
  });

  it("offers a button for a page form on a page without tabs", async () => {
    const page = fixturePage("item-aside.json");
    // No tabs: the form is a page form, drawn above the body.
    page.markup = page.markup!.filter((m) => !m.id.startsWith("tab:")).map((m) => (m.parent?.startsWith("tab:") ? { ...m, parent: undefined } : m));
    // The aside leads the body.
    page.blocks = page.blocks.filter((b) => b.id !== "R-7");
    const { app, server } = await mount(page);
    // In place, a page form's button stays in the aside: the form stands above the body.
    expect(buttons(app.querySelector(".hy-item > .hyc-aside"))).toEqual(["request", "cancel"]);
    await widen(app);
    expect(buttons(app.querySelector(".hyc-asides"))).toEqual(["request", "cancel"]);
    press(app.querySelector(".hyc-asides"), "request");
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "request", subject: "form:review" });
  });

  it("keeps the change stepper when the only diff is in a lifted aside", async () => {
    const page = fixturePage("item-aside.json");
    page.props = { navigate: ["changes"] };
    page.blocks.splice(2, 0, { id: "d", type: "halyard-components.diff@1", label: "Change", props: { hunks: [{ op: "insert", text: "x" }] } });
    page.markup = page.markup!.map((m) => (m.id === "status" ? { ...m, end: "d" } : m));
    const { app } = await mount(page);
    await widen(app);
    expect(app.querySelector(".hyc-asides .hy-diff, .hyc-asides [data-hy-block]")).not.toBeNull();
    expect(app.querySelector('.hyc-nav-bar [data-hyc-step="next"]')).not.toBeNull();
  });

  it("checks the form of a button in an open nested tab, and of a malformed aside", async () => {
    const page = fixturePage("item-aside.json");
    // Nested tabs inside the review tab: the aside and its form share the open one.
    page.blocks.push({ id: "other", type: "halyard-components.record@1", label: "Other" });
    page.markup = [
      ...page.markup!,
      { id: "in:a", kind: "halyard-components.tab@1", label: "A", parent: "tab:review", start: "req", end: "in:desc", props: { open: true } },
      { id: "in:b", kind: "halyard-components.tab@1", label: "B", parent: "tab:review", start: "t:purpose", end: "other" },
    ].map((m) => (m.id === "status" || m.id === "form:review" ? { ...m, parent: "in:a" } : m.id === "s:purpose" || m.id === "s:basis" ? { ...m, parent: "in:b" } : m));
    page.markup = page.markup.map((m) => (m.id === "tab:review" ? { ...m, end: "other" } : m));
    const { app } = await mount(page);
    expect(buttons(app.querySelector(".hyc-aside"))).toEqual(["cancel"]);
    expect(buttons(app.querySelector(".hyc-form-moved"))).toEqual(["request"]);
  });

  it("does not offer a malformed aside's button whose form is in a closed tab", async () => {
    const page = fixturePage("item-aside.json");
    page.blocks.push({ id: "in:x", type: "halyard.input@1", label: "X", props: { name: "x" } });
    page.markup = page.markup!.map((m) =>
      m.id === "tab:data" ? { ...m, end: "in:x", props: { open: true } } : m.id === "tab:review" ? { ...m, props: {} } : m.id === "status" ? { ...m, parent: "tab:data", start: "in:x", end: "in:x" } : m,
    );
    page.blocks = [page.blocks[0]!, page.blocks.at(-1)!, ...page.blocks.slice(1, -1)];
    const { app } = await mount(page);
    const head = app.querySelector('[data-hy-section="status"]')!;
    expect(buttons(head)).toEqual(["cancel"]);
  });

  it("draws labels as text", async () => {
    const page = fixturePage("item-aside.json");
    const evil = '<img src=x onerror="alert(1)">';
    page.markup = page.markup!.map((m) => (m.id === "status" ? { ...m, label: evil } : m));
    const { app } = await mount(page);
    await widen(app);
    expect(app.querySelector(".hyc-aside-title")!.textContent).toBe(evil);
    expect(app.querySelector(".hyc-asides img")).toBeNull();
  });
});
