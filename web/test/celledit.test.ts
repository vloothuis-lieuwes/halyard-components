import type { Action, Outcome, Page } from "@sourcehaven/halyard";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { afterEach, describe, expect, it } from "vitest";
import { SLOW_SAVE_MS } from "../src/celledit";
import { registerTable } from "../src/table";
import { actionEdit, editStart } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const show = (page: Page, server = new FakeServer()) => mount(page, server, { setup: (app) => registerTable(app.renderers) });

const grid = (): Page => fixturePage("widgets/table-grid.json");
const rows = (): Page => fixturePage("widgets/input-rows.json");

function cellInput<T extends HTMLElement = HTMLInputElement>(app: HalyardAppElement, block: string, field: string): T | null {
  const row = [...app.querySelectorAll<HTMLElement>("tr[data-hy-block]")].find((r) => r.dataset["hyBlock"] === block);
  const td = [...(row?.querySelectorAll<HTMLElement>("td[data-field]") ?? [])].find((c) => c.dataset["field"] === field);
  return td?.querySelector<T>("hyc-cell-edit input, hyc-cell-edit select") ?? null;
}

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input"));
}

function key(el: HTMLElement, k: string, init: KeyboardEventInit = {}): void {
  el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
}

function action(page: Page, id: string): Action {
  return page.actions!.find((a) => a.id === id)!;
}

