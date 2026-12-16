import type { Page } from "@sourcehaven/halyard";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { afterEach, describe, expect, it } from "vitest";
import { registerCalendar } from "../src/calendar-view";
import { registerDashboard } from "../src/dashboard";
import { registerBoard } from "../src/board";
import { registerItem } from "../src/item";
import { registerTable } from "../src/table";
import { registerTabs } from "../src/tabs-view";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const show = (page: Page, server = new FakeServer()) =>
  mount(page, server, {
    setup: (app) => {
      registerBoard(app.renderers);
      registerCalendar(app.renderers);
      registerDashboard(app.renderers);
      registerTable(app.renderers);
      registerItem(app.renderers);
      registerTabs(app.renderers);
    },
  });
const text = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const panel = (app: HalyardAppElement, id: string): HTMLElement => app.querySelector<HTMLElement>(`.hy-tab-panel[data-hy-markup="${id}"]`)!;
const tab = (app: HalyardAppElement, id: string): HTMLElement => app.querySelector<HTMLElement>(`[data-tab="${id}"]`)!;

/** The table fixture with its groups in an open tab and an empty closed tab with a fill action. */
function tabbedTable(): Page {
  const base = fixturePage("table.json");
  return {
    ...base,
    markup: [
      { id: "tab:a", kind: "halyard-components.tab@1", label: "Open", start: "T-1", end: "T-3", props: { count: 3, open: true } },
      { id: "tab:b", kind: "halyard-components.tab@1", label: "Closed", at: "T-1" },
      ...(base.markup ?? []).map((m) => ({ ...m, parent: "tab:a" })),
    ],
    actions: [...(base.actions ?? []), { id: "fill", kind: "open", label: "Show", scope: { level: "markup", target: "tab:b" }, to: "/table?tab=b", intent: "replace" }],
  };
}

describe("tabs in an item", () => {
  it("opens the open tab, keeps others hidden, and switches", async () => {
    const { app } = await show(fixturePage("item-tabs.json"));
    expect(app.querySelectorAll(".hy-tab-panel")).toHaveLength(4);
    expect(panel(app, "tab:deps").style.display).toBe("");
    expect(panel(app, "tab:comments").style.display).toBe("none");
    expect([...app.querySelectorAll(".hy-tab")].map(text)).toEqual(["Depends on2", "Blocks0", "Comments2", "Attachments1"]);
    expect(tab(app, "tab:deps").getAttribute("aria-selected")).toBe("true");
    // Closed panels keep their content.
    expect(panel(app, "tab:files").querySelector('[data-hy-block="f:log"]')).not.toBeNull();
    expect(panel(app, "tab:deps").querySelector('[data-action="adddep"]')).not.toBeNull();
    // Attachments has no navigation action, so choosing it stays on the page.
    tab(app, "tab:files").click();
    await settle(app);
    expect(panel(app, "tab:files").style.display).toBe("");
    expect(panel(app, "tab:deps").style.display).toBe("none");
    expect(tab(app, "tab:files").classList).toContain("hy-tab--open");
  });

  it("runs a closed tab's navigation action when chosen, even when it has content, and not for the open tab", async () => {
    const server = new FakeServer();
    const { app } = await show(fixturePage("item-tabs.json"), server);
    const before = server.fetched.length;
    tab(app, "tab:deps").click();
    await settle(app);
    expect(server.fetched).toHaveLength(before);
    tab(app, "tab:comments").click();
    await settle(app);
    expect(server.fetched.slice(before)).toEqual(["/s/eng/e/TKT-12/comments"]);
  });

  it("moves between tabs with the arrow keys", async () => {
    const { app } = await show(fixturePage("item-tabs.json"));
    const bar = app.querySelector(".hy-tab-bar")!;
    bar.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
    await settle(app);
    expect(tab(app, "tab:files").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tab(app, "tab:files"));
    bar.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    await settle(app);
    expect(tab(app, "tab:deps").getAttribute("aria-selected")).toBe("true");
  });
});

