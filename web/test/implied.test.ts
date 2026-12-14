import type { Markup, Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { labelIcons, T } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { mount } from "./harness";

const IMPLIED = [{ name: T.implied }];
const page = (): Page => fixturePage("widgets/item-implied-labels.json");
const markup = (p: Page, id: string): Markup => p.markup!.find((m) => m.id === id)!;
const show = async (p: Page) => (await mount(p)).app;
const text = (e: Element | null | undefined): string => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

afterEach(() => {
  document.body.innerHTML = "";
});

describe("implied@1 (vocabulary 8.4)", () => {
  it("hides a form label for the eye only and keeps it as heading and name", async () => {
    const app = await show(page());
    const form = app.querySelector('.hyc-form-implied form[data-hy-form="form:review"]')!;
    expect(form.getAttribute("aria-label")).toBe("Request a review");
    const head = app.querySelector(".hyc-form-implied > .hy-markup > .hy-form > .hy-markup-header")!;
    expect(head.getAttribute("role")).toBe("heading");
    expect(text(head.querySelector(":scope > .hy-content"))).toBe("Request a review");
    expect([...form.querySelectorAll("button")].map(text)).toContain("Request a review");
  });

  it("hides the label of a group in a form, and of a section, as headings", async () => {
    const p = page();
    markup(p, "s:main").decor = IMPLIED;
    const app = await show(p);
    const group = app.querySelector('.hy-mhead[data-hy-markup="g:who"] .hy-mtitle')!;
    expect(group.classList).toContain("hyc-implied");
    expect(text(group)).toBe("Reviewer and date");
    const section = app.querySelector('.hy-mhead[data-hy-markup="s:main"] h2.hy-mtitle')!;
    expect(section.classList).toContain("hyc-implied");
    expect(text(section)).toBe("Review");
  });

  it("hides the label of a page form above the body", async () => {
    const p = page();
    p.markup = p.markup!.filter((m) => m.id !== "s:main");
    delete markup(p, "form:review").parent;
    const app = await show(p);
    expect(app.querySelector('.hyc-page-forms .hyc-form-implied form[data-hy-form="form:review"]')).not.toBeNull();
  });

  it("draws the form label when an input has the same label", async () => {
    const p = page();
    p.blocks!.find((b) => b.id === "in:note")!.label = " Request a review ";
    const app = await show(p);
    expect(app.querySelector(".hyc-form-implied")).toBeNull();
  });

  it("draws a form label that equals an implied section label", async () => {
    const p = page();
    markup(p, "s:main").label = "Request a review";
    markup(p, "s:main").decor = IMPLIED;
    delete markup(p, "form:review").decor;
    const app = await show(p);
    expect(app.querySelector(".hyc-form-repeats-section, .hyc-form-implied")).toBeNull();
  });

  it("draws the label of a part with a twisty, and keeps the count and actions of any part", async () => {
    const p = page();
    const group = (decor?: Markup["decor"], collapsed?: boolean): Markup =>
      ({ id: "g", kind: T.group, label: "Requests", start: "req", end: "req", parent: "s:main", props: { count: 3, ...(collapsed ? { collapsed } : {}) }, ...(decor ? { decor } : {}) }) as Markup;
    p.markup = [p.markup![0]!, group(IMPLIED), ...p.markup!.slice(1)];
    p.actions!.push({ id: "add", kind: "submit", label: "Add request", scope: { level: "markup", target: "g" } } as never);
    let app = await show(p);
    let head = app.querySelector('.hy-mhead[data-hy-markup="g"]')!;
    expect(head.querySelector(".hyc-implied")).not.toBeNull();
    expect(text(head.querySelector(".hy-count"))).toBe("3");
    expect(text(head)).toContain("Add request");
    document.body.innerHTML = "";
    p.markup![1] = group(IMPLIED, true);
    app = await show(p);
    head = app.querySelector('.hy-mhead[data-hy-markup="g"]')!;
    expect(head.querySelector(".hy-fold")).not.toBeNull();
    expect(head.querySelector(".hyc-implied")).toBeNull();
  });

  it("draws the label on an item page that is drawn as the outline", async () => {
    const p = page();
    delete p.subject;
    const app = await show(p);
    expect(app.querySelector("hyc-item")).toBeNull();
    expect(app.querySelector('.hy-mhead[data-hy-markup="g:who"]')).not.toBeNull();
    expect(app.querySelector(".hyc-implied, .hyc-form-implied")).toBeNull();
  });

  it("draws the label outside the item lens", async () => {
    const p = page();
    delete p.lens;
    const app = await show(p);
    expect(app.querySelector('.hy-mhead[data-hy-markup="g:who"]')).not.toBeNull();
    expect(app.querySelector(".hyc-implied, .hyc-form-implied")).toBeNull();
  });
});

describe("label icons (vocabulary 8)", () => {
  const dt = (app: Element, field: string): Element => app.querySelector(`[data-hy-block="req"] .hy-field[data-field="${field}"] dt`)!;

  it("draws the icon in place of the label, named and titled by it", async () => {
    const app = await show(page());
    for (const [field, label] of [["reviewer", "Reviewer"], ["version", "Version"]] as const) {
      const el = dt(app, field);
      expect(text(el)).toBe("");
      expect(el.getAttribute("title")).toBe(label);
      expect(el.querySelector('svg[role="img"]')?.getAttribute("aria-label")).toBe(label);
    }
    expect(text(dt(app, "due"))).toBe("Due date");
    expect(text(app.querySelector('[data-hy-block="req"] .hy-field[data-field="reviewer"] dd'))).toContain("Ada Jansen");
  });

  it("draws the label for an unknown icon", async () => {
    const p = page();
    p.blocks![0]!.decor = [{ name: T.looks, props: { looks: [{ key: "reviewer", icon: "constructor" }] } }];
    const app = await show(p);
    expect(text(dt(app, "reviewer"))).toBe("Reviewer");
  });

  it("gives no icon to fields that share one, and reads the first entry of a key", () => {
    const look = (key: string, icon: string) => ({ key, icon, tone: "neutral" as const });
    const fields = [{ field: "a" }, { field: "b" }, { field: "c" }, { field: "" }, {}];
    const icons = labelIcons([look("a", "user"), look("a", "tag"), look("b", "user"), look("c", "clock"), look("", "bell")], fields, () => true);
    expect([...icons]).toEqual([["c", "clock"]]);
  });
});
