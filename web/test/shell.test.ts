import type { Action, Frame, Outcome, Page, Performance, Shell, Submit } from "@sourcehaven/halyard";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { appKey, type AppServices, type OpenMode } from "../src/app";
import HalyardApp from "../src/components/HalyardApp.vue";
import PageView from "../src/components/PageView.vue";
import type { AppClient } from "../src/context";
import { fixturePage } from "./fixtures";

function services(over: Partial<AppServices> = {}): { svc: AppServices; opened: { path: string; mode?: OpenMode }[] } {
  const opened: { path: string; mode?: OpenMode }[] = [];
  return {
    opened,
    svc: {
      href: (p) => `#${p}`,
      open: (path, mode) => opened.push({ path, mode }),
      current: computed(() => ""),
      files: null,
      fetchPage: null,
      dirty: ref(new Set<string>()),
      confirmExternal: () => false,
      asset: () => undefined,
      ...over,
    },
  };
}

function view(page: Page, svc: AppServices, submit?: (a: Action, p: Performance) => Promise<unknown>) {
  const submits: { action: Action; perf: Performance }[] = [];
  const fn = submit ?? (async (action: Action, perf: Performance) => (submits.push({ action, perf }), { outcome: "stored" }));
  const w = mount(PageView, { props: { page, submit: fn }, global: { provide: { [appKey as symbol]: svc } }, attachTo: document.body });
  return { w, submits };
}

let wrapper: VueWrapper | null = null;
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const queryPage = (): Page => {
  const p = fixturePage("table.json");
  p.actions = [
    ...(p.actions ?? []),
    {
      id: "filter",
      label: "Filter",
      scope: { level: "page" },
      to: "/table",
      form: [
        { name: "q", label: "Search", type: "text", value: "" },
        { name: "status", label: "Status", type: "choice", value: "", choices: [{ value: "ready", label: "Ready" }] },
      ],
    },
  ];
  return p;
};

describe("filter bar", () => {
  it("draws query forms under the header and applies a choice at once, in place", async () => {
    const { svc, opened } = services();
    const { w } = view(queryPage(), svc);
    expect(w.find(".hy-page-header .hy-filter-bar [data-action='filter']").exists()).toBe(true);
    expect(w.find(".hy-page-actions [data-action='filter']").exists()).toBe(false);
    await w.find(".hy-filter-bar select").setValue("ready");
    expect(opened).toEqual([{ path: "/table?status=ready", mode: "replace" }]);
  });

  it("applies text after a pause", async () => {
    vi.useFakeTimers();
    const { svc, opened } = services();
    const { w } = view(queryPage(), svc);
    await w.find(".hy-search-box input").setValue("lo gin");
    expect(opened).toEqual([]);
    vi.advanceTimersByTime(400);
    expect(opened).toEqual([{ path: "/table?q=lo%20gin", mode: "replace" }]);
  });
});

const formPage = (inputs: object[]): Page => {
  const p = fixturePage("table.json");
  p.actions = [...(p.actions ?? []), { id: "make", label: "Create", weight: "main", scope: { level: "page" }, submit: true, form: inputs } as Action];
  return p;
};