describe("tabbed pages", () => {
  it("draws a tab bar and the lens over the open tab only; an empty tab asks the server to fill it", async () => {
    const server = new FakeServer();
    const { app } = await show(tabbedTable(), server);
    expect(app.querySelector(".hy-lens--table")).not.toBeNull();
    expect([...app.querySelectorAll(".hy-tab")].map(text)).toEqual(["Closed", "Open3"]);
    expect(app.querySelectorAll("tr.hy-row")).toHaveLength(3);
    expect(panel(app, "tab:a").querySelector(".hy-table")).not.toBeNull();
    expect(panel(app, "tab:b").querySelector(".hy-table")).toBeNull();
    tab(app, "tab:b").click();
    await settle(app);
    expect(server.fetched).toContain("/table?tab=b");
  });

  it("draws a board over the open tab", async () => {
    const base = fixturePage("board.json");
    const page: Page = {
      ...base,
      markup: [
        { id: "tab:all", kind: "halyard-components.tab@1", label: "All", start: "T-1", end: "T-3", props: { open: true } },
        ...(base.markup ?? []).map((m) => ({ ...m, parent: "tab:all" })),
        { id: "tab:mine", kind: "halyard-components.tab@1", label: "Mine", at: "T-3", props: { count: 0 } },
      ],
    };
    const { app } = await show(page);
    expect(app.querySelector(".hy-tab-panel .hy-board")).not.toBeNull();
    expect(app.querySelectorAll(".hy-lane")).toHaveLength(3);
  });

  it("draws the list layout of the open tab on a page without a lens", async () => {
    const page: Page = {
      halyard: "2.1",
      path: "/tabs",
      position: "p1",
      blocks: [
        { id: "a", type: "halyard.entry@1", label: "Alpha" },
        { id: "b", type: "halyard.entry@1", label: "Beta" },
      ],
      markup: [
        { id: "t1", kind: "halyard-components.tab@1", label: "One", start: "a", end: "a" },
        { id: "t2", kind: "halyard-components.tab@1", label: "Two", start: "b", end: "b" },
      ],
    } as Page;
    const { app } = await show(page);
    expect([...app.querySelectorAll(".hy-tab")].map(text)).toEqual(["One", "Two"]);
    expect(text(panel(app, "t1"))).toContain("Alpha");
    expect(text(panel(app, "t2"))).not.toContain("Beta");
    tab(app, "t2").click();
    await settle(app);
    expect(text(panel(app, "t2"))).toContain("Beta");
    expect(text(panel(app, "t1"))).not.toContain("Alpha");
  });
});

describe("an empty tab with a navigation action", () => {
  it("keeps the open tab until the empty tab's content arrives", async () => {
    const { html, render } = await import("lit");
    const { tabBar } = await import("../src/tabs-view");
    const ran: string[] = [];
    const nav = { id: "fill", kind: "open", label: "Show", scope: { level: "markup", target: "b" }, to: "/x?tab=b" };
    // The panels draw no action bar here; the tab bar sees the action when a tab is chosen.
    let choosing = false;
    const view = {
      resolver: { markupActions: (id: string) => (choosing && id === "b" ? [nav] : []) },
      run: (_a: unknown, perf: { subject: string }) => void ran.push(perf.subject),
    } as never;
    const node = (id: string, open: boolean, children: unknown[]) => ({ markup: { id, kind: "halyard-components.tab@1", label: id, props: { open, count: -1 } }, children }) as never;
    const host = document.createElement("div");
    document.body.append(host);
    const draw = (tabs: never[]) => render(tabBar(view, tabs, (n, open) => (open ? html`<p>${n.markup!.id}</p>` : "")), host);
    draw([node("a", true, [{}]), node("b", false, [])]);
    await new Promise((r) => setTimeout(r, 0));
    choosing = true;
    host.querySelector<HTMLElement>('[data-tab="b"]')!.click();
    choosing = false;
    await new Promise((r) => setTimeout(r, 0));
    expect(ran).toEqual(["b"]);
    expect(host.querySelector('[data-tab="a"]')!.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-tab="b"]')!.getAttribute("aria-busy")).toBe("true");
    expect(host.textContent).toContain("a");
    // The page arrives with content in b: b opens.
    draw([node("a", true, [{}]), node("b", false, [{}])]);
    await new Promise((r) => setTimeout(r, 0));
    expect(host.querySelector('[data-tab="b"]')!.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-tab="b"]')!.hasAttribute("aria-busy")).toBe(false);
  });
});

describe("tab icons", () => {
  it("draws an icon@1 of a tab before its label", async () => {
    const page = tabbedTable();
    page.markup = page.markup!.map((m) => (m.id === "tab:a" ? { ...m, decor: [{ name: "halyard-components.icon@1", props: { name: "table" } }] } : m));
    const { app } = await show(page);
    expect(tab(app, "tab:a").querySelector("svg")).not.toBeNull();
    expect(tab(app, "tab:b").querySelector("svg")).toBeNull();
    expect(text(tab(app, "tab:a"))).toContain("Open");
  });
});

describe("tabbed planning views", () => {
  it.each([
    ["calendar.json", "SPR-8", "HOL-1", ".hy-calendar", "Release 4.2"],
    ["dashboard.json", "m:bugs", "c:flow", ".hy-dashboard", "Status"],
  ])("keeps the query form and draws the open tab of %s", async (file, start, end, selector, label) => {
    const page = fixturePage(file);
    const [form, ...tiles] = page.markup!;
    page.markup = [
      form!,
      { id: "tab:a", kind: "halyard-components.tab@1", label: "Plan", start, end, props: { open: true } },
      { id: "tab:b", kind: "halyard-components.tab@1", label: "Other" },
      ...tiles.map((m) => ({ ...m, parent: "tab:a" })),
    ];
    page.actions = [...(page.actions ?? []), { id: "fill", kind: "open", label: "Show", scope: { level: "markup", target: "tab:b" }, to: "/other" }];
    const { app, server } = await show(page);
    expect(text(panel(app, "tab:a").querySelector(selector))).toContain(label);
    tab(app, "tab:b").click();
    await settle(app);
    expect(server.fetched).toContain("/other");
  });
});
