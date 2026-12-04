import type { Action, Page, Performance } from "@sourcehaven/halyard";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { appKey, dispositionName, type AppServices, type OpenMode } from "../src/app";
import { anchorOf, shiftIso, viewDays } from "../src/calendar";
import { categories, niceMax, sankey } from "../src/chart";
import PageView from "../src/components/PageView.vue";
import { cleanLine, initials } from "../src/format";
import { parseMarkdown } from "../src/markdown";
import { fixturePage } from "./fixtures";

interface Opened {
  path: string;
  mode: OpenMode | undefined;
}

function services(over: Partial<AppServices> = {}, current = ""): { svc: AppServices; opened: Opened[] } {
  const opened: Opened[] = [];
  const svc: AppServices = {
    href: (p) => `#${p}`,
    open: (path, mode) => opened.push({ path, mode }),
    current: computed(() => current),
    files: null,
    fetchPage: null,
    dirty: ref(new Set<string>()),
    confirmExternal: () => false,
    asset: () => undefined,
    ...over,
  };
  return { svc, opened };
}

type Submitted = { action: Action; perf: Performance };

function render(page: Page, svc: AppServices, outcome: unknown = { outcome: "stored" }) {
  const submits: Submitted[] = [];
  const submit = vi.fn(async (action: Action, perf: Performance) => {
    submits.push({ action, perf });
    return outcome;
  });
  const w = mount(PageView, { props: { page, submit }, global: { provide: { [appKey as symbol]: svc } }, attachTo: document.body });
  return { w, submits };
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("menu@1", () => {
  it("draws entries as real links with badges and marks the longest matching prefix", () => {
    const { svc, opened } = services({}, "/s/eng/t/bug/TKT-1?x=1");
    const { w } = render(fixturePage("menu.json"), svc);
    const bugs = w.find('[data-hy-block="bugs"]');
    expect(bugs.attributes("href")).toBe("#/s/eng/t/bug?status=open");
    expect(bugs.attributes("aria-current")).toBe("page");
    expect(bugs.find(".hy-nav-badge").text()).toBe("5");
    expect(w.find('[data-hy-block="next"] .hy-nav-badge').exists()).toBe(false);
    expect(w.findAll('[aria-current="page"]')).toHaveLength(1);
    void bugs.trigger("click", { button: 0 });
    expect(opened).toEqual([{ path: "/s/eng/t/bug?status=open", mode: "drill" }]);
  });

  it("leaves a cmd-click to the browser", async () => {
    const { svc, opened } = services();
    const { w } = render(fixturePage("menu.json"), svc);
    await w.find('[data-hy-block="inbox"]').trigger("click", { button: 0, metaKey: true });
    expect(opened).toEqual([]);
  });

  it("switches space as a new stack bottom", async () => {
    const { svc, opened } = services();
    const { w } = render(fixturePage("menu.json"), svc);
    expect(w.find(".hy-switch-label").text()).toBe("Engineering");
    await w.find(".hy-switch-button").trigger("click");
    const opts = w.findAll(".hy-switch-list button");
    expect(opts.map((o) => o.text())).toEqual(["Engineering", "Support", "Personal"]);
    await opts[1]!.trigger("click");
    expect(opened).toEqual([{ path: "/s/support", mode: "reset" }]);
  });

  it("shows presence with agents marked", () => {
    const { svc } = services();
    const { w } = render(fixturePage("menu.json"), svc);
    const av = w.findAll(".hy-avatars .hy-avatar");
    expect(av.map((a) => a.text())).toEqual(["AV", "BK", "TB"]);
    expect(av[2]!.classes()).toContain("hy-avatar--agent");
    expect(av[1]!.attributes("title")).toBe("Bas Kok · macOS app");
  });
});

describe("calendar@1", () => {
  it("draws events on their days and claims the period controls", () => {
    const { svc } = services();
    const { w } = render(fixturePage("calendar.json"), svc);
    expect(w.attributes("data-lens")).toBe("calendar@1");
    expect(w.find(".hy-cal-title").text()).toContain("2026");
    const cell = w.find('[data-day="2026-12-10"]');
    expect(cell.text()).toContain("Release 4.2");
    expect(w.find('[data-day="2026-12-05"]').text()).toContain("Sprint 8");
    expect(w.find(".hy-page-header [data-action='period']").exists()).toBe(false);
    expect(w.find(".hy-page-header [data-action='prev']").exists()).toBe(false);
    expect(w.find(".hy-segmented").text()).toContain("Week");
  });

  it("opens Today and other views through the query form", async () => {
    const { svc, opened } = services();
    const { w } = render(fixturePage("calendar.json"), svc);
    const week = w.findAll(".hy-segmented button").find((b) => b.text() === "Week")!;
    await week.trigger("click");
    expect(opened[0]).toEqual({ path: "/s/eng/calendar?view=week&anchor=2026-12-01", mode: "replace" });
    const next = w.find('[aria-label="Next"]');
    await next.trigger("click");
    expect(opened[1]).toEqual({ path: "/s/eng/calendar?view=month&anchor=2027-01-01", mode: "drill" });
  });

  it("reschedules by dragging an event to another day", async () => {
    const { svc } = services();
    const { w, submits } = render(fixturePage("calendar.json"), svc);
    const ev = w.find('[data-day="2026-12-10"] [data-hy-block="REL-4"]');
    expect(ev.attributes("draggable")).toBe("true");
    await ev.trigger("dragstart", { dataTransfer: { setData() {}, effectAllowed: "" } });
    const target = w.find('[data-day="2026-12-12"]');
    await target.trigger("dragover");
    await target.trigger("drop");
    await flushPromises();
    expect(submits[0]!.action.id).toBe("reschedule");
    expect(submits[0]!.perf).toMatchObject({ subject: "REL-4", values: { start: "2026-12-12", end: "2026-12-12" } });
  });

  it("computes periods and shifts spans in their own form", () => {
    expect(viewDays("month", "2026-12-15")).toHaveLength(35);
    expect(viewDays("week", "2026-12-03")[0]).toBe("2026-11-30");
    expect(shiftIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftIso("2026-12-14T09:30:00+01:00", 1, 30 * 60_000)).toBe("2026-12-15T10:00:00+01:00");
    expect(anchorOf("/c?view=month&anchor=2027-01-01")).toBe("2027-01-01");
  });
});

describe("dashboard@1", () => {
  it("fills tiles row by row and spans widths", () => {
    const { svc } = services();
    const { w } = render(fixturePage("dashboard.json"), svc);
    const cells = w.findAll(".hy-tile-cell");
    // row/column/span of each tile: the 2-wide Status tile does not fit after three 1-wide tiles, so it starts row 2.
    expect(cells.map((c) => c.attributes("data-grid"))).toEqual(["1/1/1", "1/2/1", "1/3/1", "2/1/2", "2/3/1", "3/1/3"]);
    expect(w.find('[data-hy-block="m:cycle"] .hy-metric-value').text()).toBe("3.4");
    expect(w.find('[data-hy-block="m:cycle"] .hy-metric-unit').text()).toBe("days");
    expect(w.find('[data-hy-block="m:bugs"]').classes()).toContain("hy-tone--attention");
  });

  it("draws stacked, line and pie charts without computing across x", () => {
    const { svc } = services();
    const page = fixturePage("dashboard.json");
    const { w } = render(page, svc);
    expect(w.findAll('[data-hy-block="c:status"] rect.hy-chart-bar')).toHaveLength(6);
    expect(w.findAll('[data-hy-block="c:flow"] circle')).toHaveLength(4);
    expect(categories([{ label: "a", tone: "neutral", points: [{ x: "b", y: 1 }, { x: "a", y: 2 }] }])).toEqual(["b", "a"]);
    expect(niceMax(37)).toEqual({ max: 40, step: 10 });
  });
});

describe("thread@1", () => {
  it("draws messages in page order and sends the composer", async () => {
    const { svc } = services();
    const { w, submits } = render(fixturePage("thread.json"), svc);
    expect(w.findAll(".hy-message-author").map((a) => a.text())[0]).toBe("Ann de Vries");
    expect(w.find(".hy-page-header [data-action='comment']").exists()).toBe(false);
    await w.find(".hy-composer textarea").setValue("Looks good");
    await w.find(".hy-composer").trigger("submit");
    await flushPromises();
    expect(submits[0]!.action.id).toBe("comment");
    expect(submits[0]!.perf.values).toEqual({ text: "Looks good" });
    expect((w.find(".hy-composer textarea").element as HTMLTextAreaElement).value).toBe("");
  });
});

describe("tabs and downloads", () => {
  it("opens the open tab, keeps others hidden, and switches", async () => {
    const { svc } = services();
    const { w } = render(fixturePage("item-tabs.json"), svc);
    const panels = w.findAll(".hy-tab-panel");
    expect(panels).toHaveLength(4);
    expect((panels[0]!.element as HTMLElement).style.display).toBe("");
    expect((panels[2]!.element as HTMLElement).style.display).toBe("none");
    expect(w.findAll(".hy-tab").map((t) => t.text())).toEqual(["Depends on2", "Blocks0", "Comments2", "Attachments1"]);
    await w.find('[data-tab="tab:comments"]').trigger("click");
    expect((w.find('[data-hy-markup="tab:comments"].hy-tab-panel').element as HTMLElement).style.display).toBe("");
  });

  it("downloads with the user's credentials and never navigates", async () => {
    const download = vi.fn(async () => {});
    const { svc, opened } = services({ files: { upload: async () => "", download } });
    const { w } = render(fixturePage("item-tabs.json"), svc);
    await w.find('[data-link="dl:log"]').trigger("click");
    expect(download).toHaveBeenCalledWith("/s/eng/e/TKT-12/files/login.log", "login.log");
    expect(opened).toEqual([]);
  });

  it("drops a download with a bad path", () => {
    const { svc } = services();
    const page = fixturePage("item-tabs.json");
    page.links![0]!.props = { path: "//evil.test/x" };
    const { w } = render(page, svc);
    expect(w.find('[data-link="dl:log"]').exists()).toBe(false);
  });

  it("reads a file name from Content-Disposition safely", () => {
    expect(dispositionName('attachment; filename="a/b.txt"')).toBe("a_b.txt");
    expect(dispositionName("attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf")).toBe("résumé.pdf");
    expect(dispositionName("attachment; filename*=UTF-8''invoice%E2%80%AEfdp.exe")).toBe("invoice_fdp.exe");
    expect(dispositionName("attachment; filename*=UTF-8''a%C2%85b%01c")).toBe("a_b_c");
    expect(dispositionName(`attachment; filename="${"n".repeat(500)}"`)).toHaveLength(200);
  });
});

describe("diff, log, flow", () => {
  it("marks inserts and deletes without colour alone", () => {
    const { svc } = services();
    const { w } = render(fixturePage("history.json"), svc);
    expect(w.find("ins.hy-diff-ins").exists()).toBe(true);
    expect(w.find("del.hy-diff-del").exists()).toBe(true);
  });

  it("shows dropped lines, the running mark and strips control characters", () => {
    const { svc } = services();
    const { w } = render(fixturePage("outline-jobs.json"), svc);
    expect(w.find(".hy-log-dropped").text()).toMatch(/earlier lines not shown/);
    expect(w.find(".hy-log-running").exists()).toBe(true);
    expect(cleanLine("\u001b[31mred\u001b[0m\u0007 ok‮")).toBe("red ok");
  });

  it("lays out a sankey by longest path and drops cycles and bad edges", () => {
    const n = (id: string) => ({ id, label: id, tone: "neutral" as const, color: "gray" as const });
    const out = sankey([n("a"), n("b"), n("c")], [
      { from: "a", to: "b", value: 3 },
      { from: "b", to: "c", value: 2 },
      { from: "c", to: "a", value: 1 },
      { from: "a", to: "x", value: 1 },
      { from: "a", to: "c", value: 0 },
    ], 300, 100);
    expect(out.edges.map((e) => `${e.from}${e.to}`)).toEqual(["ab", "bc"]);
    expect(out.nodes.map((x) => x.col)).toEqual([0, 1, 2]);
  });

  it("makes initials", () => {
    expect(initials("Ann de Vries")).toBe("AV");
    expect(initials("")).toBe("?");
  });
});

describe("limits (vocabulary 13)", () => {
  it("draws the first 2000 hunks of a diff and says it is incomplete", () => {
    const page = fixturePage("item.json");
    page.blocks.push({ id: "d", type: "diff@1", label: "Change", props: { hunks: Array.from({ length: 2500 }, (_, i) => ({ op: "equal", text: `h${i} ` })) } });
    const { w } = render(page, services().svc);
    const d = w.find('[data-hy-block="d"]');
    expect(d.findAll(".hy-diff-body > span")).toHaveLength(2000);
    expect(d.find(".hy-diff-cut").exists()).toBe(true);
  });

  it("draws the first 1000 lines of a log", () => {
    const page = fixturePage("item.json");
    page.blocks.push({ id: "l", type: "log@1", label: "Build", props: { lines: Array.from({ length: 1500 }, (_, i) => `line ${i}`) } });
    const { w } = render(page, services().svc);
    const text = w.find('[data-hy-block="l"]').text();
    expect(text).toContain("line 999");
    expect(text).not.toContain("line 1000");
  });
});

describe("markdown rules", () => {
  it("navigates server paths, confirms external links and loads only server images", async () => {
    const confirmExternal = vi.fn(() => false);
    const { svc, opened } = services({ confirmExternal, asset: (p) => `/api${p}` });
    const page = fixturePage("item.json");
    page.blocks.push({ id: "md", type: "text@1", label: "Notes", props: { text: "x", markdown: "[a](/e/1) [b](https://x.test/y) ![p](/f/p.png) ![q](https://t.test/q.png) [c](rel/path)" } });
    page.markup = page.markup?.map((m) => (m.end === page.blocks[page.blocks.length - 2]!.id ? { ...m, end: "md" } : m));
    const { w } = render(page, svc);
    const links = w.findAll(".hy-md-link");
    const internal = links.find((l) => l.text() === "a")!;
    expect(internal.attributes("href")).toBe("#/e/1");
    await internal.trigger("click", { button: 0 });
    expect(opened).toEqual([{ path: "/e/1", mode: "drill" }]);
    const ext = links.find((l) => l.text() === "b")!;
    const win = vi.spyOn(window, "open").mockImplementation(() => null);
    await ext.trigger("click");
    expect(confirmExternal).toHaveBeenCalledWith("https://x.test/y");
    expect(win).not.toHaveBeenCalled();
    const imgs = w.findAll(".hy-markdown img");
    expect(imgs.map((i) => i.attributes("src"))).toEqual(["/api/f/p.png"]);
    expect(links.find((l) => l.text() === "q")?.attributes("data-href")).toBe("https://t.test/q.png");
    expect(w.text()).toContain("c");
    expect(links.some((l) => l.text() === "c")).toBe(false);
  });

  it("parses tables and strike-through", () => {
    expect(parseMarkdown("| a | b |\n|---|---|\n| 1 | 2 |")[0]).toMatchObject({ t: "table" });
    expect(parseMarkdown("~~x~~")[0]).toMatchObject({ t: "p", children: [{ t: "del" }] });
  });
});

describe("tabbed pages", () => {
  it("draws a tab bar and the lens over the open tab only; an empty tab asks the server to fill it", async () => {
    const { svc, opened } = services();
    const base = fixturePage("table.json");
    const page: Page = {
      ...base,
      markup: [
        { id: "tab:a", kind: "tab@1", label: "Open", start: "T-1", end: "T-3", props: { count: 3, open: true } },
        { id: "tab:b", kind: "tab@1", label: "Closed", at: "T-1" },
        ...(base.markup ?? []).map((m) => ({ ...m, parent: "tab:a" })),
      ],
      actions: [...(base.actions ?? []), { id: "fill", label: "Show", scope: { level: "markup", target: "tab:b" }, to: "/table?tab=b", intent: "replace" }],
    };
    const { w } = render(page, svc);
    expect(w.attributes("data-lens")).toBe("table@1");
    expect(w.findAll(".hy-tab").map((t) => t.text())).toEqual(["Closed", "Open3"]);
    expect(w.findAll("tr.hy-row")).toHaveLength(3);
    await w.find('[data-tab="tab:b"]').trigger("click");
    await flushPromises();
    expect(opened).toEqual([{ path: "/table?tab=b", mode: "replace" }]);
  });
});

describe("board layout and lanes", () => {
  it("wraps a wall, shows lane summaries and opens a collapsed lane on request", async () => {
    const { svc } = services();
    const page = fixturePage("board-wall.json");
    const { w } = render(page, svc);
    expect(w.find(".hy-board").classes()).toContain("hy-board--wall");
    const strip = w.find(".hy-lane--collapsed");
    expect(strip.exists()).toBe(true);
    const id = strip.attributes("data-hy-lane")!;
    expect(w.find(".hy-lane-summary").exists()).toBe(true);
    await strip.trigger("click");
    expect(w.find(`section[data-hy-lane="${id}"]`).exists()).toBe(true);
  });
});

describe("field colours", () => {
  it("draws coloured field values as SPA tags on cards, rows and the header", () => {
    const { svc } = services();
    const board = fixturePage("board.json");
    board.blocks[0]!.props = { ...(board.blocks[0]!.props as object), fieldColors: [{ field: "priority", color: "orange" }] };
    const { w } = render(board, svc);
    const tag = w.find('[data-hy-block="T-1"] [data-field="priority"] .hy-tag');
    expect(tag.classes()).toContain("hy-tag--amber");
    expect(tag.attributes("data-color")).toBe("orange");
    expect(w.find('[data-hy-block="T-2"] [data-field="priority"] .hy-tag').exists()).toBe(false);
    w.unmount();
    const table = fixturePage("table.json");
    table.blocks[0]!.props = { ...(table.blocks[0]!.props as object), fieldColors: [{ field: "status", color: "indigo" }] };
    const t = render(table, svc).w;
    expect(t.find('[data-hy-block="T-1"] [data-field="status"] .hy-tag').classes()).toContain("hy-tag--blue");
  });
});

describe("flow node and closed tab rules", () => {
  it("selects the block with a flow node's id", async () => {
    const { svc } = services();
    const page = fixturePage("outline-jobs.json");
    const flow = page.blocks.find((b) => b.type === "flow@1")!;
    const nodeId = (flow.props as { nodes: { id: string }[] }).nodes[0]!.id;
    page.blocks.push({ id: nodeId, type: "entry@1", label: "Node block" });
    const { w } = render(page, svc);
    await w.find(`[data-node="${nodeId}"]`).trigger("click");
    expect((w.vm as unknown as { ctx: { selected: { value: string } } }).ctx.selected.value).toBe(nodeId);
  });

  it("runs a closed tab's navigation action when chosen, even when it has content", async () => {
    const { svc, opened } = services();
    const { w } = render(fixturePage("item-tabs.json"), svc);
    await w.find('[data-tab="tab:comments"]').trigger("click");
    expect(opened).toEqual([{ path: "/s/eng/e/TKT-12/comments", mode: "drill" }]);
    await w.find('[data-tab="tab:deps"]').trigger("click");
    expect(opened).toHaveLength(1);
  });
});

describe("same-origin links", () => {
  it("keeps server paths on this origin and drops fragments", async () => {
    const { sameOriginPath, externalTarget } = await import("../src/app");
    const o = "https://app.example";
    expect(sameOriginPath("/kanban/x?a=1#frag", o)).toBe("/kanban/x?a=1");
    for (const bad of ["//evil.example", "/\\evil.example", "/%5Cevil", "/%5cevil", "/\t/evil", "relative", "/\n/evil"]) expect(sameOriginPath(bad, o), bad).toBeNull();
    expect(externalTarget("/docs", o)).toBe("same");
    expect(externalTarget("//evil.example/x", o)).toBeNull();
    expect(externalTarget(`${o}/docs`, o)).toBe("same");
    expect(externalTarget("https://other.example/", o)).toBe("new");
    expect(externalTarget("javascript:alert(1)", o)).toBeNull();
    expect(externalTarget("mailto:a@b.example", o)).toBeNull();
  });
});

describe("vocabulary 15", () => {
  it("groups actions that share props.menu into one menu button at the first one's place", async () => {
    const { svc } = services();
    const page = fixturePage("table.json");
    page.actions = [
      ...(page.actions ?? []),
      { id: "a1", label: "Ticket", scope: { level: "page" }, to: "/new/ticket", props: { menu: "Create" } },
      { id: "plain", label: "Export", scope: { level: "page" }, to: "/export" },
      { id: "a2", label: "Bug", scope: { level: "page" }, to: "/new/bug", props: { menu: "Create" } },
    ];
    const { w } = render(page, svc);
    const bar = w.find(".hy-page-actions");
    expect(bar.findAll(":scope > *").map((e) => e.attributes("data-menu") ?? e.attributes("data-action"))).toEqual(["Create", "plain"]);
    await bar.find("[data-menu='Create'] button").trigger("click");
    expect(bar.findAll("[data-menu='Create'] [data-action]").map((e) => e.attributes("data-action"))).toEqual(["a1", "a2"]);
  });

  it("draws external entries as browser links and indents by level", () => {
    const { svc } = services();
    const page = fixturePage("menu.json");
    const items = page.blocks.filter((b) => b.type === "menuitem@1");
    items[0]!.props = { ...(items[0]!.props as object), href: "https://docs.other.example/x", level: 0 };
    items[1]!.props = { ...(items[1]!.props as object), href: "/help?x=1#top", level: 2 };
    items[2]!.props = { ...(items[2]!.props as object), href: "javascript:alert(1)", level: 9 };
    const { w } = render(page, svc);
    const a0 = w.find(`[data-hy-block="${items[0]!.id}"]`);
    expect(a0.attributes("href")).toBe("https://docs.other.example/x");
    expect(a0.attributes("target")).toBe("_blank");
    expect(a0.attributes("rel")).toContain("noopener");
    const a1 = w.find(`[data-hy-block="${items[1]!.id}"]`);
    expect(a1.attributes("href")).toBe("/help?x=1");
    expect(a1.attributes("target")).toBeUndefined();
    expect(a1.attributes("data-level")).toBe("2");
    const a2 = w.find(`[data-hy-block="${items[2]!.id}"]`);
    expect(a2.attributes("href")).not.toContain("javascript");
    expect(a2.attributes("data-level")).toBe("3");
  });

  it("draws header and footer Markdown around a table, board, timeline or calendar", () => {
    const { svc } = services();
    const page = fixturePage("table.json");
    page.props = { ...(page.props ?? {}), header: "Sorted by **priority**.", footer: "[More](/table?all=1)" };
    const { w } = render(page, svc);
    expect(w.find(".hy-view-text--header strong").text()).toBe("priority");
    expect(w.find(".hy-view-text--footer a").attributes("href")).toBe("#/table?all=1");
    const item = fixturePage("item.json");
    item.props = { header: "x" };
    expect(render(item, svc).w.find(".hy-view-text").exists()).toBe(false);
  });

  it("paints a bar with its palette colour", () => {
    const { svc } = services();
    const page = fixturePage("timeline.json");
    const bar = page.blocks.find((b) => b.type === "bar@1")!;
    bar.props = { ...(bar.props as object), color: "violet" };
    const { w } = render(page, svc);
    expect(w.find(`.hy-tl-bar[data-hy-bar="${bar.id}"], [data-hy-bar="${bar.id}"]`).classes()).toContain("hy-color--purple");
  });
});

describe("click-to-edit fields", () => {
  it("makes a one-input field action the value itself", async () => {
    const { svc } = services();
    const { w } = render(fixturePage("table.json"), svc);
    const cell = w.find('[data-hy-block="T-1"] [data-field="priority"]');
    const edit = cell.find("button.hy-field-edit");
    expect(edit.attributes("data-action")).toBe("priority");
    expect(edit.text()).toBe("high");
    expect(cell.find(".hy-actions").exists()).toBe(false);
    await edit.trigger("click");
    expect(w.find(".hy-dialog select").exists()).toBe(true);
  });
});

describe("calendar event cards", () => {
  it("shows coloured fields as tags and other fields as lines", () => {
    const { svc } = services();
    const page = fixturePage("calendar.json");
    const b = page.blocks.find((x) => x.id === "REL-4")!;
    b.props = { ...(b.props as object), fields: [{ field: "kind", label: "Kind", value: "Chore" }, { field: "feature", label: "Feature", value: "REST API" }], fieldColors: [{ field: "kind", color: "yellow" }] };
    const { w } = render(page, svc);
    const ev = w.find('[data-day="2026-12-10"] [data-hy-block="REL-4"]');
    expect(ev.find(".hy-tag--yellow").text()).toBe("Chore");
    expect(ev.find(".hy-cal-event-field").text()).toBe("Feature: REST API");
  });
});

describe("dashboard cards like the SPA", () => {
  it("draws a one-series bar chart as a bar list, rows as a table, the open action as an arrow, and no repeated label", async () => {
    const { svc, opened } = services();
    const page = fixturePage("dashboard.json");
    const c = page.blocks.find((b) => b.id === "c:status")!;
    c.label = "Status";
    c.props = { ...(c.props as object), kind: "bar", series: [{ label: "Tickets", tone: "neutral", points: [{ x: "Ready", y: 4 }, { x: "Done", y: 8 }] }] };
    const { w } = render(page, svc);
    const rows = w.findAll('[data-hy-block="c:status"] .hy-bar-row');
    expect(rows.map((r) => r.text())).toEqual(["Ready4", "Done8"]);
    expect((rows[0]!.find(".hy-bar-fill").element as HTMLElement).style.width).toBe("50%");
    expect(w.find('[data-hy-block="c:status"] .hy-chart-label').exists()).toBe(false);
    expect(w.findAll('[data-hy-markup="t:overdue"] .hy-tile-table tbody tr')).toHaveLength(2);
    const arrow = w.find('[data-hy-markup="t:bugs"] .hy-tile-open');
    expect(arrow.exists()).toBe(true);
    expect(w.find('[data-hy-markup="t:bugs"] .hy-tile-head .hy-actions').exists()).toBe(false);
    await arrow.trigger("click", { button: 0 });
    expect(opened).toHaveLength(1);
  });
});

describe("dashboard header text", () => {
  it("draws the dashboard header under the page title", () => {
    const { svc } = services();
    const page = fixturePage("dashboard.json");
    page.props = { ...(page.props ?? {}), header: "Overview of **everything**." };
    const { w } = render(page, svc);
    expect(w.find(".hy-page-header .hy-view-text--header strong").text()).toBe("everything");
  });
});