describe("forms", () => {
  it("picks a relation from the source page fetched with q", async () => {
    vi.useFakeTimers();
    const fetchPage = vi.fn(async (path: string): Promise<Page> => ({
      halyard: "2.1", path, title: "", position: "p", blocks: [{ id: "TKT-9", type: "entry@1", label: "Session refresh" }],
    }));
    const { svc } = services({ fetchPage });
    const { w, submits } = view(formPage([{ name: "dep", label: "Depends on", type: "relation", source: "/pick?type=ticket", required: true }]), svc);
    await w.find("[data-action='make']").trigger("click");
    const input = w.find(".hy-relation input");
    await input.setValue("sess");
    vi.advanceTimersByTime(250);
    await flushPromises();
    expect(fetchPage).toHaveBeenCalledWith("/pick?type=ticket&q=sess", expect.anything());
    await w.find(".hy-relation-list li").trigger("mousedown");
    vi.useRealTimers();
    await w.find(".hy-dialog").trigger("submit");
    await flushPromises();
    expect(submits[0]!.perf.values).toEqual({ dep: "TKT-9" });
  });

  it("uploads a file and sends its id; the form waits for the upload", async () => {
    let done!: (id: string) => void;
    const upload = vi.fn(() => new Promise<string>((r) => (done = r)));
    const { svc } = services({ files: { upload, download: async () => {} } });
    const { w, submits } = view(formPage([{ name: "file", label: "File", type: "file", required: true }]), svc);
    await w.find("[data-action='make']").trigger("click");
    const input = w.find(".hy-file-input input").element as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [new File(["x"], "a.txt")] });
    await w.find(".hy-file-input input").trigger("change");
    expect(upload).toHaveBeenCalled();
    expect(w.find(".hy-dialog button[type=submit]").attributes("disabled")).toBeDefined();
    done("up-1");
    await flushPromises();
    await w.find(".hy-dialog").trigger("submit");
    await flushPromises();
    expect(submits[0]!.perf.values).toEqual({ file: "up-1" });
  });

  it("offers a Markdown editor with a preview", async () => {
    const { svc } = services();
    const { w } = view(formPage([{ name: "body", label: "Body", type: "longtext", format: "markdown" }]), svc);
    await w.find("[data-action='make']").trigger("click");
    await w.find(".hy-md-source").setValue("**bold**");
    await w.findAll(".hy-md-tabs button")[1]!.trigger("click");
    expect(w.find(".hy-md-preview strong").text()).toBe("bold");
  });

  it("keeps the label until a save takes half a second, then says Saving…, and closes on stored", async () => {
    vi.useFakeTimers();
    let finish!: (o: unknown) => void;
    const { svc } = services();
    const { w } = view(formPage([{ name: "t", label: "T", type: "text" }, { name: "n", label: "N", type: "number" }]), svc, () => new Promise((r) => (finish = r)));
    await w.find("[data-action='make']").trigger("click");
    await w.find(".hy-dialog").trigger("submit");
    const btn = () => w.find(".hy-dialog button[type=submit]");
    vi.advanceTimersByTime(300);
    await flushPromises();
    expect(btn().find(".hy-act-label--hidden").text()).toBe("Saving…");
    vi.advanceTimersByTime(300);
    await flushPromises();
    expect(btn().find(".hy-act-label--hidden").text()).toBe("Create");
    finish({ outcome: "stored" });
    await flushPromises();
    expect(w.find(".hy-dialog").exists()).toBe(false);
  });

  it("registers a form with unsaved edits and asks before discarding it", async () => {
    const { svc } = services();
    const { w } = view(formPage([{ name: "t", label: "T", type: "text" }, { name: "n", label: "N", type: "number" }]), svc);
    await w.find("[data-action='make']").trigger("click");
    await w.find(".hy-dialog input").setValue("x");
    expect(svc.dirty.value.size).toBe(1);
    window.confirm = vi.fn(() => false);
    await w.find(".hy-dialog .hy-dialog-buttons button").trigger("click");
    expect(window.confirm).toHaveBeenCalled();
    expect(w.find(".hy-dialog").exists()).toBe(true);
  });
});

