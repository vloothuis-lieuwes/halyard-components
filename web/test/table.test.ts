import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import type { Action, Page } from "@sourcehaven/halyard";
import { T } from "../src/vocab";
import { afterEach, describe, expect, it } from "vitest";
import { fieldText } from "../src/format";
import { registerTable } from "../src/table";
import { addForm, fixturePage, setInput } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
  // Hash routing tests leave the opened path in the URL.
  history.replaceState(null, "", "/");
});

const show = (page: Page, server = new FakeServer(), routing?: "hash") =>
  mount(page, server, {
    setup: (app) => {
      if (routing) app.routing = routing;
      registerTable(app.renderers);
    },
  });
const text = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

function fire(el: Element, type: string, init: { clientY?: number } = {}): void {
  el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), init));
}

const sortPage = (): Page => {
  const p = fixturePage("table.json");
  addForm(p, "filter", "Filter", { id: "filter", kind: "open", label: "Filter", to: "/table" }, [
    { name: "q", label: "Search", value: "" },
    { name: "status", label: "Status", input: "choice", value: "", choices: [{ value: "ready", label: "Ready" }] },
    { name: "sort", label: "Sort", input: "choice", value: "-priority", choices: [{ value: "", label: "Default" }, { value: "priority", label: "p" }, { value: "-priority", label: "-p" }] },
  ]);
  return p;
};

