import { render } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InputControl } from "@sourcehaven/halyard/lit";
import { isToggleSet, type MultiChoiceElement, multiChoiceInput } from "../src/multichoice";

afterEach(() => {
  document.body.innerHTML = "";
});

const LABELS = ["Ops", "HR", "Financieel", "Gevoelig", "Extern"];

function control(n: number, values: string[], over: Partial<InputControl> = {}): InputControl & { setValues: ReturnType<typeof vi.fn>; keep: ReturnType<typeof vi.fn> } {
  return {
    value: "",
    values,
    id: "f-labels",
    labelId: "f-labels-label",
    part: "in:labels",
    label: "Labels",
    props: { choices: LABELS.slice(0, n).map((l) => ({ value: l.toLowerCase(), label: l })), values, required: false } as never,
    set: vi.fn(),
    setValues: vi.fn(),
    keep: vi.fn(),
    enter: vi.fn(),
    suggest: null,
    ...over,
  } as never;
}

async function draw(c: InputControl): Promise<MultiChoiceElement> {
  const host = document.createElement("form");
  host.innerHTML = `<span id="f-labels-label">Labels</span>`;
  document.body.append(host);
  const slot = document.createElement("div");
  host.append(slot);
  render(multiChoiceInput()(c), slot);
  const el = host.querySelector<MultiChoiceElement>("hyc-multi-choice")!;
  await el.updateComplete;
  return el;
}

const key = (el: Element, k: string): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};

const toggle = (box: HTMLInputElement): void => {
  box.checked = !box.checked;
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.dispatchEvent(new Event("change", { bubbles: true }));
};

