import type { InputControl } from "@sourcehaven/halyard/lit";
import { getLocale, setLocale } from "@sourcehaven/halyard/lit";
import { render } from "lit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type DateControl, type DateFieldElement, dateInput } from "../src/datefield";
import { html } from "lit";

const before = getLocale();
beforeEach(() => setLocale({ lang: "nl", locale: "nl", timeZone: "Europe/Amsterdam" }));
afterEach(() => {
  setLocale(before);
  document.body.innerHTML = "";
});

function control(value: string, over: Partial<InputControl> = {}): InputControl & { set: ReturnType<typeof vi.fn>; keep: ReturnType<typeof vi.fn> } {
  return {
    id: "f-date",
    labelId: "f-date-label",
    part: "in:date",
    label: "Periodieke review",
    props: { required: false, placeholder: "" } as InputControl["props"],
    value,
    values: [],
    set: vi.fn(),
    setValues: vi.fn(),
    keep: vi.fn(),
    enter: vi.fn(),
    suggest: null,
    ...over,
  } as never;
}

async function draw(c: InputControl): Promise<DateFieldElement> {
  const host = document.createElement("div");
  document.body.append(host);
  render(dateInput(c), host);
  const el = host.querySelector<DateFieldElement>("hyc-date-field")!;
  await el.updateComplete;
  return el;
}

const field = (el: Element): HTMLInputElement => el.querySelector<HTMLInputElement>("input.hyc-date-text")!;
const type = (input: HTMLInputElement, text: string): void => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const key = (el: Element, k: string, opts: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...opts });
  el.dispatchEvent(e);
  return e;
};