describe("halyard-components.table@1", () => {
  it("draws columns, groups and cells", async () => {
    const { app } = await show(fixturePage("table.json"));
    expect([...app.querySelectorAll("thead th")].map(text)).toEqual(["Title", "Status", "Priority", "Effort", "Actions"]);
    expect(app.querySelectorAll("tr.hy-row")).toHaveLength(3);
    expect(app.querySelectorAll("tr.hy-table-group")).toHaveLength(2);
    const effort = app.querySelector('[data-hy-block="T-3"] [data-field="effort"]')!;
    expect(text(effort)).toContain("xl");
    expect(effort.classList).toContain("hy-align--end");
  });

  it("shows an instant field in the user's time zone", async () => {
    const page = fixturePage("table.json");
    const props = page.blocks[0]!.props as { fields: object[] };
    props.fields[2] = { field: "effort", label: "Effort", value: "Dec 5, 2026, 9:48 PM UTC", kind: "instant", raw: "2026-12-05T21:48:32.5974Z" };
    const { app } = await show(page);
    expect(text(app.querySelector('[data-hy-block="T-1"] [data-field="effort"]'))).toBe(fieldText(props.fields[2] as { value: string; kind: string; raw: string }));
    expect(text(app.querySelector('[data-hy-block="T-1"] [data-field="effort"]'))).not.toContain("UTC");
  });

  it("never shows or announces the id of an unlabelled row: its title link says Item (core 3)", async () => {
    const page = fixturePage("table.json");
    delete page.blocks[0]!.label;
    const { app } = await show(page, new FakeServer(), "hash");
    const row = app.querySelector('[data-hy-block="T-1"]')!;
    expect(text(row.querySelector("a.hy-title-link"))).toBe("Item");
    const names = [row, ...row.querySelectorAll("*")].map((e) => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("title") ?? ""} ${e.textContent ?? ""}`).join(" ");
    expect(names).not.toContain("T-1");
  });

  it("links the title to the row's navigation action", async () => {
    const { app, server } = await show(fixturePage("table.json"), new FakeServer(), "hash");
    const link = app.querySelector<HTMLAnchorElement>('[data-hy-block="T-1"] a.hy-title-link')!;
    expect(link.getAttribute("href")).toContain("/item/T-1");
    expect(app.querySelector('[data-hy-block="T-1"] .hy-row-actions [data-action="open"]')).toBeNull();
    link.click();
    await settle(app);
    expect(server.fetched).toContain("/item/T-1");
  });

  it("colours a row with its decoration and draws coloured fields as tags", async () => {
    const page = fixturePage("table.json");
    page.blocks[0] = {
      ...page.blocks[0]!,
      decor: [
        { name: "halyard-components.shade@1", props: { tone: "active" } },
        { name: T.looks, props: { looks: [{ key: "status", color: { slot: 9, of: 12 } }] } },
      ],
    };
    const { app } = await show(page);
    expect(app.querySelector('tr[data-hy-block="T-1"]')!.classList).toContain("hy-shade--active");
    expect(app.querySelector('[data-hy-block="T-1"] [data-field="status"] .hy-tag')!.classList).toContain("hyc-s9");
  });

  it("makes a one-input field action the value itself", async () => {
    const { app } = await show(fixturePage("table.json"));
    const cell = app.querySelector('[data-hy-block="T-1"] [data-field="priority"]')!;
    const edit = cell.querySelector<HTMLButtonElement>("button.hy-field-edit")!;
    expect(edit.getAttribute("data-action")).toBe("priority");
    expect(text(edit)).toBe("high");
    expect(cell.querySelector(".hy-actions")).toBeNull();
  });

  it("sorts by column headers through the sort input", async () => {
    const { app, server } = await show(sortPage());
    const head = app.querySelector('thead th[aria-sort="descending"]')!;
    expect(text(head)).toContain("Priority");
    expect(app.querySelectorAll("thead button.hy-sort")).toHaveLength(1);
    head.querySelector<HTMLButtonElement>("button.hy-sort")!.click();
    await settle(app);
    // Descending goes back to the default order.
    expect(server.fetched.at(-1)).toBe("/table");
  });

  it("sorts ascending first from the default order", async () => {
    const page = sortPage();
    setInput(page, "filter", "sort", "");
    const { app, server } = await show(page);
    expect(app.querySelector("thead th[aria-sort]")).toBeNull();
    app.querySelector<HTMLButtonElement>("thead button.hy-sort")!.click();
    await settle(app);
    expect(server.fetched.at(-1)).toBe("/table?sort=priority");
  });

  it("draws a one-text-input submit as the + Add row and clears it once stored", async () => {
    const page = fixturePage("table.json");
    addForm(page, "add", "Add", { id: "add", label: "Add", kind: "submit" }, [{ name: "title", label: "Title", required: true }], true);
    const { app, server } = await show(page);
    expect(app.querySelector(".hy-page-actions [data-action='add'], header [data-action='add']")).toBeNull();
    app.querySelector<HTMLButtonElement>(".hy-quick-add-button")!.click();
    await settle(app);
    const input = app.querySelector<HTMLInputElement>(".hy-quick-add input")!;
    input.value = "New row";
    input.dispatchEvent(new Event("input"));
    app.querySelector(".hy-quick-add form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "add", values: { title: "New row" } });
    expect(app.querySelector<HTMLInputElement>(".hy-quick-add input")!.value).toBe("");
  });

  it("gives checkboxes to selectable rows only and holds one group key (spec 6.8)", async () => {
    const page = fixturePage("table.json");
    page.classes = { a: { actions: ["close"], select: "a" }, b: { actions: ["close"], select: "b" }, n: { actions: [] } };
    page.blocks[0]!.class = "a";
    page.blocks[1]!.class = "b";
    page.blocks[2]!.class = "n";
    page.blocks.push({ ...structuredClone(page.blocks[0]!), id: "T-4", label: "Fourth" });
    page.actions = [...(page.actions ?? []), { id: "close", kind: "submit", label: "Close", scope: { level: "block" }, many: true } as Action];
    const { app } = await show(page);
    const box = (id: string) => app.querySelector<HTMLInputElement>(`tr[data-hy-block="${id}"] td.hy-col-check input`);
    expect(box("T-3")).toBeNull();
    box("T-1")!.click();
    await settle(app);
    const other = box("T-2")!;
    expect(other.getAttribute("aria-disabled")).toBe("true");
    expect(app.querySelector(`#${other.getAttribute("aria-describedby")}`)!.textContent).toContain("another kind");
    other.click();
    await settle(app);
    expect(app.querySelector('tr[data-hy-block="T-2"]')!.classList).not.toContain("hy-chosen");
    box("T-1")!.click();
    await settle(app);
    box("T-1")!.click();
    box("T-4")!.dispatchEvent(new MouseEvent("click", { shiftKey: true, bubbles: true, cancelable: true }));
    await settle(app);
    expect([...app.querySelectorAll<HTMLElement>("tr.hy-chosen")].map((r) => r.dataset["hyBlock"])).toEqual(["T-1", "T-4"]);
    const all = app.querySelector<HTMLInputElement>('input[aria-label="Select all"]')!;
    expect(all.checked).toBe(true);
    all.click();
    await settle(app);
    expect(app.querySelectorAll("tr.hy-chosen")).toHaveLength(0);
    box("T-2")!.click();
    await settle(app);
    // Select-all now means the rows of key b: T-2 alone, so it shows as checked.
    expect(all.checked).toBe(true);
    expect(box("T-1")!.getAttribute("aria-disabled")).toBe("true");
  });

  it("offers checkboxes when bulk actions exist, and select all", async () => {
    const page = fixturePage("table.json");
    page.classes = { r: { edit: ["priority"], actions: ["close"] } };
    page.blocks[2]!.class = "r";
    page.actions = [...(page.actions ?? []), { id: "close", label: "Close", scope: { level: "block" }, kind: "submit", many: true } as Action];
    const { app, server } = await show(page);
    const boxes = app.querySelectorAll<HTMLInputElement>("tr.hy-row td.hy-col-check input");
    expect(boxes).toHaveLength(3);
    expect(app.querySelector("tr.hy-table-group th")!.getAttribute("colspan")).toBe("5");
    for (const i of [0, 2]) {
      boxes[i]!.click();
    }
    await settle(app);
    expect(app.querySelectorAll("tr.hy-chosen")).toHaveLength(2);
    [...app.querySelectorAll<HTMLButtonElement>(".hy-bulk button")].find((b) => text(b) === "Close")!.click();
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "close", subjects: ["T-1", "T-3"] });

    const all = app.querySelector<HTMLInputElement>('th.hy-col-check input[aria-label="Select all"]')!;
    all.checked = true;
    all.dispatchEvent(new Event("change"));
    await settle(app);
    expect(app.querySelectorAll("tr.hy-chosen")).toHaveLength(3);
    expect(app.querySelector<HTMLInputElement>('th.hy-col-check input')!.checked).toBe(true);
    all.checked = false;
    all.dispatchEvent(new Event("change"));
    await settle(app);
    expect(app.querySelectorAll("tr.hy-chosen")).toHaveLength(0);
  });

  it("selects all rows of one group from its heading", async () => {
    const page = fixturePage("table.json");
    page.classes = { r: { edit: ["priority"], actions: ["close"] } };
    page.blocks[2]!.class = "r";
    page.actions = [...(page.actions ?? []), { id: "close", label: "Close", scope: { level: "block" }, kind: "submit", many: true } as Action];
    const { app } = await show(page);
    const groups = [...app.querySelectorAll<HTMLInputElement>("tr.hy-table-group td.hy-col-check input")];
    expect(groups).toHaveLength(2);
    groups[0]!.checked = true;
    groups[0]!.dispatchEvent(new Event("change"));
    await settle(app);
    const first = app.querySelector("tr.hy-table-group")!;
    const inFirst: string[] = [];
    for (let r = first.nextElementSibling; r && !r.classList.contains("hy-table-group"); r = r.nextElementSibling) inFirst.push(r.getAttribute("data-hy-block")!);
    expect([...app.querySelectorAll("tr.hy-chosen")].map((r) => r.getAttribute("data-hy-block"))).toEqual(inFirst);
    expect(app.querySelector(".hy-bulk")).not.toBeNull();
  });

  it("collapses a group from its heading", async () => {
    const { app } = await show(fixturePage("table.json"));
    const before = app.querySelectorAll("tr.hy-row").length;
    const toggle = app.querySelector<HTMLButtonElement>("tr.hy-table-group .hy-group-toggle")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    toggle.click();
    await settle(app);
    expect(app.querySelectorAll("tr.hy-row").length).toBeLessThan(before);
    expect(app.querySelector("tr.hy-table-group .hy-group-toggle")!.getAttribute("aria-expanded")).toBe("false");
    app.querySelector<HTMLButtonElement>("tr.hy-table-group .hy-group-toggle")!.click();
    await settle(app);
    expect(app.querySelectorAll("tr.hy-row")).toHaveLength(before);
  });

  it("draws the query form as a toolbar with + Filter", async () => {
    const { app, server } = await show(sortPage());
    expect(app.querySelector(".hy-filters")).toBeNull();
    const bar = app.querySelector(".hyc-toolbar")!;
    expect(bar.querySelector('input[type="search"]')).not.toBeNull();
    expect(bar.querySelector(".hyc-sort select")).not.toBeNull();
    // Status is unset, so it is behind + Filter.
    expect(bar.querySelector('[data-filter="status"]')).toBeNull();
    bar.querySelector<HTMLButtonElement>(".hyc-add-filter")!.click();
    await settle(app);
    const item = [...app.querySelectorAll<HTMLButtonElement>('.hyc-popover [role="menuitem"]')].find((b) => text(b) === "Status")!;
    item.click();
    await settle(app);
    const radio = app.querySelector<HTMLInputElement>('[data-filter="status"] .hyc-popover input[type="radio"]')!;
    radio.checked = true;
    radio.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.fetched.at(-1)).toBe("/table?status=ready&sort=-priority");
  });

  it("shows a set filter as a chip with its choice label, and clears it", async () => {
    const page = sortPage();
    setInput(page, "filter", "status", "ready");
    const { app, server } = await show(page);
    const chip = app.querySelector('[data-filter="status"]')!;
    expect(text(chip.querySelector(".hyc-chip-open"))).toBe("Status: Ready");
    chip.querySelector<HTMLButtonElement>(".hyc-chip-clear")!.click();
    await settle(app);
    expect(server.fetched.at(-1)).toBe("/table?sort=-priority");
  });

  describe("a date filter", () => {
    const datePage = (due = ""): Page => {
      const p = fixturePage("table.json");
      addForm(p, "filter", "Filter", { id: "filter", kind: "open", label: "Filter", to: "/table" }, [
        { name: "q", label: "Search", value: "" },
        { name: "due", label: "Due", input: "date", value: due },
      ]);
      return p;
    };
    const nl = (): FakeServer => {
      const server = new FakeServer();
      server.shell = { ...server.shell, lang: "nl", timeZone: "Europe/Amsterdam" };
      return server;
    };
    const openDue = async (app: HalyardAppElement): Promise<HTMLInputElement> => {
      app.querySelector<HTMLButtonElement>(".hyc-add-filter")!.click();
      await settle(app);
      [...app.querySelectorAll<HTMLButtonElement>('.hyc-popover [role="menuitem"]')].find((b) => text(b) === "Due")!.click();
      await settle(app);
      return app.querySelector<HTMLInputElement>('[data-filter="due"] .hyc-popover hyc-date-field input.hyc-date-text')!;
    };
    const typeIn = (input: HTMLInputElement, v: string): void => {
      input.value = v;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const enter = (input: HTMLInputElement): KeyboardEvent => {
      const e = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
      input.dispatchEvent(e);
      return e;
    };

    it("is the date field in the shell language, named by the filter, and queries the ISO day", async () => {
      const server = nl();
      const { app } = await show(datePage(), server);
      const due = await openDue(app);
      expect(due.getAttribute("aria-label")).toBe("Due");
      typeIn(due, "24-12-2026");
      enter(due);
      await settle(app);
      expect(server.fetched.at(-1)).toBe("/table?due=2026-12-24");
    });

    it("sends nothing for text that is not a date, and keeps it marked across redraws", async () => {
      const server = nl();
      const { app } = await show(datePage(), server);
      const due = await openDue(app);
      const before = server.fetched.length;
      typeIn(due, "31-02-2026");
      enter(due);
      await settle(app);
      expect(server.fetched.length).toBe(before);
      // A redraw of the toolbar, such as from typing in the search box, keeps the text.
      app.querySelector<HTMLElement & { requestUpdate(): void }>("hyc-filters")!.requestUpdate();
      await settle(app);
      const now = app.querySelector<HTMLInputElement>('[data-filter="due"] input.hyc-date-text')!;
      expect(now.value).toBe("31-02-2026");
      expect(now.getAttribute("aria-invalid")).toBe("true");
    });

    it("Escape closes the calendar first, then the popover", async () => {
      const { app } = await show(datePage(), nl());
      const due = await openDue(app);
      due.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true, cancelable: true }));
      await settle(app);
      const day = app.querySelector<HTMLElement>(".hyc-calendar td[tabindex='0']")!;
      day.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      await settle(app);
      expect(app.querySelector(".hyc-calendar")).toBeNull();
      expect(app.querySelector('[data-filter="due"] .hyc-popover')).not.toBeNull();
      const field = app.querySelector<HTMLInputElement>('[data-filter="due"] input.hyc-date-text')!;
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      await settle(app);
      expect(app.querySelector('[data-filter="due"] .hyc-popover')).toBeNull();
    });

    it("keeps the applied date in the field while its query is on its way", async () => {
      const server = nl();
      const { app } = await show(datePage(), server);
      const due = await openDue(app);
      typeIn(due, "24-12-2026");
      enter(due);
      const bar = app.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>("hyc-filters")!;
      await bar.updateComplete;
      const f = app.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[data-filter="due"] hyc-date-field')!;
      await f.updateComplete;
      expect(app.querySelector<HTMLInputElement>('[data-filter="due"] input.hyc-date-text')!.value).toBe("24-12-2026");
    });

    it("sets typed text before the popover closes", async () => {
      const server = nl();
      const { app } = await show(datePage(), server);
      const due = await openDue(app);
      due.focus();
      typeIn(due, "2-1-2027");
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await settle(app);
      expect(server.fetched.at(-1)).toBe("/table?due=2027-01-02");
    });

    it("shows a set date on its chip in the shell language", async () => {
      const { app } = await show(datePage("2026-12-24"), nl());
      expect(text(app.querySelector('[data-filter="due"] .hyc-chip-open'))).toBe("Due: 24-12-2026");
    });
  });

  it("offers only server positions in allowed groups when moving across pages", async () => {
    const page = fixturePage("table.json");
    page.actions = [...(page.actions ?? []), {
      id: "order", label: "Order", scope: { level: "gesture", gesture: "drop", target: { kind: "halyard-components.group@1" } },
      kind: "submit", props: { order: "manual", positions: [
        { target: "g:ready", label: "First on next page", value: "next" },
        { target: "g:done", label: "Not available", value: "denied" },
      ] },
    } as Action];
    page.classes = { r: { drop: ["g:ready"] } };
    const { app, server } = await show(page);
    app.querySelector<HTMLButtonElement>('[data-hy-block="T-2"] .hy-drag-handle')!.click();
    await settle(app);
    const dialog = app.querySelector("dialog.hyc-placement")!;
    expect(dialog.textContent).not.toContain("Not available");
    [...dialog.querySelectorAll("button")].find((b) => b.textContent === "First on next page")!.click();
    await settle(app);
    expect(server.submits).toMatchObject([{ action: "order", subject: "T-2", target: "g:ready", values: { position: "next" } }]);
  });

  it("orders rows by hand with the drag handle", async () => {
    const page = fixturePage("table.json");
    page.actions = [
      ...(page.actions ?? []),
      { id: "order", label: "Order", scope: { level: "gesture", gesture: "drop", target: { kind: "halyard-components.group@1" } }, kind: "submit", props: { order: "manual" } } as Action,
    ];
    page.classes = { r: { edit: ["priority"], drop: ["g:ready", "g:done"] } };
    const { app, server } = await show(page);
    expect(app.querySelector('[data-hy-block="T-3"] .hy-drag-handle')).toBeNull();
    const handle = app.querySelector('[data-hy-block="T-2"] .hy-drag-handle')!;
    expect(handle.getAttribute("draggable")).toBe("true");
    let image: Element | null = null;
    const dt = { effectAllowed: "", setData: () => {}, setDragImage: (el: Element) => void (image = el) };
    handle.dispatchEvent(Object.assign(new Event("dragstart", { bubbles: true, cancelable: true }), { dataTransfer: dt, clientX: 0, clientY: 0 }));
    // The preview is the row, not the small handle.
    expect(image).toBe(app.querySelector('tr[data-hy-block="T-2"]'));
    await settle(app);
    const t1 = app.querySelector<HTMLElement>('tr[data-hy-block="T-1"]')!;
    t1.getBoundingClientRect = () => ({ top: 0, height: 100, bottom: 100, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON() {} });
    fire(t1, "dragover", { clientY: 10 });
    await settle(app);
    expect(t1.classList).toContain("hy-drop-top");
    fire(t1, "drop");
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "order", subject: "T-2", target: "g:ready", values: { before: "T-1" } });
  });

  it("draws a text@1 lead above and footer Markdown below the table", async () => {
    const page = fixturePage("table.json");
    page.blocks.unshift({ id: "lead", type: T.text, props: { text: "Sorted by priority.", markdown: "Sorted by **priority**." } });
    page.props = { ...(page.props ?? {}), footer: "[More](/table?all=1)" };
    const { app } = await show(page, new FakeServer(), "hash");
    expect(text(app.querySelector(".hy-lens-lead strong"))).toBe("priority");
    expect(app.querySelector("table [data-hy-block=lead]")).toBeNull();
    expect(app.querySelector(".hy-view-text--footer a")!.getAttribute("href")).toContain("/table?all=1");
  });
});