describe("bulk selection and manual order", () => {
  it("offers checkboxes when bulk actions exist and submits subjects", async () => {
    const p = fixturePage("table.json");
    p.classes = { r: { edit: ["priority"], actions: ["close"] } };
    p.blocks[2]!.class = "r";
    p.actions = [...(p.actions ?? []), { id: "close", label: "Close", scope: { level: "block" }, submit: true, many: true } as Action];
    const { svc } = services();
    const { w, submits } = view(p, svc);
    const boxes = w.findAll("td.hy-col-check input");
    expect(boxes).toHaveLength(3);
    await boxes[0]!.setValue(true);
    await boxes[2]!.setValue(true);
    expect(w.find(".hy-bulk-count").text()).toBe("2 selected");
    await w.find(".hy-bulk-bar [data-action='close']").trigger("click");
    await flushPromises();
    expect(submits[0]!.perf).toEqual({ subjects: ["T-1", "T-3"] });
  });

  it("sends before when a card is dropped onto a place in a lane", async () => {
    const p = fixturePage("board.json");
    const move = p.actions!.find((a) => a.id === "move")!;
    move.form = [{ name: "before", label: "Before", type: "text" }];
    p.classes!["closed"] = { drop: ["lane:ready", "lane:done"] };
    const { svc } = services();
    const { w, submits } = view(p, svc);
    const t3 = w.find('[data-hy-block="T-3"]').element.closest(".hy-card-slot")!;
    t3.dispatchEvent(new Event("dragstart"));
    await flushPromises();
    const ready = w.find('[data-hy-lane="lane:ready"]');
    const slots = ready.findAll(".hy-card-slot");
    slots[1]!.element.getBoundingClientRect = () => ({ top: 0, height: 100, bottom: 100, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON() {} });
    await slots[1]!.trigger("dragover", { clientY: 10 });
    await ready.trigger("drop");
    await flushPromises();
    expect(submits[0]!.perf).toEqual({ subject: "T-3", target: "lane:ready", values: { before: "T-2" } });
  });
});

/* The app shell. */

const side = (): Page => fixturePage("menu.json");

class Client implements AppClient {
  pages = new Map<string, Page>();
  fetched: string[] = [];
  streams: string[] = [];
  aborted = 0;
  submits: Submit[] = [];
  delay = 0;
  async shell(): Promise<Shell> {
    return { halyard: "2.1", title: "T", home: "/s/eng/dashboard", nav: [] };
  }
  async page(path: string): Promise<Page> {
    this.fetched.push(path);
    if (this.delay) await new Promise((r) => setTimeout(r, this.delay));
    const p = this.pages.get(path);
    if (!p) throw new Error(`no ${path}`);
    return structuredClone(p);
  }
  async submit(s: Submit): Promise<Outcome> {
    this.submits.push(s);
    return { outcome: "stored" };
  }
  frames = new Map<string, (f: Frame) => void | Promise<void>>();
  stream(path: string, _pos: string, f: (f: Frame) => void | Promise<void>, signal?: AbortSignal, onOpen?: () => void): Promise<void> {
    this.streams.push(path);
    this.frames.set(path, f);
    onOpen?.();
    return new Promise((r) => signal?.addEventListener("abort", () => (this.aborted++, r()), { once: true }));
  }
}

function app(): Client {
  const c = new Client();
  const dash = { ...fixturePage("dashboard.json"), side: "/s/eng/_side" } as Page;
  const cal = { ...fixturePage("calendar.json"), side: "/s/eng/_side" } as Page;
  c.pages.set("/s/eng/dashboard", dash);
  c.pages.set("/s/eng/calendar", cal);
  c.pages.set("/s/eng/_side", side());
  return c;
}

async function mountApp(c: Client): Promise<VueWrapper> {
  const w = mount(HalyardApp, { props: { client: c, routing: "none", retryMs: 0 }, attachTo: document.body });
  wrapper = w;
  await flushPromises();
  await flushPromises();
  return w;
}

