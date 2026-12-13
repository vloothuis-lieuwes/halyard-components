import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { keyEntries } from "../src/keys";
import { fixturePage } from "./fixtures";
import { clickText, FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

type Props = Record<string, unknown>;

/** input-keys.json, with the input's props changed. */
function keysPage(props: Props = {}, edit: (p: Page) => void = () => {}): Page {
  const page = fixturePage("widgets/input-keys.json");
  Object.assign(page.blocks[1]!.props!, props);
  edit(page);
  return page;
}

const autosave = (p: Page): void => {
  p.actions![0] = { ...p.actions![0]!, commit: "change", touches: ["verb"] };
};

const field = (app: Element): HTMLInputElement => app.querySelector<HTMLInputElement>(".hyc-keys input")!;
const keys = (app: Element): HTMLButtonElement[] => [...app.querySelectorAll<HTMLButtonElement>(".hyc-key")];

/** Presses the button of entry as a pointer does; focus moves to it unless the press is prevented. */
function press(app: Element, entry: string): void {
  const b = keys(app).find((x) => x.textContent === entry)!;
  for (const e of [new PointerEvent("pointerdown", { bubbles: true, cancelable: true }), new MouseEvent("mousedown", { bubbles: true, cancelable: true })]) {
    if (b.dispatchEvent(e)) b.focus();
  }
  b.click();
}

describe("keyEntries", () => {
  it("leaves out empty, long, blank, control, format and broken entries", () => {
    const bad = ["", "123456789", "a b", " ", "\t", "\u0000", "​", "‮", "a⁦b", "­", "\ud83d"];
    expect(keyEntries(["é", ...bad, "12345678", "<b>"])).toEqual(["é", "12345678", "<b>"]);
  });

  it("counts code points, not UTF-16 units", () => {
    expect(keyEntries(["😀".repeat(8), "😀".repeat(9)])).toEqual(["😀".repeat(8)]);
  });

  it("reads the first 40 entries", () => {
    const many = Array.from({ length: 41 }, (_, i) => `k${i}`);
    expect(keyEntries(many)).toEqual(many.slice(0, 40));
  });
});

describe("halyard-components.keys", () => {
  it("draws a labelled text field with a named button per entry", async () => {
    const { app } = await mount(keysPage());
    const f = field(app);
    expect(f.type).toBe("text");
    expect(app.querySelector(`label[for="${f.id}"]`)!.textContent).toContain("Passé composé");
    expect(f.placeholder).toBe("nous ...");
    expect(f.required).toBe(true);
    expect(app.querySelector(".hy-help")!.textContent).toBe("Type the verb with its pronoun.");
    expect(keys(app)).toHaveLength(11);
    expect(keys(app)[0]!.getAttribute("aria-label")).toBe("Insert é");
    expect(keys(app).every((b) => b.type === "button" && b.tabIndex === -1)).toBe(true);
    const row = app.querySelector(".hyc-keys-row")!;
    expect([row.getAttribute("role"), row.getAttribute("aria-label")]).toEqual(["group", "Characters for Passé composé"]);
  });

  it("names the buttons in Dutch", async () => {
    const server = new FakeServer();
    server.shell = { ...server.shell, lang: "nl" };
    const { app } = await mount(keysPage(), server);
    expect(keys(app)[0]!.getAttribute("aria-label")).toBe("é invoegen");
    expect(app.querySelector(".hyc-keys-row")!.getAttribute("aria-label")).toBe("Tekens voor Passé composé");
  });

  it("inserts at the caret, keeps focus and the caret, and sends the text with the form", async () => {
    const { app, server } = await mount(keysPage({ value: "fte" }));
    const f = field(app);
    f.focus();
    f.setSelectionRange(1, 1);
    press(app, "ê");
    await settle(app);
    expect(field(app)).toBe(f);
    expect([f.value, f.selectionStart, f.selectionEnd]).toEqual(["fête", 2, 2]);
    expect(document.activeElement).toBe(f);
    press(app, "é");
    await settle(app);
    expect(f.value).toBe("fêéte");
    expect(server.submits).toHaveLength(0);
    clickText(app, "button", "Check");
    await settle(app);
    expect(server.submits.map((s) => s.values)).toEqual([{ verb: "fêéte" }]);
  });

  it("replaces the selection", async () => {
    const { app } = await mount(keysPage({ value: "garcon" }));
    const f = field(app);
    f.focus();
    f.setSelectionRange(3, 4);
    press(app, "ç");
    expect([f.value, f.selectionStart, f.selectionEnd]).toEqual(["garçon", 4, 4]);
  });

  it("focuses the field when the press came from outside it", async () => {
    const { app } = await mount(keysPage({ value: "a" }));
    const f = field(app);
    f.setSelectionRange(1, 1);
    const b = keys(app)[0]!;
    b.focus();
    b.click();
    expect(f.value).toBe("aé");
    expect(document.activeElement).toBe(f);
  });

  it("holds maxLength in code points, and lets a selection make room", async () => {
    const { app } = await mount(keysPage({ value: "😀a", maxLength: 3, choices: [{ value: "é", label: "é" }, { value: "oeu", label: "oeu" }] }));
    const f = field(app);
    f.focus();
    f.setSelectionRange(3, 3);
    press(app, "oeu");
    expect(f.value).toBe("😀a");
    press(app, "é");
    expect(f.value).toBe("😀aé");
    press(app, "é");
    expect([f.value, f.selectionStart]).toEqual(["😀aé", 4]);
    f.setSelectionRange(0, 4);
    press(app, "oeu");
    expect(f.value).toBe("oeu");
  });

  it("sends nothing on a press in an autosave form, and keeps on leaving the field", async () => {
    const { app, server } = await mount(keysPage({ value: "fini" }, autosave));
    const f = field(app);
    f.focus();
    f.setSelectionRange(4, 4);
    press(app, "é");
    press(app, "è");
    await settle(app);
    expect(server.submits).toHaveLength(0);
    expect(document.activeElement).toBe(f);
    f.blur();
    await settle(app);
    expect(server.submits.map((s) => s.values)).toEqual([{ verb: "finiéè" }]);
  });

  it("drops the draft on Escape in an autosave form", async () => {
    const { app, server } = await mount(keysPage({ value: "fini" }, autosave));
    const f = field(app);
    f.focus();
    press(app, "é");
    f.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await settle(app);
    expect(field(app).value).toBe("fini");
    field(app).blur();
    await settle(app);
    expect(server.submits).toHaveLength(0);
  });

  it("shows the problem of an empty required field", async () => {
    const { app, server } = await mount(keysPage());
    clickText(app, "button", "Check");
    await settle(app);
    expect(server.submits).toHaveLength(0);
    expect(app.querySelector(".hy-input .hy-error")).not.toBeNull();
  });

  it("has no buttons when read-only or without usable entries", async () => {
    const { app } = await mount(keysPage({ value: "fini", readonly: true }));
    expect([field(app).value, field(app).readOnly]).toEqual(["fini", true]);
    expect(app.querySelector(".hyc-keys-row")).toBeNull();
    document.body.innerHTML = "";
    const bad = await mount(keysPage({ choices: [{ value: "a b", label: "a b" }] }));
    expect(field(bad.app).readOnly).toBe(false);
    expect(bad.app.querySelector(".hyc-keys-row")).toBeNull();
  });

  it("draws an entry as text, never as markup", async () => {
    const { app } = await mount(keysPage({ choices: [{ value: "<b>x", label: "x" }] }));
    expect(keys(app)[0]!.textContent).toBe("<b>x");
    expect(keys(app)[0]!.querySelector("b")).toBeNull();
  });
});
