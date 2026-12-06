import type { Action, Outcome, Page } from "@sourcehaven/halyard";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { afterEach, describe, expect, it } from "vitest";
import { registerBoard } from "../src/board";
import { addForm, fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const show = (page: Page, server = new FakeServer()) => mount(page, server, { setup: (app) => registerBoard(app.renderers) });

/** Adds a lane form: one text input `title` and a main submit with props.lane. */
function laneForm(page: Page, id: string, lane: unknown, label = `Add to ${String(lane)}`): string {
  const action = { id, kind: "submit", label: "Add", weight: "main", props: { lane } } as Omit<Action, "scope">;
  return addForm(page, id, label, action, [{ name: "title", label: "Card title" }], true);
}

const inputOf = (app: HalyardAppElement, lane: string): HTMLInputElement | null =>
  app.querySelector<HTMLInputElement>(`[data-hy-lane="${lane}"] hyc-lane-add input`);

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input"));
}

function enter(input: HTMLInputElement, init: KeyboardEventInit = {}): void {
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init }));
}

describe("board lane forms (vocabulary 5.1)", () => {
  it("draws a quick add at its lane foot, sends with Enter, clears once stored and keeps focus", async () => {
    const page = fixturePage("board.json");
    laneForm(page, "qa-ready", "lane:ready");
    const { app, server } = await show(page);
    expect(app.querySelector(".hyc-page-forms")).toBeNull();
    const input = inputOf(app, "lane:ready")!;
    expect(input.placeholder).toBe("Card title");
    expect(input.getAttribute("aria-label")).toBe("Add to lane:ready");
    expect(inputOf(app, "lane:doing")).toBeNull();
    input.focus();
    type(input, "  New card ");
    enter(input);
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "qa-ready", subject: "form:qa-ready", values: { title: "New card" } });
    expect(inputOf(app, "lane:ready")).toBe(input);
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
  });

  it("sends nothing for blank text or an IME Enter, and Escape clears", async () => {
    const page = fixturePage("board.json");
    laneForm(page, "qa-ready", "lane:ready");
    const { app, server } = await show(page);
    const input = inputOf(app, "lane:ready")!;
    type(input, "   ");
    enter(input);
    type(input, "Card");
    enter(input, { isComposing: true });
    await settle(app);
    expect(server.submits).toHaveLength(0);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(app);
    expect(input.value).toBe("");
  });

  it("is read-only while the submit waits, and keeps the text and shows the problem on a refusal", async () => {
    const page = fixturePage("board.json");
    laneForm(page, "qa-ready", "lane:ready");
    const server = new FakeServer();
    let release: (o: Outcome) => void = () => {};
    server.answer = () => new Promise((r) => (release = r));
    const { app } = await show(page, server);
    const input = inputOf(app, "lane:ready")!;
    type(input, "Dup");
    enter(input);
    await settle(app);
    expect(input.readOnly).toBe(true);
    expect(input.closest(".hy-lane-add")!.getAttribute("aria-busy")).toBe("true");
    enter(input);
    release({ outcome: "refused", refused: [{ code: "invalid", path: "/values/title", detail: "<b>Exists</b>" }] });
    await settle(app);
    expect(server.submits).toHaveLength(1);
    expect(input.readOnly).toBe(false);
    expect(input.value).toBe("Dup");
    const err = app.querySelector<HTMLElement>("hyc-lane-add [role='alert']")!;
    expect(err.textContent).toContain("<b>Exists</b>");
    expect(err.querySelector("b")).toBeNull();
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("draws Add column after the last lane; Escape and Cancel close it", async () => {
    const page = fixturePage("board.json");
    laneForm(page, "col", "", "New column");
    const { app, server } = await show(page);
    const lanes = app.querySelector(".hy-lanes")!;
    const add = lanes.lastElementChild!;
    expect(add.tagName.toLowerCase()).toBe("hyc-lane-add");
    const button = add.querySelector<HTMLButtonElement>("button")!;
    expect(button.textContent?.trim()).toBe("Add");
    button.click();
    await settle(app);
    const input = add.querySelector<HTMLInputElement>("input")!;
    expect(document.activeElement).toBe(input);
    type(input, "Review");
    enter(input);
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "col", values: { title: "Review" } });
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(app);
    expect(add.querySelector("input")).toBeNull();
    expect(document.activeElement).toBe(add.querySelector("button"));
  });

  it("puts quick adds in swimlane cells and Add column once, after the first row", async () => {
    const page = fixturePage("board-swimlanes.json");
    laneForm(page, "qa-low-doing", "lane:low:doing");
    laneForm(page, "col", "");
    const { app } = await show(page);
    expect(inputOf(app, "lane:low:doing")).not.toBeNull();
    expect(app.querySelectorAll("hyc-lane-add[column]")).toHaveLength(1);
    expect(app.querySelector('[data-hy-group="group:high"] .hy-lanes > hyc-lane-add[column]')).not.toBeNull();
  });

  it("leaves other forms to the core: a second form, unknown lane, non-lane markup, a non-string lane, two inputs", async () => {
    const page = fixturePage("board.json");
    laneForm(page, "qa-ready", "lane:ready", "First");
    laneForm(page, "qa-ready-2", "lane:ready", "Second");
    laneForm(page, "qa-ghost", "lane:ghost", "Ghost");
    laneForm(page, "qa-self", "form:qa-ready", "Self");
    laneForm(page, "qa-num", 3, "Number");
    addForm(page, "two", "Two", { id: "two", kind: "submit", label: "Add", props: { lane: "lane:done" } } as Omit<Action, "scope">,
      [{ name: "a", label: "A" }, { name: "b", label: "B" }], true);
    const { app } = await show(page);
    expect([...app.querySelectorAll("hyc-lane-add input")].map((i) => i.getAttribute("aria-label"))).toEqual(["First"]);
    const above = app.querySelector(".hyc-page-forms")!.textContent ?? "";
    for (const label of ["Second", "Ghost", "Self", "Number", "Two"]) expect(above).toContain(label);
    expect(above).not.toContain("First");
  });

  it("draws no quick add on a collapsed lane", async () => {
    const page = fixturePage("board.json");
    (page.markup!.find((m) => m.id === "lane:ready")!.props as Record<string, unknown>)["collapsed"] = true;
    laneForm(page, "qa-ready", "lane:ready");
    const { app } = await show(page);
    expect(app.querySelector("hyc-lane-add")).toBeNull();
    expect(app.querySelector(".hyc-page-forms")).toBeNull();
  });
});