describe("HalyardApp shell", () => {
  it("shows the page's side page in the sidebar, live, and marks the current entry", async () => {
    const c = app();
    const w = await mountApp(c);
    expect(w.find(".hy-sidebar .hy-menu-lens").exists()).toBe(true);
    expect(w.find('.hy-sidebar [data-hy-block="dashboard"]').attributes("aria-current")).toBe("page");
    expect(w.find(".hy-main .hy-page-title").text()).toBe("Dashboard");
    expect(c.streams.sort()).toEqual(["/s/eng/_side", "/s/eng/dashboard"]);
  });

  it("resets the stack from a side link and keeps the side page while its path stays", async () => {
    const c = app();
    const w = await mountApp(c);
    await w.find('.hy-sidebar [data-hy-block="calendar"]').trigger("click", { button: 0 });
    await flushPromises();
    expect(c.fetched.filter((p) => p === "/s/eng/calendar")).toHaveLength(1);
    expect(c.fetched.filter((p) => p === "/s/eng/_side")).toHaveLength(1);
    expect((w.vm as unknown as { stack: { path: string }[] }).stack).toEqual([{ path: "/s/eng/calendar" }]);
    expect(w.find('.hy-sidebar [data-hy-block="calendar"]').attributes("aria-current")).toBe("page");
  });

  it("asks before a side link discards a form with unsaved edits", async () => {
    const c = app();
    const w = await mountApp(c);
    window.confirm = vi.fn(() => false);
    // A form with unsaved edits, as FormDialog registers it.
    (w.vm as unknown as { dirty: Set<string> }).dirty = new Set(["form"]);
    await w.find('.hy-sidebar [data-hy-block="calendar"]').trigger("click", { button: 0 });
    expect(window.confirm).toHaveBeenCalled();
    expect(c.fetched).not.toContain("/s/eng/calendar");
  });

  it("closes both streams while the tab is hidden and fetches both pages again when shown", async () => {
    const c = app();
    await mountApp(c);
    const vis = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await flushPromises();
    expect(c.aborted).toBe(2);
    vis.mockReturnValue("visible");
    const before = c.fetched.length;
    document.dispatchEvent(new Event("visibilitychange"));
    await flushPromises();
    await flushPromises();
    expect(c.fetched.slice(before).sort()).toEqual(["/s/eng/_side", "/s/eng/dashboard"]);
    expect(c.streams).toHaveLength(4);
    vis.mockRestore();
  });

  it("shows the progress bar only after a quarter second", async () => {
    vi.useFakeTimers();
    const c = app();
    c.delay = 1000;
    const w = mount(HalyardApp, { props: { client: c, routing: "none" }, attachTo: document.body });
    wrapper = w;
    await vi.advanceTimersByTimeAsync(200);
    expect(w.find(".hy-progress").exists()).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(w.find(".hy-progress").exists()).toBe(true);
  });

  it("opens the command palette with cmd-K over the side entries", async () => {
    const c = app();
    const w = await mountApp(c);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
    await flushPromises();
    const labels = w.findAll(".hy-palette-label").map((l) => l.text());
    expect(labels).toContain("Calendar");
    expect(labels).toContain("Search");
    await w.find(".hy-palette-input input").setValue("calen");
    await w.find(".hy-palette").trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(c.fetched).toContain("/s/eng/calendar");
  });

  it("binds side page keys globally and lists them under ?", async () => {
    const c = app();
    c.pages.set("/s/eng/search", { halyard: "2.1", path: "/s/eng/search", title: "Search", position: "p", blocks: [], side: "/s/eng/_side" } as Page);
    const w = await mountApp(c);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true }));
    await flushPromises();
    expect(w.find(".hy-shortcuts").text()).toContain("Search");
    await w.find(".hy-shortcuts").trigger("keydown", { key: "Escape" });
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    await flushPromises();
    expect(c.fetched).toContain("/s/eng/search");
  });

  it("sends no stack from the side page and follows its outcome as a reset", async () => {
    const c = app();
    c.submit = async (s) => (c.submits.push(s), { outcome: "stored", to: "/s/eng/calendar" });
    const w = await mountApp(c);
    await w.find(".hy-sidebar .hy-menu-actions button").trigger("click");
    await w.find('.hy-sidebar [data-action="new"]').trigger("click");
    await w.find(".hy-dialog input[name=title]").setValue("X");
    await w.find(".hy-dialog").trigger("submit");
    await flushPromises();
    await flushPromises();
    expect(c.submits[0]!.stack).toBeUndefined();
    expect((w.vm as unknown as { stack: { path: string }[] }).stack).toEqual([{ path: "/s/eng/calendar" }]);
  });

  it("applies an edit frame without losing an open form, its text or focus", async () => {
    const c = app();
    const dash = c.pages.get("/s/eng/dashboard")!;
    dash.actions = [...(dash.actions ?? []), { id: "note", label: "Note", scope: { level: "page" }, submit: true, form: [{ name: "t", label: "T", type: "text" }] }];
    const w = await mountApp(c);
    await w.find('.hy-main [data-action="note"]').trigger("click");
    const input = w.find(".hy-dialog input");
    await input.setValue("half typed");
    expect(input.exists()).toBe(true);
    (input.element as HTMLElement).focus();
    const page = c.pages.get("/s/eng/dashboard")!;
    const m = page.blocks.find((b) => b.id === "m:wip")!;
    await c.frames.get("/s/eng/dashboard")!({ position: "p45", base: page.position, patch: { blocks: [{ ...m, props: { value: "13" } }] } });
    await flushPromises();
    expect(w.find('.hy-main [data-hy-block="m:wip"] .hy-metric-value').text()).toBe("13");
    expect(w.find(".hy-dialog").exists()).toBe(true);
    expect(document.activeElement).toBe(input.element);
    expect((input.element as HTMLInputElement).value).toBe("half typed");
  });
});

