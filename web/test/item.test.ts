import { readFileSync } from "node:fs";
import type { Page } from "@sourcehaven/halyard";
import type { FileTransport } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it } from "vitest";
import { registerItem } from "../src/item";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const show = (page: Page, files?: FileTransport) =>
  mount(page, new FakeServer(), { ...(files ? { files } : {}), setup: (app) => registerItem(app.renderers) });
const text = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

describe("halyard-components.item@1", () => {
  it("draws the header, sections and parts", async () => {
    const { app } = await show(fixturePage("item.json"));
    expect(app.querySelector(".hy-lens--item .hy-item")).not.toBeNull();
    expect(text(app.querySelector(".hy-item-title"))).toBe("Fix login");
    expect(text(app.querySelector(".hy-item-eyebrow .hy-key"))).toBe("T-1");
    expect(app.querySelectorAll(".hy-item-section")).toHaveLength(2);
    expect(app.querySelectorAll(".hy-item-part")).toHaveLength(2);
    expect(app.querySelector('.hy-item-header [data-action="start"]')).not.toBeNull();
    expect(app.querySelector('[data-hy-markup="part:blocks"] [data-action="adddep"]')).not.toBeNull();
    expect(text(app.querySelector('[data-hy-section="sec:about"] .hy-markdown strong'))).toBe("cannot");
    expect(app.querySelector('[data-hy-section="part:deps"] [data-hy-block="dep:T-2"]')).not.toBeNull();
  });

  it("wraps the header block in its surface", async () => {
    const { app } = await show(fixturePage("item.json"));
    const box = app.querySelector('.hy-decor-box[data-hy-decor="halyard-components.surface@1"]')!;
    expect(box.classList).toContain("hy-surface--card");
    expect(box.querySelector('.hy-item-header[data-hy-block="header"]')).not.toBeNull();
  });

  it("makes the first header field action the value itself and runs it without values", async () => {
    const { app, server } = await show(fixturePage("item.json"));
    const edit = app.querySelector<HTMLButtonElement>('.hy-item-header [data-field="priority"] button.hy-field-edit')!;
    expect(edit.getAttribute("data-action")).toBe("priority");
    edit.click();
    await settle(app);
    // A server that needs a value answers needs_input (core 7.2).
    expect(server.submits[0]).toMatchObject({ action: "priority", subject: "header", field: "priority" });
    expect(server.submits[0]!.values).toBeUndefined();
  });

  it("draws coloured header fields as tags", async () => {
    const page = fixturePage("item.json");
    page.blocks[0]!.props = { ...(page.blocks[0]!.props as object), fieldColors: [{ field: "status", color: "green" }] };
    const { app } = await show(page);
    expect(app.querySelector('.hy-item-header [data-field="status"] .hy-tag')!.classList).toContain("hy-tag--green");
  });

  it("selects the header on focus", async () => {
    const { app } = await show(fixturePage("item.json"));
    app.querySelector<HTMLElement>(".hy-item-header")!.focus();
    await settle(app);
    expect(app.querySelector(".hy-item-header")!.classList).toContain("hy-selected");
  });

  it("lists downloads related to the header and fetches them with the file transport, never navigating", async () => {
    const calls: [string, string][] = [];
    const files: FileTransport = {
      upload: async () => "",
      download: async (path: string, name?: string) => void calls.push([path, name ?? ""]),
    };
    const { app, server } = await show(fixturePage("item-tabs.json"), files);
    const before = server.fetched.length;
    app.querySelector<HTMLButtonElement>('[data-link="dl:log"]')!.click();
    await settle(app);
    expect(calls).toEqual([["/s/eng/e/TKT-12/files/login.log", "login.log"]]);
    expect(server.fetched).toHaveLength(before);
  });

  it("draws a download on its file card inside markup, not as a Files section", async () => {
    const files: FileTransport = { upload: async () => "", download: async () => {} };
    const { app } = await show(fixturePage("item-tabs.json"), files);
    expect(app.querySelector(".hy-downloads")).toBeNull();
    const btn = app.querySelector('[data-link="dl:log"]');
    expect(btn?.closest('[data-hy-block="f:log"]')).not.toBeNull();
  });

  it("does not draw view text on an item page", async () => {
    const page = fixturePage("item.json");
    page.props = { header: "x" };
    const { app } = await show(page);
    expect(app.querySelector(".hy-view-text")).toBeNull();
  });

  it("draws a form inside a section as the core client does: autosave inputs, no button for the autosave action", async () => {
    const { app } = await show(fixturePage("item-form.json"));
    expect(app.querySelector(".hy-item")).not.toBeNull();
    expect(app.querySelector(".hy-unsupported-type")).toBeNull();
    const form = app.querySelector<HTMLFormElement>('[data-hy-section="sec:task"] form.hy-form[data-hy-form="form:task"]')!;
    expect(form).not.toBeNull();
    expect(form.classList).toContain("hy-autosave-form");
    expect(form.querySelectorAll(".hy-input.hy-autosave")).toHaveLength(2);
    expect(form.querySelector('[data-action="save:task"]')).toBeNull();
    expect([...form.querySelectorAll("button")].map((b) => text(b))).not.toContain("Save");
  });

  it("hides a form label that repeats its section label but keeps it as the form's name", async () => {
    const page = fixturePage("item-form.json");
    page.markup!.find((m) => m.id === "form:task")!.label = " Task ";
    const { app } = await show(page);
    const form = app.querySelector<HTMLFormElement>('[data-hy-section="sec:task"] .hyc-form-repeats-section form[data-hy-form="form:task"]')!;
    expect(form).not.toBeNull();
    expect(form.getAttribute("aria-label")).toBe(" Task ");
    // The stylesheet hides this label element; its selector follows the core's markup.
    expect(app.querySelector(".hyc-form-repeats-section > .hy-markup > .hy-form > .hy-markup-header > .hy-content")?.textContent?.trim()).toBe("Task");
    expect(form.querySelectorAll(".hy-input.hy-autosave")).toHaveLength(2);
    expect(app.querySelector('[data-hy-section="sec:notes"] .hyc-form-repeats-section')).toBeNull();
    const css = readFileSync(`${import.meta.dirname}/../src/style.css`, "utf8");
    expect(css).toContain(".hyc-form-repeats-section > .hy-markup > .hy-form > .hy-markup-header > .hy-content { display: none; }");
  });

  it("keeps a form label that differs from its section label", async () => {
    const { app } = await show(fixturePage("item-form.json"));
    expect(app.querySelector(".hyc-form-repeats-section")).toBeNull();
    const head = app.querySelector('form[data-hy-form="form:task"] .hy-markup-header');
    expect(text(head!)).toContain("Task details");
  });

  it("sends one autosave change with only that input when the user keeps it", async () => {
    const { app, server } = await show(fixturePage("item-form.json"));
    const status = app.querySelector<HTMLSelectElement>('[data-hy-input="in:status"]')!;
    status.value = "done";
    status.dispatchEvent(new Event("input", { bubbles: true }));
    status.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(app);
    expect(server.submits).toHaveLength(1);
    expect(server.submits[0]).toMatchObject({ action: "save:task", subject: "form:task", values: { status: "done" } });
    expect(Object.keys(server.submits[0]!.values ?? {})).toEqual(["status"]);
  });

  it("draws a plain form inside a section with its button after the last input", async () => {
    const { app, server } = await show(fixturePage("item-form.json"));
    const form = app.querySelector<HTMLFormElement>('[data-hy-section="sec:notes"] form.hy-form[data-hy-form="form:note"]')!;
    expect(form.classList).not.toContain("hy-autosave-form");
    const button = [...form.querySelectorAll<HTMLButtonElement>("button")].find((b) => text(b) === "Add note")!;
    expect(button).toBeDefined();
    const note = form.querySelector('[data-hy-input="in:note"]')!;
    expect(note.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const area = note as HTMLTextAreaElement;
    area.value = "Called the vendor";
    area.dispatchEvent(new Event("input", { bubbles: true }));
    button.click();
    await settle(app);
    expect(server.submits.at(-1)).toMatchObject({ action: "note:add", subject: "form:note", values: { note: "Called the vendor" } });
  });

  it("falls back to the list without a subject", async () => {
    const { app } = await show(fixturePage("item-no-subject.json"));
    expect(app.querySelector(".hy-item")).toBeNull();
  });
});