it("remembers a resized title column when the host enables preferences", async () => {
  const page = fixturePage("table.json");
  const { app } = await mount(page, new FakeServer(), {
    setup: a => { a.setAttribute("data-table-preferences", ""); registerTable(a.renderers); },
  });
  const grip = app.querySelector(".hy-column-grip")!;
  grip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
  await settle(app);
  expect(grip.parentElement!.style.minWidth).toBe("80px");
  const key = "hy-table:" + page.path.split("?")[0];
  expect(JSON.parse(localStorage.getItem(key)!).widths["@title"]).toBe(80);
  localStorage.removeItem(key);
});

it("does not submit twice or erase the next draft when quick add is slow", async () => {
  const page = fixturePage("table.json");
  addForm(page, "add", "Add", { id: "add", label: "Add", kind: "submit" }, [{ name: "title", label: "Title", required: true }], true);
  let finish!: () => void;
  const server = new FakeServer();
  server.answer = () => new Promise(resolve => { finish = () => resolve({ outcome: "stored" }); });
  const { app } = await show(page, server);
  app.querySelector<HTMLButtonElement>(".hy-quick-add-button")!.click();
  await settle(app);
  const input = app.querySelector<HTMLInputElement>(".hy-quick-add input")!;
  input.value = "First";
  input.dispatchEvent(new Event("input"));
  for (let i = 0; i < 2; i++) input.form!.dispatchEvent(new Event("submit", { cancelable: true }));
  await settle(app);
  input.value = "Second";
  input.dispatchEvent(new Event("input"));
  finish();
  await settle(app);
  expect(server.submits).toHaveLength(1);
  expect(input.value).toBe("Second");
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await settle(app);
  expect(document.activeElement).toBe(app.querySelector(".hy-quick-add-button"));
});