describe("form pages", () => {
  it("draws the main form of a form page in the page and keeps it open on refusal", async () => {
    const page: Page = {
      halyard: "2.1", path: "/form/t", title: "New Ticket", position: "p",
      blocks: [{ id: "form", type: "entry@1", label: "New Ticket", props: { fields: [], text: "" } }],
      actions: [
        { id: "save", label: "Create", weight: "main", scope: { level: "page" }, submit: true, form: [{ name: "title", label: "Title", type: "text", required: true }] },
        { id: "cancel", label: "Cancel", weight: "decline", scope: { level: "page" }, to: "/list" },
      ],
    } as Page;
    const { svc, opened } = services();
    const { w } = view(page, svc, async () => ({ outcome: "refused", refused: [{ code: "invalid", path: "/values/title", detail: "Too short." }] }));
    expect(w.find(".hy-dialog--inline").exists()).toBe(true);
    expect(w.find(".hy-page-actions [data-action='save']").exists()).toBe(false);
    await w.find(".hy-dialog--inline input").setValue("x");
    await w.find(".hy-dialog--inline").trigger("submit");
    await flushPromises();
    expect(w.find(".hy-dialog--inline .hy-field-problem").text()).toBe("Too short.");
    await w.findAll(".hy-dialog--inline .hy-dialog-buttons button").find((b) => b.text() === "Cancel")!.trigger("click");
    expect(opened).toEqual([{ path: "/list", mode: "drill" }]);
  });
});

describe("URL path routing", () => {
  it("opens the URL path, pushes real paths and follows the back button", async () => {
    const c = app();
    history.replaceState(null, "", "/s/eng/calendar");
    const w = mount(HalyardApp, { props: { client: c, retryMs: 0 }, attachTo: document.body });
    wrapper = w;
    await flushPromises();
    await flushPromises();
    expect(c.fetched).toContain("/s/eng/calendar");
    const dash = w.find('.hy-sidebar [data-hy-block="dashboard"]');
    expect(dash.attributes("href")).toBe("/s/eng/dashboard");
    await dash.trigger("click", { button: 0 });
    await flushPromises();
    expect(location.pathname).toBe("/s/eng/dashboard");
    history.replaceState(null, "", "/s/eng/calendar");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await flushPromises();
    expect((w.vm as unknown as { stack: { path: string }[] }).stack.at(-1)).toEqual({ path: "/s/eng/calendar" });
    history.replaceState(null, "", "/");
  });
});