describe("inline edit (vocabulary 5.2)", () => {
  it("draws an input in each editable cell, and none where the class does not list the field", async () => {
    const { app } = await show(grid());
    const mon = cellInput(app, "ann", "mon")!;
    expect(mon).not.toBeNull();
    expect(mon.value).toBe("8");
    expect(mon.getAttribute("aria-label")).toBe("Ann de Vries Mon 30 Nov");
    expect(mon.getAttribute("inputmode")).toBe("decimal");
    // The Total column has no action, and the totals row has no class: fail closed (core 6.3).
    expect(cellInput(app, "ann", "total")).toBeNull();
    expect(cellInput(app, "day-total", "mon")).toBeNull();
    expect(app.querySelectorAll("hyc-cell-edit")).toHaveLength(15);
  });

  it("sends nothing while typing; Enter sends values.value, applies set, and moves down", async () => {
    const { app, server } = await show(grid());
    const mon = cellInput(app, "ann", "mon")!;
    mon.focus();
    type(mon, "7.5");
    await settle(app);
    expect(server.submits).toHaveLength(0);
    key(mon, "Enter");
    await settle(app);
    expect(server.submits).toHaveLength(1);
    expect(server.submits[0]).toMatchObject({ action: "set-mon", subject: "ann", field: "mon", values: { value: "7.5" } });
    expect(document.activeElement).toBe(cellInput(app, "bas", "mon"));
    expect(app.querySelector('hyc-cell-edit[data-row="0"] .hy-cell-status')).toBeNull();
  });

  it("keeps on leaving, sends nothing for an unchanged value, and Escape drops the draft", async () => {
    const { app, server } = await show(grid());
    const tue = cellInput(app, "bas", "tue")!;
    tue.focus();
    type(tue, "8");
    tue.blur();
    await settle(app);
    expect(server.submits).toHaveLength(0);
    tue.focus();
    type(tue, "5");
    key(tue, "Escape");
    await settle(app);
    expect(cellInput(app, "bas", "tue")!.value).toBe("8");
    tue.blur();
    await settle(app);
    expect(server.submits).toHaveLength(0);
    tue.focus();
    type(tue, "5");
    tue.blur();
    await settle(app);
    expect(server.submits.map((s) => s.values)).toEqual([{ value: "5" }]);
  });

  it("an IME Enter keeps nothing", async () => {
    const { app, server } = await show(grid());
    const mon = cellInput(app, "ann", "mon")!;
    mon.focus();
    type(mon, "3");
    key(mon, "Enter", { isComposing: true });
    await settle(app);
    expect(server.submits).toHaveLength(0);
  });

  it("checks min, max and step before it sends (core 6.5.3)", async () => {
    const { app, server } = await show(grid());
    const mon = cellInput(app, "ann", "mon")!;
    for (const bad of ["25", "-1", "1.1", "abc"]) {
      mon.focus();
      type(mon, bad);
      key(mon, "Enter");
      await settle(app);
      const input = cellInput(app, "ann", "mon")!;
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(input.value).toBe(bad);
      expect(app.querySelector("hyc-cell-edit .hy-field-problem")).not.toBeNull();
    }
    expect(server.submits).toHaveLength(0);
    type(mon, "");
    key(mon, "Enter");
    await settle(app);
    expect(server.submits.map((s) => s.values)).toEqual([{ value: "" }]);
  });

  it("shows a refusal at the cell and keeps the draft", async () => {
    const server = new FakeServer();
    server.answer = async (s) => ({ outcome: "refused", refused: [{ code: "invalid", subject: s.subject, path: "/values/value", detail: "No more than 10 hours a day." }] }) as Outcome;
    const { app } = await show(grid(), server);
    const wed = cellInput(app, "chris", "wed")!;
    wed.focus();
    type(wed, "12");
    wed.blur();
    await settle(app);
    const cell = app.querySelector<HTMLElement>('hyc-cell-edit[data-row="2"][data-col="2"]')!;
    expect(cell.querySelector(".hy-field-problem")?.textContent).toContain("No more than 10 hours a day.");
    expect(cell.querySelector(".hy-cell-status")?.getAttribute("data-status")).toBe("failed");
    expect(cellInput(app, "chris", "wed")!.value).toBe("12");
    // Not shown a second time at the row title.
    expect(app.querySelector('tr[data-hy-block="chris"] .hy-block-problem')).toBeNull();
  });

  it("shows saving while the submit waits", async () => {
    const server = new FakeServer();
    let release: (o: Outcome) => void = () => {};
    server.answer = () => new Promise((r) => (release = r));
    const { app } = await show(grid(), server);
    const fri = cellInput(app, "ann", "fri")!;
    fri.focus();
    type(fri, "2");
    key(fri, "Enter");
    await settle(app);
    const cell = app.querySelector<HTMLElement>('hyc-cell-edit[data-row="0"][data-col="4"]')!;
    expect(cell.querySelector(".hy-cell-status")).toBeNull();
    expect(cell.querySelector(".hy-cell-edit")?.getAttribute("aria-busy")).toBe("true");
    // Only a change that takes long says so.
    await new Promise((r) => setTimeout(r, SLOW_SAVE_MS));
    await settle(app);
    expect(cell.querySelector(".hy-cell-status")?.getAttribute("data-status")).toBe("saving");
    release({ outcome: "stored" });
    await settle(app);
    expect(cell.querySelector(".hy-cell-status")).toBeNull();
  });

  it("moves between inline edits with the arrow keys", async () => {
    const { app } = await show(grid());
    const mon = cellInput(app, "bas", "mon")!;
    mon.focus();
    mon.setSelectionRange(1, 1);
    key(mon, "ArrowRight");
    expect(document.activeElement).toBe(cellInput(app, "bas", "tue"));
    const tue = cellInput(app, "bas", "tue")!;
    tue.setSelectionRange(0, 0);
    key(tue, "ArrowLeft");
    expect(document.activeElement).toBe(mon);
    key(mon, "ArrowUp");
    expect(document.activeElement).toBe(cellInput(app, "ann", "mon"));
    // The totals row has no inline edit: down from the last person stays.
    const chris = cellInput(app, "chris", "mon")!;
    chris.focus();
    key(chris, "ArrowDown");
    expect(document.activeElement).toBe(chris);
    // Left in the middle of the text moves the caret, not the cell.
    tue.focus();
    tue.value = "88";
    tue.setSelectionRange(1, 1);
    key(tue, "ArrowLeft");
    expect(document.activeElement).toBe(tue);
  });

  it("a choice starts from its label and sends the picked value", async () => {
    const { app, server } = await show(rows());
    const unit = cellInput<HTMLSelectElement>(app, "l1", "unit")!;
    expect(unit.tagName).toBe("SELECT");
    expect(unit.value).toBe("mo");
    expect([...unit.options].map((o) => o.textContent)).toEqual(["hour", "day", "month", "piece"]);
    unit.value = "d";
    unit.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "set-unit", subject: "l1", field: "unit", values: { value: "d" } });
    // A number cell starts from the raw value, not the display text.
    expect(cellInput(app, "l1", "price")!.value).toBe("1500.00");
    expect(cellInput(app, "l1", "amount")).toBeNull();
  });

  it("a boolean sends true or false on each toggle", async () => {
    const page = rows();
    page.actions!.push({ id: "set-paid", kind: "submit", label: "Paid", scope: { level: "field", target: { type: "halyard-components.record@1" }, field: "paid" }, props: { edit: { input: "boolean", choices: [{ value: "true", label: "Yes" }, { value: "false", label: "No" }] } } } as Action);
    (page.props!["columns"] as object[]).push({ field: "paid", label: "Paid" });
    (page.blocks[0]!.props!["fields"] as object[]).push({ field: "paid", label: "Paid", value: "Yes" });
    page.classes!["l"]!.edit!.push("paid");
    const { app, server } = await show(page);
    const box = cellInput(app, "l1", "paid")!;
    expect(box.type).toBe("checkbox");
    expect(box.checked).toBe(true);
    box.checked = false;
    box.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.submits[0]?.values).toEqual({ value: "false" });
  });

  describe("a date cell", () => {
    const dated = (): Page => {
      const page = rows();
      page.actions!.push({ id: "set-due", kind: "submit", label: "Due", scope: { level: "field", target: { type: "halyard-components.record@1" }, field: "due" }, props: { edit: { input: "date" } } } as Action);
      (page.props!["columns"] as object[]).push({ field: "due", label: "Due" });
      const due = ["2026-12-24", "2027-01-05"];
      page.blocks.filter((b) => b.class === "l").forEach((b, i) => (b.props!["fields"] as object[]).push({ field: "due", label: "Due", value: due[i] ?? "", kind: "date", raw: due[i] ?? "" }));
      page.classes!["l"]!.edit!.push("due");
      return page;
    };
    const nl = (): FakeServer => {
      const server = new FakeServer();
      server.shell = { ...server.shell, lang: "nl", timeZone: "Europe/Amsterdam" };
      return server;
    };
    const field = (app: HalyardAppElement, block: string): HTMLInputElement => cellInput(app, block, "due")!;

    it("is the date field in the shell language; Enter keeps the ISO day and moves down", async () => {
      const server = nl();
      const { app } = await show(dated(), server);
      const due = field(app, "l1");
      expect(due.classList.contains("hyc-date-text")).toBe(true);
      expect(due.value).toBe("24-12-2026");
      expect(due.getAttribute("aria-label")).toContain("Due");
      due.focus();
      type(due, "31-12-2026");
      key(due, "Enter");
      await settle(app);
      expect(server.submits).toHaveLength(1);
      expect(server.submits[0]).toMatchObject({ action: "set-due", subject: "l1", field: "due", values: { value: "2026-12-31" } });
      expect(document.activeElement).toBe(field(app, "l2"));
    });

    it("does not send text that is not a date, and marks and describes the cell", async () => {
      const server = nl();
      const { app } = await show(dated(), server);
      const due = field(app, "l1");
      due.focus();
      type(due, "31-02-2026");
      key(due, "Enter");
      await settle(app);
      expect(server.submits).toHaveLength(0);
      const problem = app.querySelector<HTMLElement>("hyc-cell-edit .hy-field-problem")!;
      expect(problem.textContent).toBe("Vul een geldige datum in.");
      const now = field(app, "l1");
      expect(now.getAttribute("aria-invalid")).toBe("true");
      expect(now.getAttribute("aria-describedby")!.split(" ")).toContain(problem.id);
    });

    it("keeps on leaving the cell, not on moving to its calendar button", async () => {
      const server = nl();
      const { app } = await show(dated(), server);
      const due = field(app, "l1");
      due.focus();
      type(due, "1-1-2027");
      const button = due.parentElement!.querySelector<HTMLButtonElement>(".hyc-date-button")!;
      due.dispatchEvent(new FocusEvent("blur", { relatedTarget: button }));
      due.dispatchEvent(new FocusEvent("focusout", { relatedTarget: button, bubbles: true }));
      await settle(app);
      expect(server.submits).toHaveLength(0);
      due.dispatchEvent(new FocusEvent("blur", { relatedTarget: null }));
      due.dispatchEvent(new FocusEvent("focusout", { relatedTarget: null, bubbles: true }));
      await settle(app);
      expect(server.submits[0]?.values).toEqual({ value: "2027-01-01" });
    });

    it("keys in the calendar and Alt+ArrowDown do not move between cells; a pick keeps", async () => {
      const server = nl();
      const { app } = await show(dated(), server);
      const due = field(app, "l1");
      due.focus();
      key(due, "ArrowDown", { altKey: true });
      await settle(app);
      const day = app.querySelector<HTMLElement>('.hyc-calendar td[data-day="2026-12-24"]')!;
      expect(day).not.toBeNull();
      key(day, "ArrowDown");
      key(day, "ArrowLeft");
      await settle(app);
      expect(document.activeElement).toBe(app.querySelector('.hyc-calendar td[data-day="2026-12-30"]'));
      key(document.activeElement as HTMLElement, "Enter");
      await settle(app);
      expect(server.submits[0]).toMatchObject({ subject: "l1", values: { value: "2026-12-30" } });
      expect(document.activeElement).toBe(field(app, "l1"));
    });

    it("Escape undoes typed text and sends nothing", async () => {
      const server = nl();
      const { app } = await show(dated(), server);
      const due = field(app, "l1");
      due.focus();
      type(due, "3-1-20");
      const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
      due.dispatchEvent(esc);
      await settle(app);
      expect(esc.defaultPrevented).toBe(true);
      expect(field(app, "l1").value).toBe("24-12-2026");
      due.dispatchEvent(new FocusEvent("blur", { relatedTarget: null }));
      due.dispatchEvent(new FocusEvent("focusout", { relatedTarget: null, bubbles: true }));
      await settle(app);
      expect(server.submits).toHaveLength(0);
    });

    it("Escape on the calendar button drops the draft", async () => {
      const server = nl();
      const { app } = await show(dated(), server);
      const due = field(app, "l1");
      due.focus();
      key(due, "ArrowDown", { altKey: true });
      await settle(app);
      key(app.querySelector<HTMLElement>(".hyc-calendar td[tabindex='0']")!, "Escape");
      await settle(app);
      const button = app.querySelector<HTMLButtonElement>("hyc-cell-edit .hyc-date-button")!;
      expect(document.activeElement).toBe(button);
      const cell = button.closest<HTMLElement & { draft: string | null }>("hyc-cell-edit")!;
      cell.draft = "2027-03-03";
      await settle(app);
      key(button, "Escape");
      await settle(app);
      expect(cell.draft).toBeNull();
      expect(server.submits).toHaveLength(0);
    });

    it("gives two date cells of one row their own ids", async () => {
      const page = dated();
      page.actions!.push({ id: "set-end", kind: "submit", label: "End", scope: { level: "field", target: { type: "halyard-components.record@1" }, field: "end" }, props: { edit: { input: "date" } } } as Action);
      (page.props!["columns"] as object[]).push({ field: "end", label: "End" });
      page.blocks.filter((b) => b.class === "l").forEach((b) => (b.props!["fields"] as object[]).push({ field: "end", label: "End", value: "2027-02-01", kind: "date", raw: "2027-02-01" }));
      page.classes!["l"]!.edit!.push("end");
      const { app } = await show(page, nl());
      const ids = [...app.querySelectorAll<HTMLInputElement>("hyc-cell-edit input.hyc-date-text")].map((i) => i.id);
      expect(ids.length).toBeGreaterThanOrEqual(4);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  it("falls back to the plain field action for an unknown input, a confirm, or no props.edit", async () => {
    const page = grid();
    (action(page, "set-mon").props as { edit: object }).edit = { input: "relation" };
    action(page, "set-tue").confirm = "Sure?";
    delete action(page, "set-wed").props;
    const { app } = await show(page);
    for (const f of ["mon", "tue", "wed"]) {
      expect(cellInput(app, "ann", f)).toBeNull();
      const td = app.querySelector(`tr[data-hy-block="ann"] td[data-field="${f}"]`)!;
      expect(td.querySelector("button.hy-field-edit")).not.toBeNull();
    }
    expect(cellInput(app, "ann", "thu")).not.toBeNull();
  });

  it("draws hostile choice labels and values as text", async () => {
    const page = rows();
    (action(page, "set-unit").props as { edit: { choices: object[] } }).edit.choices = [
      { value: '"><img src=x onerror=alert(1)>', label: "<img src=x onerror=alert(1)>" },
      { value: "mo", label: "month" },
    ];
    const fields = page.blocks[1]!.props!["fields"] as { field: string; value: string }[];
    fields.find((f) => f.field === "unit")!.value = "<script>alert(1)</script>";
    const { app } = await show(page);
    expect(app.querySelector("hyc-cell-edit img, hyc-cell-edit script")).toBeNull();
    const unit = cellInput<HTMLSelectElement>(app, "l1", "unit")!;
    expect(unit.options[0]!.textContent).toBe("<img src=x onerror=alert(1)>");
    // A value that matches no choice shows as a disabled placeholder, as text.
    const other = cellInput<HTMLSelectElement>(app, "l2", "unit")!;
    expect(other.options[0]!.disabled).toBe(true);
    expect(other.options[0]!.textContent).toBe("<script>alert(1)</script>");
  });
});

describe("actionEdit and editStart", () => {
  const base = (edit: unknown, more: Partial<Action> = {}): Action =>
    ({ id: "e", kind: "submit", label: "Set", scope: { level: "field", field: "f" }, props: { edit }, ...more }) as Action;

  it("decodes the edit and refuses what it cannot draw", () => {
    expect(actionEdit(base({}))?.input).toBe("text");
    expect(actionEdit(base({ input: "number", min: "0", max: 3 }))).toMatchObject({ input: "number", min: "0", max: "" });
    expect(actionEdit(base({ input: "choice", choices: Array.from({ length: 250 }, () => ({ value: "v", label: "L" })) }))?.choices).toHaveLength(200);
    expect(actionEdit(base("number"))).toBeNull();
    expect(actionEdit(base(null))).toBeNull();
    expect(actionEdit(base({ input: "multichoice" }))).toBeNull();
    expect(actionEdit(base({ input: "choice" }))).toBeNull();
    expect(actionEdit(base({}, { confirm: "Sure?" }))).toBeNull();
    expect(actionEdit(base({}, { kind: "open" }))).toBeNull();
    expect(actionEdit(base({}, { scope: { level: "block" } }))).toBeNull();
  });

  it("starts from raw with its kind, then the value; choices by raw, label, then value", () => {
    const num = actionEdit(base({ input: "number" }))!;
    expect(editStart(num, { field: "p", label: "P", value: "€ 12.50", kind: "money", raw: "12.50", currency: "EUR" })).toBe("12.50");
    expect(editStart(num, { field: "p", label: "P", value: "3", kind: "", raw: "9", currency: "" })).toBe("3");
    const unit = actionEdit(base({ input: "choice", choices: [{ value: "h", label: "hour" }, { value: "d", label: "day" }] }))!;
    expect(editStart(unit, { field: "u", label: "U", value: "day", kind: "", raw: "", currency: "" })).toBe("d");
    expect(editStart(unit, { field: "u", label: "U", value: "h", kind: "", raw: "", currency: "" })).toBe("h");
    expect(editStart(unit, undefined)).toBe("");
  });
});

it("keeps the first editable field when it also serves as the row title", async () => {
  const page = grid();
  for (const b of page.blocks) {
    const fields = b.props?.fields as { field: string; value: string }[] | undefined;
    const mon = fields?.find(f => f.field === "mon");
    if (mon) b.label = mon.value;
  }
  const { app, server } = await show(page);
  const row = app.querySelector<HTMLElement>('tr[data-hy-block="ann"]')!;
  key(row, "F2");
  const input = row.querySelector<HTMLInputElement>("th hyc-cell-edit input")!;
  expect(input).not.toBeNull();
  expect(document.activeElement).toBe(input);
  type(input, "6");
  key(input, "Enter");
  await settle(app);
  expect(server.submits[0]).toMatchObject({ action: "set-mon", subject: "ann", values: { value: "6" } });
});

it("moves up on Shift+Enter", async () => {
  const { app } = await show(grid());
  const input = cellInput(app, "bas", "mon")!;
  input.focus();
  key(input, "Enter", { shiftKey: true });
  expect(document.activeElement).toBe(cellInput(app, "ann", "mon"));
});