it("selects visible rows by keyboard and excludes collapsed groups from select all", async () => {
  const page = fixturePage("table.json");
  page.classes = { r: { actions: ["close"] } };
  page.blocks[2]!.class = "r";
  page.actions = [...(page.actions ?? []), { id: "close", label: "Close", scope: { level: "block" }, kind: "submit", many: true } as Action];
  const { app, server } = await show(page);
  const first = app.querySelector<HTMLElement>("tr.hy-row")!;
  first.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
  await settle(app);
  expect(first.classList.contains("hy-chosen")).toBe(true);
  const all = app.querySelector<HTMLInputElement>("thead input")!;
  expect(all.indeterminate).toBe(true);
  app.querySelector<HTMLButtonElement>(".hy-group-toggle")!.click();
  await settle(app);
  all.click();
  await settle(app);
  expect(app.querySelectorAll("tr.hy-chosen").length).toBeGreaterThan(0);
  const visible = [...app.querySelectorAll<HTMLElement>("tr.hy-chosen")].map(r => r.dataset.hyBlock);
  [...app.querySelectorAll<HTMLButtonElement>(".hy-bulk button")].find(b => text(b) === "Close")!.click();
  await settle(app);
  expect(server.submits[0]?.subjects).toEqual(visible);
});

it("hides and restores table columns without removing their cells", async () => {
  const page = fixturePage("table.json");
  const { app } = await mount(page, new FakeServer(), {
    setup: a => { a.setAttribute("data-table-preferences", ""); registerTable(a.renderers); },
  });
  const col = app.querySelector<HTMLTableCellElement>("td[data-field]")!;
  const toggle = app.querySelector<HTMLInputElement>(".hy-columns input")!;
  toggle.click();
  await settle(app);
  expect(col.isConnected && col.hidden).toBe(true);
  const key = "hy-table:" + page.path.split("?")[0];
  expect(JSON.parse(localStorage.getItem(key)!).hidden).toEqual([col.dataset.field]);
  app.querySelector<HTMLButtonElement>(".hy-columns button")!.click();
  await settle(app);
  expect(col.hidden).toBe(false);
  localStorage.removeItem(key);
});