describe("date field", () => {
  it("shows the date in the shell language with the pattern as hint", async () => {
    const el = await draw(control("2026-12-12"));
    const input = field(el);
    expect(input.id).toBe("f-date");
    expect(input.type).toBe("text");
    expect(input.value).toBe("12-12-2026");
    expect(input.placeholder).toBe("dd-mm-jjjj");
    expect(el.querySelector(`#${input.getAttribute("aria-describedby")}`)!.textContent).toBe("dd-mm-jjjj");
  });

  it("sets the ISO day on leaving, not while typing, and keeps the field's own input events from the form", async () => {
    const c = control("");
    const el = await draw(c);
    const seen: unknown[] = [];
    el.parentElement!.addEventListener("input", (e) => seen.push(e.target));
    type(field(el), "24-12-2026");
    expect(c.set).not.toHaveBeenCalled();
    field(el).dispatchEvent(new FocusEvent("blur"));
    expect(c.set).toHaveBeenLastCalledWith("2026-12-24");
    expect(seen).toEqual([]);
  });

  it("sets empty for empty text; a non-date is set as typed on leaving, and marked then", async () => {
    const c = control("2026-12-12");
    const el = await draw(c);
    const input = field(el);
    type(input, "");
    key(input, "Enter");
    expect(c.set).toHaveBeenLastCalledWith("");
    type(input, "31-02-2026");
    expect(c.set).toHaveBeenLastCalledWith("");
    await el.updateComplete;
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    input.dispatchEvent(new FocusEvent("blur"));
    expect(c.set).toHaveBeenLastCalledWith("31-02-2026");
    await el.updateComplete;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    // Read with the field; the form shows the visible error when it checks.
    expect(el.querySelector(`#${input.getAttribute("aria-describedby")}`)!.textContent).toBe("Geen datum. Typ hem als dd-mm-jjjj.");
  });

  it("does not set partial text while typing, and sets it on Enter before the form acts", async () => {
    const c = control("");
    const el = await draw(c);
    const input = field(el);
    type(input, "24-12-20");
    expect(c.set).not.toHaveBeenCalled();
    const seen: unknown[] = [];
    el.parentElement!.addEventListener("keydown", () => seen.push(el.value));
    key(input, "Enter");
    expect(c.set).toHaveBeenLastCalledWith("24-12-20");
    expect(seen).toEqual(["24-12-20"]);
  });

  it("writes a typed date in the language's form on leaving", async () => {
    const el = await draw(control(""));
    const input = field(el);
    type(input, "5.1.2026");
    input.dispatchEvent(new FocusEvent("blur"));
    await el.updateComplete;
    expect(input.value).toBe("05-01-2026");
  });

  it("undoes typing not yet set on Escape, and passes Escape on when nothing was typed", async () => {
    const el = await draw(control("2026-12-12"));
    type(field(el), "13-12-20");
    expect(key(field(el), "Escape").defaultPrevented).toBe(true);
    await el.updateComplete;
    expect(field(el).value).toBe("12-12-2026");
    expect(key(field(el), "Escape").defaultPrevented).toBe(false);
  });

  it("does not set half-typed text when focus moves to its calendar button", async () => {
    const c = control("");
    const el = await draw(c);
    type(field(el), "24-12-20");
    field(el).dispatchEvent(new FocusEvent("blur", { relatedTarget: el.querySelector(".hyc-date-button") }));
    expect(c.set).not.toHaveBeenCalled();
  });

  it("shows the page's value again when it changes, such as after Escape drops the draft", async () => {
    const c = control("2026-12-12");
    const el = await draw(c);
    type(field(el), "13-12-2026");
    key(field(el), "Enter");
    el.control = { ...c, value: "2026-12-12" };
    await el.updateComplete;
    expect(field(el).value).toBe("12-12-2026");
  });

  it("opens a calendar on the chosen day, moves by keys and picks", async () => {
    const c = control("2026-12-12");
    const el = await draw(c);
    const button = el.querySelector<HTMLButtonElement>(".hyc-date-button")!;
    expect(button.getAttribute("aria-label")).toBe("Kies datum");
    button.click();
    await el.updateComplete;
    const dialog = el.querySelector<HTMLElement>("[role=dialog]")!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(el.querySelector(".hyc-calendar-month")!.textContent).toBe("december 2026");
    // Monday first in nl.
    expect(el.querySelector("th")!.getAttribute("abbr")).toBe("maandag");
    let day = el.querySelector<HTMLElement>('[data-day="2026-12-12"]')!;
    expect(document.activeElement).toBe(day);
    expect(day.getAttribute("aria-selected")).toBe("true");
    expect(day.getAttribute("aria-label")).toBe("zaterdag 12 december 2026");
    expect(key(day, "ArrowRight").defaultPrevented).toBe(true);
    await el.updateComplete;
    key(document.activeElement!, "PageDown");
    await el.updateComplete;
    day = document.activeElement as HTMLElement;
    expect(day.dataset["day"]).toBe("2027-01-13");
    expect(el.querySelector(".hyc-calendar-month")!.textContent).toBe("januari 2027");
    key(day, "Enter");
    await el.updateComplete;
    expect(c.set).toHaveBeenLastCalledWith("2027-01-13");
    expect(c.keep).toHaveBeenCalledOnce();
    expect(el.querySelector("[role=dialog]")).toBeNull();
    expect(field(el).value).toBe("13-01-2027");
    expect(document.activeElement).toBe(field(el));
  });

  it("keeps focus on the month buttons, and passes modified keys on", async () => {
    const el = await draw(control("2026-12-12"));
    el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
    await el.updateComplete;
    const next = el.querySelectorAll<HTMLButtonElement>(".hyc-calendar-head button")[1]!;
    next.focus();
    next.click();
    await el.updateComplete;
    expect(document.activeElement).toBe(next);
    expect(el.querySelector(".hyc-calendar-month")!.textContent).toBe("januari 2027");
    const day = el.querySelector<HTMLElement>('[data-day="2027-01-12"]')!;
    expect(day.tabIndex).toBe(0);
    expect(key(day, "ArrowRight", { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it("traps Tab in the dialog", async () => {
    const el = await draw(control("2026-12-12"));
    el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
    await el.updateComplete;
    const day = document.activeElement!;
    const prev = el.querySelector<HTMLButtonElement>(".hyc-calendar-head button");
    expect(key(day, "Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(prev);
    key(prev!, "Tab", { shiftKey: true });
    expect(document.activeElement).toBe(day);
  });

  it("moves to the week's start and end with Home and End, for a Sunday week", async () => {
    setLocale({ lang: "en", locale: "en-US", timeZone: "America/New_York" });
    const el = await draw(control("2026-12-10"));
    el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
    await el.updateComplete;
    expect(el.querySelector("th")!.getAttribute("abbr")).toBe("Sunday");
    key(document.activeElement!, "Home");
    await el.updateComplete;
    expect((document.activeElement as HTMLElement).dataset["day"]).toBe("2026-12-06");
    key(document.activeElement!, "End");
    await el.updateComplete;
    expect((document.activeElement as HTMLElement).dataset["day"]).toBe("2026-12-12");
    expect(field(el).value).toBe("12/10/2026");
  });

  it("heads the grid in the Gregorian calendar for every language", async () => {
    setLocale({ lang: "th", locale: "th-TH", timeZone: undefined });
    const el = await draw(control("2026-12-12"));
    el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
    await el.updateComplete;
    expect(el.querySelector(".hyc-calendar-month")!.textContent).toContain("2026");
  });

  it("starts closed when drawn again after removal while open", async () => {
    const el = await draw(control("2026-12-12"));
    el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
    await el.updateComplete;
    const host = el.parentElement!;
    el.remove();
    host.append(el);
    await el.updateComplete;
    expect(el.querySelector("[role=dialog]")).toBeNull();
  });

  it("marks today in the shell's time zone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 10, 23, 30)));
    try {
      const el = await draw(control(""));
      el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
      await el.updateComplete;
      expect(el.querySelector('[aria-current="date"]')!.getAttribute("data-day")).toBe("2026-12-11");
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes on Escape, prevented so the form keeps the draft, and returns focus", async () => {
    const el = await draw(control("2026-12-12"));
    el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
    await el.updateComplete;
    const e = key(document.activeElement!, "Escape");
    expect(e.defaultPrevented).toBe(true);
    await el.updateComplete;
    await el.updateComplete;
    expect(el.querySelector("[role=dialog]")).toBeNull();
    expect(document.activeElement).toBe(el.querySelector(".hyc-date-button"));
  });

  it("opens with Alt+ArrowDown in the field, and Escape in the field passes on when closed", async () => {
    const el = await draw(control(""));
    expect(key(field(el), "Escape").defaultPrevented).toBe(false);
    expect(key(field(el), "ArrowDown", { altKey: true }).defaultPrevented).toBe(true);
    await el.updateComplete;
    expect(el.querySelector("[role=dialog]")).not.toBeNull();
  });

  it("escapes text", async () => {
    const el = await draw(control("<img src=x onerror=alert(1)>"));
    expect(field(el).value).toBe("<img src=x onerror=alert(1)>");
    expect(el.querySelector("img")).toBeNull();
  });

  it("takes a plain date control: its label, problem and invalid mark", async () => {
    const host = document.createElement("div");
    host.innerHTML = `<span id="cell-err">Refused</span>`;
    document.body.append(host);
    const set = vi.fn();
    const c: DateControl = { id: "cell-1", value: "2026-12-24", label: "Ann Due", invalid: true, describedBy: "cell-err", set, keep: vi.fn() };
    const slot = document.createElement("div");
    host.append(slot);
    render(html`<hyc-date-field .control=${c}></hyc-date-field>`, slot);
    const el = host.querySelector<DateFieldElement>("hyc-date-field")!;
    await el.updateComplete;
    const input = field(el);
    expect(input.getAttribute("aria-label")).toBe("Ann Due");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")!.split(" ")).toContain("cell-err");
    expect(input.value).toBe("24-12-2026");
  });

  it("sets typed text when the calendar opens, so a press outside keeps it", async () => {
    const c = control("2026-12-12");
    const el = await draw(c);
    type(field(el), "5-1-2027");
    el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
    await el.updateComplete;
    expect(c.set).toHaveBeenCalledWith("2027-01-05");
    // The grid opens at the typed day.
    expect(el.querySelector('.hyc-calendar td[tabindex="0"]')!.getAttribute("data-day")).toBe("2027-01-05");
  });

  it("a press on the calendar button leaves focus on the field", async () => {
    const el = await draw(control("2026-12-12"));
    const e = new PointerEvent("pointerdown", { button: 0, bubbles: true, cancelable: true });
    el.querySelector(".hyc-date-button")!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    const m = new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true });
    el.querySelector(".hyc-date-button")!.dispatchEvent(m);
    expect(m.defaultPrevented).toBe(true);
  });

  it("places the calendar in the top layer and stops following when closed or removed", async () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const el = await draw(control("2026-12-12"));
    el.querySelector<HTMLButtonElement>(".hyc-date-button")!.click();
    await el.updateComplete;
    const cal = el.querySelector<HTMLElement>(".hyc-calendar")!;
    expect(cal.getAttribute("popover")).toBe("manual");
    // Clicks on its title or padding keep focus inside the field.
    expect(cal.getAttribute("tabindex")).toBe("-1");
    expect(add.mock.calls.some(([t]) => t === "scroll")).toBe(true);
    el.remove();
    expect(remove.mock.calls.some(([t]) => t === "scroll")).toBe(true);
    expect(remove.mock.calls.some(([t]) => t === "pointerdown")).toBe(true);
    add.mockRestore();
    remove.mockRestore();
  });
});