describe("multi-choice input", () => {
  it("draws four choices or fewer as checkboxes, named by the label", async () => {
    const el = await draw(control(4, ["hr"]));
    const group = el.querySelector("[role=group]")!;
    expect(group.id).toBe("f-labels");
    expect(group.getAttribute("aria-labelledby")).toBe("f-labels-label");
    const boxes = el.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    expect(boxes).toHaveLength(4);
    expect([...boxes].map((b) => b.checked)).toEqual([false, true, false, false]);
    expect(el.querySelector("button")).toBeNull();
  });

  it("draws five choices as a button that shows the chosen labels", async () => {
    const el = await draw(control(5, ["gevoelig", "ops"]));
    const button = el.querySelector<HTMLButtonElement>("button.hyc-multi-trigger")!;
    expect(button.id).toBe("f-labels");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-labelledby")).toBe("f-labels-label f-labels-chosen");
    expect(el.querySelector("#f-labels-chosen")!.textContent).toBe("Ops, Gevoelig");
    expect(el.querySelector("[role=group]")).toBeNull();
  });

  it("says choose when nothing is chosen", async () => {
    const el = await draw(control(5, []));
    expect(el.querySelector(".hyc-multi-value")!.textContent).toBe("Choose…");
  });

  it("keeps the picker open when pressing a label inside a focusable row", async () => {
    const c = control(5, []);
    const el = await draw(c);
    const row = el.parentElement!;
    row.tabIndex = 0;
    const trigger = el.querySelector("button")!;
    trigger.focus();
    trigger.click();
    await el.updateComplete;
    const label = el.querySelector("label")!;
    const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    if (label.dispatchEvent(press)) row.focus();
    await el.updateComplete;
    expect(label.isConnected).toBe(true);
    label.click();
    await el.updateComplete;
    expect(el.querySelector("input")!.checked).toBe(true);
    expect(c.keep).toHaveBeenCalledTimes(1);
    expect(c.setValues).toHaveBeenCalledWith(["ops"]);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("opens, toggles in choice order and keeps each toggle itself", async () => {
    const c = control(5, ["gevoelig"]);
    const el = await draw(c);
    const changes: Event[] = [];
    const inputs: unknown[] = [];
    el.closest("form")!.addEventListener("change", (e) => changes.push(e));
    el.closest("form")!.addEventListener("input", (e) => inputs.push(e.target));
    el.querySelector<HTMLButtonElement>("button")!.click();
    await el.updateComplete;
    const panel = el.querySelector("#f-labels-list")!;
    expect(panel.getAttribute("role")).toBe("group");
    expect(el.querySelector("button")!.getAttribute("aria-expanded")).toBe("true");
    const boxes = panel.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    toggle(boxes[0]!);
    expect(c.setValues).toHaveBeenLastCalledWith(["ops", "gevoelig"]);
    toggle(boxes[3]!);
    expect(c.setValues).toHaveBeenLastCalledWith(["ops"]);
    expect(c.keep).toHaveBeenCalledTimes(2);
    // The checkbox's own change does not reach the form, so the form does not keep it a second time.
    expect(changes).toHaveLength(0);
    // The checkbox's own input events, one choice value each, do not reach the form; core applies the list.
    expect(inputs).toEqual([]);
    await el.updateComplete;
    expect(el.querySelector("#f-labels-chosen")!.textContent).toBe("Ops");
  });

  it("opens with ArrowDown on the first choice, moves with arrows and closes on Escape", async () => {
    const el = await draw(control(5, []));
    const button = el.querySelector<HTMLButtonElement>("button")!;
    button.focus();
    expect(key(button, "ArrowDown").defaultPrevented).toBe(true);
    await el.updateComplete;
    await el.updateComplete;
    const boxes = el.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    expect(document.activeElement).toBe(boxes[0]);
    key(boxes[0]!, "ArrowDown");
    expect(document.activeElement).toBe(boxes[1]);
    key(boxes[1]!, "End");
    expect(document.activeElement).toBe(boxes[4]);
    key(boxes[4]!, "ArrowDown");
    expect(document.activeElement).toBe(boxes[4]);
    const esc = key(boxes[4]!, "Escape");
    expect(esc.defaultPrevented).toBe(true);
    await el.updateComplete;
    expect(el.querySelector("#f-labels-list")).toBeNull();
    expect(document.activeElement).toBe(button);
    // Closed, Escape passes on to the form, which drops the draft.
    expect(key(button, "Escape").defaultPrevented).toBe(false);
  });

  it("closes on a click outside", async () => {
    const el = await draw(control(5, []));
    el.querySelector<HTMLButtonElement>("button")!.click();
    await el.updateComplete;
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await el.updateComplete;
    expect(el.querySelector("#f-labels-list")).toBeNull();
  });

  it("takes a new list from the page, such as after the draft is dropped", async () => {
    const c = control(5, ["ops"]);
    const el = await draw(c);
    el.control = { ...c, values: ["hr", "extern"] };
    await el.updateComplete;
    expect(el.querySelector("#f-labels-chosen")!.textContent).toBe("HR, Extern");
  });

  it("keeps a value that is no longer a choice when another is toggled", async () => {
    const c = control(5, ["gone", "ops"]);
    const el = await draw(c);
    el.querySelector<HTMLButtonElement>("button")!.click();
    await el.updateComplete;
    toggle(el.querySelectorAll<HTMLInputElement>("input[type=checkbox]")[1]!);
    expect(c.setValues).toHaveBeenLastCalledWith(["ops", "hr", "gone"]);
  });

  it("starts closed when drawn again after removal while open", async () => {
    const el = await draw(control(5, []));
    el.querySelector<HTMLButtonElement>("button")!.click();
    await el.updateComplete;
    const host = el.parentElement!;
    el.remove();
    host.append(el);
    await el.updateComplete;
    expect(el.querySelector("#f-labels-list")).toBeNull();
  });

  it("keeps checkboxes from any number of choices when the app asks", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    render(multiChoiceInput(Infinity)(control(5, [])), host);
    const el = host.querySelector<MultiChoiceElement>("hyc-multi-choice")!;
    await el.updateComplete;
    expect(el.querySelectorAll("input[type=checkbox]")).toHaveLength(5);
    expect(el.querySelector("button")).toBeNull();
  });

  it("escapes labels", async () => {
    const c = control(5, ["ops"]);
    (c.props.choices[0] as { label: string }).label = "<img src=x>";
    const el = await draw(c);
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector("#f-labels-chosen")!.textContent).toBe("<img src=x>");
  });

  it("keeps a short toggle set, such as the days of the week, as checkboxes", async () => {
    const days = (labels: string[]) => labels.map((l, i) => ({ value: `d${i}`, label: l }));
    const en = days(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(isToggleSet(en)).toBe(true);
    expect(isToggleSet(days(["ma", "di", "wo", "do", "vr", "za", "zo"]))).toBe(true);
    expect(isToggleSet(days(["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."]))).toBe(true);
    // Eight choices, a long label, or the Atlas labels are a list to pick from.
    expect(isToggleSet(days(["a", "b", "c", "d", "e", "f", "g", "h"]))).toBe(false);
    expect(isToggleSet(days(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]))).toBe(false);
    expect(isToggleSet(LABELS.map((l) => ({ label: l })))).toBe(false);
    const c = control(7, [], { props: { choices: en, values: [], required: false } as never });
    const el = await draw(c);
    expect(el.querySelector(".hyc-multi-trigger")).toBeNull();
    expect(el.querySelectorAll(".hy-choices input[type=checkbox]")).toHaveLength(7);
  });
});
