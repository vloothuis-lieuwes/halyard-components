import { readFileSync } from "node:fs";
import { T } from "../src/vocab";
import type { Action, Markup, Page } from "@sourcehaven/halyard";
import type { FileTransport } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it } from "vitest";
import { registerItem } from "../src/item";
import { commentActionOf, commentCount, editActionOf } from "../src/ui";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const show = (page: Page, files?: FileTransport) =>
  mount(page, new FakeServer(), { ...(files ? { files } : {}), setup: (app) => registerItem(app.renderers) });
const text = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

describe("halyard-components.item@1", () => {
  it("applies both comparison choices on change and offers swap", async () => {
    const page = fixturePage("item.json");
    page.props = { navigate: ["changes"] };
    const choices = [{ value: "1", label: "Version 1" }, { value: "current", label: "Current" }];
    page.blocks.unshift(...["base", "target"].map((name, i) => ({
      id: name, type: "halyard.input@1", label: name, props: { name, input: "choice", choices, value: choices[i]!.value, required: true },
    })));
    page.markup!.unshift({ id: "compare", kind: "halyard.form@1", label: "Compare", start: "base", end: "target" });
    page.actions!.push(
      { id: "compare", kind: "open", label: "Compare", to: page.path, form: "compare", scope: { level: "markup", target: "compare" } },
      { id: "swap", kind: "open", label: "Swap", to: "/swap", props: { icon: "swap" }, scope: { level: "markup", target: "compare" } },
    );
    const { app, server } = await show(page);
    expect(app.querySelector(".hyc-compare [data-action=swap]")).toBeTruthy();
    expect(app.querySelector('form[data-hy-form="compare"]')).toBeNull();
    const sel = app.querySelector<HTMLSelectElement>(".hyc-compare select[name=target]")!;
    sel.value = "1";
    sel.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.fetched.at(-1)).toContain("base=1&target=1");
  });

  it.each(["inline", "list"])("draws %s relations with a fallback symbol and the offered actions", async (relationList) => {
    const page = fixturePage("item.json");
    page.markup!.find(m => m.id === "part:deps")!.props = { relationList };
    page.markup!.find(m => m.id === "part:blocks")!.props = { collapsed: true };
    page.classes!["related"] = { actions: ["remove"] };
    page.actions!.push(
      { id: "remove", kind: "submit", label: "Remove", props: { icon: "unlink" }, scope: { level: "block", target: "dep:T-2" } },
      { id: "add", kind: "open", to: "/add", label: "Add", props: { icon: "plus" }, scope: { level: "markup", target: "part:deps" } },
    );
    const { app } = await show(page);
    const group = app.querySelector(".hy-relations--" + relationList)!;
    expect(group.querySelector(".hy-fold")).toBeNull();
    expect(app.querySelector('[data-hy-markup="part:blocks"] .hy-fold')).not.toBeNull();
    expect(group.querySelector(".hy-relation-icon path")).not.toBeNull();
    expect(group.querySelector('[data-action="remove"]')?.getAttribute("title")).toBe("Remove");
    expect(group.querySelector(".hy-relation-items > .hy-actions:last-child [data-action=add]")).not.toBeNull();
  });

  it("draws the item's record as a card like any record, then sections and parts", async () => {
    const { app } = await show(fixturePage("item.json"));
    expect(app.querySelector(".hy-lens--item .hy-item")).not.toBeNull();
    const card = app.querySelector('.hy-item > article.hy-block[data-hy-block="T-1"]')!;
    expect(text(card.querySelector(".hy-title"))).toBe("Fix login");
    expect(text(card.querySelector(".hy-key"))).toBe("T-1");
    expect(app.querySelector(".hy-item-header, .hy-item-title")).toBeNull();
    expect(app.querySelectorAll(".hy-item-section")).toHaveLength(2);
    expect(app.querySelectorAll(".hy-item-part")).toHaveLength(2);
    // A move of the item is a page action, not an action of its record.
    const start = [...app.querySelectorAll("button")].filter((b) => text(b).includes("Start"));
    expect(start.length).toBeGreaterThan(0);
    expect(start.some((b) => card.contains(b))).toBe(false);
    expect(app.querySelector('[data-hy-markup="part:blocks"] [data-action="adddep"]')).not.toBeNull();
    expect(text(app.querySelector('[data-hy-section="sec:about"] .hy-markdown strong'))).toBe("cannot");
    expect(app.querySelector('[data-hy-section="part:deps"] [data-hy-block="dep:T-2"]')).not.toBeNull();
  });

  it("wraps the item's record in its surface like any block", async () => {
    const page = fixturePage("item.json");
    page.blocks[0]!.decor = [...(page.blocks[0]!.decor ?? []), { name: T.surface, props: { variant: "card" } }];
    const { app } = await show(page);
    const box = app.querySelector('.hy-decor-box[data-hy-decor="halyard-components.surface@1"]')!;
    expect(box.classList).toContain("hy-surface--card");
    expect(box.querySelector('article.hy-block[data-hy-block="T-1"]')).not.toBeNull();
  });

  it("makes the first field action of the item's record the value itself and runs it without values", async () => {
    const { app, server } = await show(fixturePage("item.json"));
    const edit = app.querySelector<HTMLButtonElement>('[data-hy-block="T-1"] [data-field="priority"] button.hy-field-edit')!;
    expect(edit.getAttribute("data-action")).toBe("priority");
    edit.click();
    await settle(app);
    // A server that needs a value answers needs_input (core 7.2).
    expect(server.submits[0]).toMatchObject({ action: "priority", subject: "T-1", field: "priority" });
    expect(server.submits[0]!.values).toBeUndefined();
  });

  it("draws coloured fields of the item's record as tags", async () => {
    const page = fixturePage("item.json");
    page.blocks[0]!.decor = [...(page.blocks[0]!.decor ?? []), { name: T.looks, props: { looks: [{ key: "status", tone: "success" }] } }];
    const { app } = await show(page);
    const tag = app.querySelector('[data-hy-block="T-1"] [data-field="status"] .hy-tag')!;
    expect(tag.classList).toContain("hyc-t-success");
    expect(tag.querySelector(".hy-tone-icon")!.getAttribute("aria-label")).toBe("Success");
  });

  it("selects the item's record on focus", async () => {
    const { app } = await show(fixturePage("item.json"));
    app.querySelector<HTMLElement>('[data-hy-block="T-1"]')!.focus();
    await settle(app);
    expect(app.querySelector('[data-hy-block="T-1"]')!.classList).toContain("hy-selected");
  });

  it("draws a record's links where the record stands, once", async () => {
    const page = fixturePage("item.json");
    page.links = [{ id: "dep", kind: T.depends, from: "T-1", to: "dep:T-2" }];
    const { app } = await show(page);
    const lists = app.querySelectorAll(".hy-links");
    expect(lists).toHaveLength(1);
    expect(lists[0]!.previousElementSibling?.getAttribute("data-hy-block")).toBe("T-1");
    expect(text(lists[0]!.querySelector(".hy-link"))).toContain("Fix login → Write docs");
  });

  it("draws a page without blocks", async () => {
    const page = fixturePage("item.json");
    page.blocks = [];
    page.markup = [];
    page.actions = (page.actions ?? []).filter((a) => a.scope.level === "page");
    page.classes = {};
    const { app } = await show(page);
    expect(app.querySelector(".hy-lens--item .hy-item")).not.toBeNull();
  });

  it("shows a self-linked file once with its size and download action", async () => {
    const page = fixturePage("widgets/value-file.json");
    const file = page.blocks.find(b => b.id === "f:har")!;
    file.props = { fields: [{ field: "size", label: "Size", value: "1.5 MB" }] };
    page.links!.find(l => l.id === "dl1")!.from = file.id;
    const calls: string[] = [];
    const { app } = await show(page, { upload: async () => "", download: async path => void calls.push(path) });
    const card = app.querySelector(".hy-attachment")!;
    expect(text(card).match(/session\.har/g)).toHaveLength(1);
    expect(text(card)).toContain("HAR · 1.5 MB · Download");
    card.querySelector<HTMLButtonElement>(".hy-download")!.click();
    await settle(app);
    expect(calls).toEqual(["/files/TKT-12/session.har"]);
  });

  it("draws downloads of the item's record on the file cards at the root", async () => {
    const files: FileTransport = { upload: async () => "", download: async () => {} };
    const page = fixturePage("widgets/value-file.json");
    page.markup = [];
    const { app } = await show(page, files);
    expect(app.querySelector('.hy-item > [data-hy-block="f:har"]')).not.toBeNull();
    expect(app.querySelector(".hy-downloads")).toBeNull();
    expect(app.querySelector('[data-hy-block="f:har"] [data-link="dl1"]')).not.toBeNull();
  });

  it("lists downloads related to the item's record and fetches them with the file transport, never navigating", async () => {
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

  it("hides a form label that repeats the label of its open tab", async () => {
    const page = fixturePage("item-form.json");
    const ms = page.markup!.filter((m) => m.id !== "sec:task");
    ms.unshift({ id: "tab:task", kind: T.tab, label: "Task details", start: "T-7", end: "in:note", props: { open: true } });
    for (const m of ms) if (m.id === "form:task" || m.id === "sec:notes") m.parent = "tab:task";
    page.markup = ms;
    const { app } = await show(page);
    expect(app.querySelector(".hy-tab-bar")).not.toBeNull();
    const form = app.querySelector('.hyc-form-repeats-section form[data-hy-form="form:task"]');
    expect(form?.getAttribute("aria-label")).toBe("Task details");
    expect(app.querySelector('.hyc-form-repeats-section form[data-hy-form="form:note"]')).toBeNull();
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

describe("comment action (vocabulary 5.5)", () => {
  const PATH = "widgets/item-comments.json";
  const act = (props: Record<string, unknown>, more: Record<string, unknown> = {}): Action =>
    ({ id: "c", kind: "open", label: "c", to: "/c", scope: { level: "markup", target: "g" }, props: { icon: "comment", ...props }, ...more }) as Action;

  it("draws a speech bubble with its count after the heading and keeps other actions as buttons", async () => {
    const { app, server } = await show(fixturePage(PATH));
    const head = app.querySelector('.hy-mhead[data-hy-markup="s:recipients"]')!;
    const bubble = head.querySelector<HTMLElement>('.hyc-comments[data-action="c:recipients"]')!;
    expect(bubble.getAttribute("aria-label")).toBe("2 comments on Recipients");
    expect(bubble.getAttribute("title")).toBe("2 comments on Recipients");
    expect(bubble.querySelector("svg.hy-icon")).not.toBeNull();
    expect(text(bubble.querySelector('[aria-hidden="true"].hyc-comments-count'))).toBe("2");
    expect(bubble.previousElementSibling?.classList).toContain("hy-mtitle");
    expect(bubble.closest(".hy-fold, .hy-mtitle")).toBeNull();
    expect(head.querySelector('.hy-actions [data-action="c:recipients"]')).toBeNull();
    expect(text(head.querySelector('.hy-actions [data-action="history"] .hy-act-label'))).toBe("History");
    bubble.click();
    await settle(app);
    expect(server.fetched).toContain("/w/thread-comments");
  });

  it("draws the bubble alone without comments", async () => {
    const { app } = await show(fixturePage(PATH));
    const bubble = app.querySelector<HTMLElement>('.hyc-comments[data-action="c:purpose"]')!;
    expect(bubble.getAttribute("aria-label")).toBe("Comment on Purpose");
    expect(text(bubble)).toBe("");
  });

  it("draws only the first as a bubble", async () => {
    const page = fixturePage(PATH);
    page.actions = [...page.actions!, act({}, { id: "second", label: "Second", scope: { level: "markup", target: "s:recipients" } })];
    const { app } = await show(page);
    expect(app.querySelectorAll('.hy-mhead[data-hy-markup="s:recipients"] .hyc-comments')).toHaveLength(1);
    expect(app.querySelector('.hy-actions [data-action="second"]')).not.toBeNull();
  });

  it("needs an open action without a form on a section or group", () => {
    const g = { id: "g", kind: "halyard-components.group@1", label: "G" } as Markup;
    expect(commentActionOf(g, [act({})])?.id).toBe("c");
    expect(commentActionOf({ ...g, kind: "halyard.section@1" }, [act({})])?.id).toBe("c");
    expect(commentActionOf({ ...g, kind: "halyard-components.tab@1" }, [act({})])).toBeNull();
    expect(commentActionOf(g, [act({}, { kind: "submit" })])).toBeNull();
    expect(commentActionOf(g, [act({}, { form: "f" })])).toBeNull();
    expect(commentActionOf(g, [act({ icon: "edit" })])).toBeNull();
  });

  it("reads a bad count as none and caps a large one", () => {
    for (const count of [undefined, 0, -1, 1.5, "2", null, NaN, Infinity, {}]) expect(commentCount(act({ count }))).toBe("");
    expect(commentCount(act({ count: 1 }))).toBe("1");
    expect(commentCount(act({ count: 99 }))).toBe("99");
    expect(commentCount(act({ count: 1e9 }))).toBe("99+");
  });
});

describe("edit action (vocabulary 5.4)", () => {
  it("draws the block's edit action as a pen in its corner and keeps other actions as buttons", async () => {
    const { app, server } = await show(fixturePage("widgets/item-body.json"));
    const block = app.querySelector('[data-hy-block="body"]')!;
    expect(block.classList).toContain("hy-has-edit");
    const pen = block.querySelector<HTMLButtonElement>(".hy-edit-rail > button.hy-edit-corner")!;
    expect(pen.getAttribute("aria-label")).toBe("Edit description");
    expect(pen.getAttribute("title")).toBe("Edit description (b)");
    expect(pen.getAttribute("aria-keyshortcuts")).toBe("b");
    expect(pen.querySelector("svg.hy-icon")).not.toBeNull();
    expect(text(pen)).toBe("");
    // The pen comes first, so it can stick for the block's whole height.
    expect(block.firstElementChild?.classList).toContain("hy-edit-rail");
    // Not a labelled button, and not the title link.
    expect(block.querySelector('.hy-actions [data-action="edit"]')).toBeNull();
    expect(block.querySelector(".hy-title-link")).toBeNull();
    expect(text(block.querySelector('.hy-actions [data-action="comment"] .hy-act-label'))).toBe("Comment");
    pen.click();
    await settle(app);
    expect(server.fetched).toContain("/w/input-markdown");
  });

  it("still runs the edit action by its key while the block is selected", async () => {
    const { app, server } = await show(fixturePage("widgets/item-body.json"));
    const block = app.querySelector<HTMLElement>('[data-hy-block="body"]')!;
    block.focus();
    await settle(app);
    block.dispatchEvent(new KeyboardEvent("keydown", { key: "b", bubbles: true, cancelable: true }));
    await settle(app);
    expect(server.fetched).toContain("/w/input-markdown");
  });

  it("puts the edit action of the item's record in the record's corner", async () => {
    const page = fixturePage("item.json");
    page.actions = [...(page.actions ?? []), { id: "hedit", kind: "submit", label: "Edit item", scope: { level: "block", target: "T-1" }, props: { icon: "edit" } }];
    page.classes = { ...page.classes, h: { ...page.classes?.["h"], actions: ["hedit"] } };
    const { app, server } = await show(page);
    const pen = app.querySelector<HTMLButtonElement>('[data-hy-block="T-1"] > .hy-edit-rail [data-action="hedit"]')!;
    expect(pen.getAttribute("aria-label")).toBe("Edit item");
    expect(pen.getAttribute("title")).toBe("Edit item");
    expect(app.querySelector('[data-hy-block="T-1"] .hy-actions [data-action="hedit"]')).toBeNull();
    pen.click();
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "hedit", subject: "T-1" });
  });

  it("finds only the first block action whose props.icon is edit", () => {
    const a = (id: string, props?: Record<string, unknown>, level: "block" | "field" = "block"): Action =>
      ({ id, kind: "submit", label: id, scope: level === "field" ? { level, field: "x" } : { level }, ...(props ? { props } : {}) }) as Action;
    expect(editActionOf([a("p"), a("e1", { icon: "edit" }), a("e2", { icon: "edit" })])?.id).toBe("e1");
    expect(editActionOf([a("x", { icon: "pen" }), a("f", { icon: "edit" }, "field")])).toBeNull();
  });
});

describe("halyard-components.item@1 layout and titles", () => {
  const page = (): Page =>
    ({
      path: "/x",
      position: "p",
      title: "Item X",
      subject: "X-1",
      lens: T.item,
      blocks: [
        { id: "head", type: T.record, label: "Item X", props: { key: "X-1", fields: [{ field: "status", label: "Status", value: "Open" }] } },
        { id: "card", type: T.record, label: "Request", props: { fields: [{ field: "", label: "By", value: "Ann" }] } },
        { id: "note", type: T.text, props: { text: "Sign off below." } },
      ],
      markup: [{ id: "g", kind: T.grid, start: "card", end: "note", props: { cols: { compact: 2 } } }],
      actions: [
        { id: "ask", label: "Ask", kind: "open", to: "/ask", scope: { level: "block", target: "note" } },
        { id: "drop", label: "Drop", kind: "open", to: "/drop", scope: { level: "block", target: "card" } },
      ],
    }) as unknown as Page;

  it("draws a record whose label repeats the page title like any record", async () => {
    const { app } = await show(page());
    const head = app.querySelector('article.hy-block[data-hy-block="head"]')!;
    expect(text(head.querySelector(".hy-title"))).toBe("Item X");
    expect(text(head.querySelector(".hy-key"))).toBe("X-1");
  });

  it("draws grid markup with the lens's blocks and no extra row menu", async () => {
    const { app } = await show(page());
    const grid = app.querySelector('.hy-item ul.hy-placed.hc-grid[data-hy-markup="g"]')!;
    expect(grid).not.toBeNull();
    expect(grid.querySelectorAll(":scope > li.hy-cell")).toHaveLength(2);
    expect(grid.querySelector(".hy-row")).toBeNull();
    expect(grid.querySelectorAll("details.hy-menu")).toHaveLength(0);
  });

  it("gives an unlabelled block no title, so its open action stays a button", async () => {
    const { app } = await show(page());
    const note = app.querySelector('[data-hy-block="note"]')!;
    expect(note.querySelector(".hy-title")).toBeNull();
    expect(note.querySelector('[data-action="ask"]')).not.toBeNull();
  });
});