describe("sidebar stability", () => {
  it("keeps the side page while the next page loads and never shows the flat nav meanwhile", async () => {
    const c = app();
    const w = await mountApp(c);
    const slow = c.page.bind(c);
    c.page = (path: string) => (path === "/s/eng/calendar" ? new Promise<Page>(() => {}) : slow(path));
    await w.find('.hy-sidebar [data-hy-block="calendar"]').trigger("click", { button: 0 });
    await flushPromises();
    expect(w.find(".hy-sidebar .hy-menu-lens").exists()).toBe(true);
    expect(w.find(".hy-shell-nav").exists()).toBe(false);
  });

  it("pins an unlabelled last side section at the bottom", async () => {
    const c = app();
    const s = c.pages.get("/s/eng/_side")!;
    const last = s.markup![s.markup!.length - 1]!;
    delete (last as { label?: string }).label;
    const w = await mountApp(c);
    expect(w.find(`.hy-sidebar-foot .hy-menu-footer[data-hy-markup="${last.id}"]`).exists()).toBe(true);
    expect(w.find(".hy-sidebar-scroll .hy-menu-footer").exists()).toBe(false);
  });
});

describe("list tables like the SPA", () => {
  it("sorts by column headers through the sort input and hides it from the filters", async () => {
    const p = fixturePage("table.json");
    p.actions = [
      ...(p.actions ?? []),
      {
        id: "filter", label: "Filter", key: "f", scope: { level: "page" }, to: "/table",
        form: [
          { name: "q", label: "Search", type: "text", value: "" },
          { name: "status", label: "Status", type: "choice", value: "", choices: [{ value: "ready", label: "Ready" }] },
          { name: "sort", label: "Sort", type: "choice", value: "-priority", choices: [{ value: "", label: "Default" }, { value: "priority", label: "p" }, { value: "-priority", label: "-p" }] },
        ],
      },
    ];
    const { svc, opened } = services();
    const { w } = view(p, svc);
    const head = w.find('thead th[aria-sort="descending"]');
    expect(head.text()).toContain("Priority");
    expect(w.find(".hy-filter-popover").exists()).toBe(true);
    expect(w.findAll(".hy-filter-bar select").some((s) => s.attributes("name") === "sort")).toBe(false);
    await head.find("button.hy-sort").trigger("click");
    expect(opened).toEqual([{ path: "/table", mode: "replace" }]);
    const status = w.findAll('thead button.hy-sort');
    expect(status).toHaveLength(1);
  });

  it("draws a one-text-input submit as the + Add row", async () => {
    const p = fixturePage("table.json");
    p.actions = [...(p.actions ?? []), { id: "add", label: "Add", scope: { level: "page" }, submit: true, form: [{ name: "title", label: "Title", type: "text", required: true }] } as Action];
    const { svc } = services();
    const { w, submits } = view(p, svc);
    expect(w.find(".hy-page-actions [data-action='add']").exists()).toBe(false);
    await w.find(".hy-quick-add-button").trigger("click");
    await w.find(".hy-quick-add input").setValue("New row");
    await w.find(".hy-quick-add form").trigger("submit");
    await flushPromises();
    expect(submits[0]!.perf.values).toEqual({ title: "New row" });
    expect((w.find(".hy-quick-add input").element as HTMLInputElement).value).toBe("");
  });
});

describe("settings sections", () => {
  it("draws a part action that starts with a choice as a select that opens the rest of the form", async () => {
    const p = fixturePage("item.json");
    const part = p.markup!.find((m) => m.kind === "part@1")!;
    p.actions = [...(p.actions ?? []), {
      id: "set:prop", label: "Add property default", scope: { level: "markup", target: part.id }, submit: true,
      form: [{ name: "property", label: "Property", type: "choice", choices: [{ value: "priority", label: "priority" }] }, { name: "value", label: "Value", type: "text" }],
    } as Action];
    const { svc } = services();
    const { w } = view(p, svc);
    const sel = w.find(`[data-hy-markup="${part.id}"] .hy-choice-start select`);
    expect(sel.find("option").text()).toBe("Add property default…");
    await sel.setValue("priority");
    expect((w.find('.hy-dialog [data-input="property"] select').element as HTMLSelectElement).value).toBe("priority");
  });
});
