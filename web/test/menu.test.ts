import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { html } from "lit";
import { registerBlocks } from "../src/blocks";
import { externalLink, registerMenu, switchName } from "../src/menu-view";
import { externalTarget, sameOriginPath } from "../src/paths";
import { T } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle, type MountOptions } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
  history.replaceState(null, "", "/");
});

/** Mounts with the menu renderers; hash routing gives real link URLs. */
function opts(hash = true): MountOptions {
  return {
    setup: (app) => {
      registerMenu(app.renderers);
      registerBlocks(app.renderers);
      if (hash) app.routing = "hash";
    },
  };
}

const blank = (path: string, title = "X"): Page => ({ halyard: "2.0", path, title, position: "p1", blocks: [] });

/** A server that also serves the pages the menu entries open. */
function server(): FakeServer {
  const s = new FakeServer();
  for (const p of ["/s/eng/inbox", "/s/eng/t/bug", "/s/eng/board", "/s/support", "/s/eng/new"]) s.pages[p] = blank(p);
  return s;
}

function click(el: Element, init: MouseEventInit = {}): MouseEvent {
  const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  el.dispatchEvent(e);
  return e;
}

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("halyard-components.nav@1", () => {
  it("draws the lens with every outline title and claims the page actions", async () => {
    const { app } = await mount(fixturePage("menu.json"), server(), opts());
    expect(app.querySelector(".hy-lens--nav nav.hy-menu-lens")).not.toBeNull();
    const all = text(app);
    expect(app.querySelector(".hy-switch-button")?.getAttribute("aria-label")).toBe("Space: Engineering");
    for (const t of ["Space", "Online", "Work", "Inbox", "Next action", "Open work", "TKT-12 Fix login", "More", "Settings"]) expect(all).toContain(t);
    expect(app.querySelector(".hy-header .hy-menu")).toBeNull();
    expect(app.querySelector(".hy-menu-actions [data-action='new']")).not.toBeNull();
  });

  it("puts the actions of a labelled section in a menu on its heading's line", async () => {
    const page = fixturePage("menu.json");
    const sec = page.markup!.find((m) => m.label === "Work")!;
    page.actions!.push({ id: "add", kind: "open", label: "Add work", to: "/s/eng/new", scope: { level: "markup", target: sec.id } } as never);
    const { app } = await mount(page, server(), opts());
    const group = app.querySelector(`.hy-menu-group[data-hy-markup="${sec.id}"]`)!;
    const menu = group.querySelector<HTMLDetailsElement>(".hy-menu-group-row > details")!;
    expect(menu.querySelector("summary")!.getAttribute("aria-label")).toBe("More: Work");
    expect(group.querySelectorAll('[data-action="add"]')).toHaveLength(1);
    // A section without actions has no menu.
    expect(app.querySelectorAll(".hy-menu-group-row details")).toHaveLength(1);
    menu.open = true;
    menu.querySelector<HTMLElement>('[data-action="add"]')!.click();
    await settle(app);
    expect(menu.open).toBe(false);
    expect(app.querySelector(".hy-header")!.textContent).toContain("X");
  });

  it("draws the switcher in place of the app name at the head of the sidebar, inside the menu page's decorations", async () => {
    const s = server();
    const menu = { ...fixturePage("menu.json"), decor: [{ name: T.thumb, props: { path: "/logo.png", alt: "" } }] };
    s.pages[menu.path] = menu;
    s.shell = { ...s.shell, title: "Atlas", menu: menu.path };
    const { app } = await mount(blank("/home"), s, { ...opts(), asset: (p) => `http://localhost/h${p}` });
    const head = app.querySelector(".hy-sidebar nav[data-hy-menu] > .hy-menu-page-head")!;
    expect(head.querySelector(".hy-switch-button")?.getAttribute("aria-label")).toBe("Space: Engineering");
    // The logo comes first; the "+" menu follows the decorations.
    const img = head.querySelector("img");
    expect(img).not.toBeNull();
    expect(img!.compareDocumentPosition(head.querySelector(".hy-switch-button")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(head.querySelector(":scope > .hy-menu-actions")).not.toBeNull();
    // The name shows once: not as a row, and the lens draws no head row of its own.
    expect(app.querySelectorAll(".hy-switch-button")).toHaveLength(1);
    expect(app.querySelector(".hy-sidebar .hy-menu-lens > .hy-menu-head")).toBeNull();
    const name = app.querySelector(".hy-sidebar .hy-shell-title")!;
    expect(name.classList.contains("hy-visually-hidden")).toBe(true);
    expect(text(name)).toBe("Atlas");
  });

  it("leaves out the page title at the head of the sidebar when the menu has no switcher", async () => {
    const s = server();
    const menu = fixturePage("menu.json");
    menu.blocks = menu.blocks.filter((b) => b.type !== T.places);
    s.pages[menu.path] = menu;
    s.shell = { ...s.shell, title: "Atlas", menu: menu.path };
    const { app } = await mount(blank("/home"), s, opts());
    expect(app.querySelector(".hy-menu-page-head")).toBeNull();
    expect(text(app.querySelector(".hy-sidebar .hy-shell-title"))).toBe("Atlas");
    expect(app.querySelector(".hy-sidebar .hy-menu-title")).toBeNull();
    // The "+" menu keeps its row.
    expect(app.querySelector(".hy-sidebar .hy-menu-head .hy-menu-actions")).not.toBeNull();
  });

  it("falls back to the list for an entry at the root", async () => {
    const { app } = await mount(fixturePage("menu-item-at-root.json"), server(), opts());
    expect(app.querySelector(".hy-menu-lens")).toBeNull();
    expect(text(app)).toContain("Inbox");
  });

  it("replaces the icon with an initial and keeps counts separate", async () => {
    const page = fixturePage("menu.json");
    const bugs = page.blocks.find((b) => b.id === "bugs")!;
    bugs.props = { fields: [{ field: "initial", label: "Initial", value: "É" }, { field: "count", label: "Count", value: "3" }] };
    const { app } = await mount(page, server(), opts());
    const row = app.querySelector('a[data-hy-block="bugs"]')!;
    expect(text(row.querySelector(".hy-nav-initial"))).toBe("É");
    expect(row.querySelector("svg.hy-nav-icon")).toBeNull();
    expect([...row.querySelectorAll(".hy-nav-badge")].map(text)).toEqual(["3"]);
  });

  it("draws the record's field values as badges, coloured by looks@1 per field", async () => {
    const page = fixturePage("menu.json");
    const bugs = page.blocks.find((b) => b.id === "bugs")!;
    bugs.props = { fields: [{ field: "late", label: "Late", value: "5 te laat" }, { field: "new", label: "New", value: "" }, { field: "mine", label: "Mine", value: "2" }] };
    bugs.decor = [{ name: T.looks, props: { looks: [{ key: "mine", tone: "info" }] } }];
    const { app } = await mount(page, server(), opts());
    const badges = [...app.querySelectorAll('a[data-hy-block="bugs"] .hy-nav-badge')];
    expect(badges.map(text)).toEqual(["5 te laat", "2"]);
    expect(badges[0]!.getAttribute("aria-label")).toBe("Late: 5 te laat");
    expect(badges[1]!.classList).toContain("hy-tone--info");
    expect(app.querySelector('a[data-hy-block="bugs"]')!.classList).toContain("hy-tone--neutral");
  });

  it("draws entries as real links with badges and marks the longest matching prefix", async () => {
    const page = fixturePage("menu.json");
    page.path = "/s/eng/t/bug/TKT-1?x=1";
    const s = server();
    const { app } = await mount(page, s, opts());
    const bugs = app.querySelector<HTMLAnchorElement>('a[data-hy-block="bugs"]')!;
    expect(bugs.getAttribute("href")).toBe("#/s/eng/t/bug?status=open");
    expect(bugs.getAttribute("aria-current")).toBe("page");
    expect(bugs.classList).toContain("hy-nav-item--active");
    expect(text(bugs.querySelector(".hy-nav-badge"))).toBe("5");
    expect(app.querySelector('[data-hy-block="next"] .hy-nav-badge')).toBeNull();
    expect(app.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(bugs.querySelector("svg.hy-nav-icon")).not.toBeNull();
    const e = click(bugs);
    expect(e.defaultPrevented).toBe(true);
    await settle(app);
    expect(s.fetched).toContain("/s/eng/t/bug?status=open");
    // A drill: the new screen has a back button.
    expect(app.querySelector(".hy-back")).not.toBeNull();
  });

  it("leaves a cmd-click to the browser", async () => {
    const s = server();
    const { app } = await mount(fixturePage("menu.json"), s, opts());
    const before = s.fetched.length;
    const inbox = app.querySelector('a[data-hy-block="inbox"]')!;
    let left = false;
    window.addEventListener("click", (e) => ((left = !e.defaultPrevented), e.preventDefault()), { once: true });
    click(inbox, { metaKey: true });
    await settle(app);
    expect(left).toBe(true);
    expect(s.fetched.length).toBe(before);
  });

  it("names the switch once when its label is the current option", async () => {
    const page = fixturePage("menu.json");
    const sw = page.blocks.find((b) => b.type === T.places)!;
    sw.label = "Engineering";
    const { app } = await mount(page, server(), opts());
    const button = app.querySelector<HTMLButtonElement>(".hy-switch-button")!;
    expect(button.getAttribute("aria-label")).toBe("Engineering");
    expect(text(button)).toBe("Engineering");
    expect(switchName("Atlas Projects", "Atlas Projects")).toBe("Atlas Projects");
    expect(switchName("Space", "Atlas Projects")).toBe("Space: Atlas Projects");
    expect(switchName("", "Atlas Projects")).toBe("Atlas Projects");
  });

  it("switches space as a new stack bottom", async () => {
    const s = server();
    const { app } = await mount(fixturePage("menu.json"), s, opts());
    expect(text(app.querySelector(".hy-switch-label"))).toBe("Engineering");
    const button = app.querySelector<HTMLButtonElement>(".hy-switch-button")!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    button.click();
    await settle(app);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const opts2 = [...app.querySelectorAll<HTMLButtonElement>(".hy-switch-list button")];
    expect(opts2.map(text)).toEqual(["Engineering", "Support", "Personal"]);
    expect(app.querySelector('.hy-switch-list [aria-selected="true"]')?.textContent).toContain("Engineering");
    opts2[1]!.click();
    await settle(app);
    expect(s.fetched).toContain("/s/support");
    // A reset: one screen, no back button.
    expect(app.querySelector(".hy-back")).toBeNull();
  });

  it("keeps the switch open across a redraw and closes on Escape or an outside press", async () => {
    const { app } = await mount(fixturePage("menu.json"), server(), opts());
    app.querySelector<HTMLButtonElement>(".hy-switch-button")!.click();
    await settle(app);
    app.requestUpdate();
    await settle(app);
    expect(app.querySelector(".hy-switch-list")).not.toBeNull();
    app.querySelector(".hy-switch-list")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(app);
    expect(app.querySelector(".hy-switch-list")).toBeNull();
    app.querySelector<HTMLButtonElement>(".hy-switch-button")!.click();
    await settle(app);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await settle(app);
    expect(app.querySelector(".hy-switch-list")).toBeNull();
  });

  it("leaves out switch options with a bad path and offers at most 50", async () => {
    const page = fixturePage("menu.json");
    const sw = page.blocks.find((b) => b.id === "space")!;
    sw.props = {
      selected: 99,
      options: [{ label: "Evil", path: "//evil.test/x" }, ...Array.from({ length: 60 }, (_, i) => ({ label: `S${i}`, path: `/s/${i}` }))],
    };
    const { app } = await mount(page, server(), opts());
    // selected out of range: the block's label.
    expect(text(app.querySelector(".hy-switch-label"))).toBe("Space");
    app.querySelector<HTMLButtonElement>(".hy-switch-button")!.click();
    await settle(app);
    const labels = [...app.querySelectorAll(".hy-switch-list button")].map(text);
    expect(labels).not.toContain("Evil");
    expect(labels).toHaveLength(49);
    expect(labels[labels.length - 1]).toBe("S48");
  });

  it("shows presence with agents marked", async () => {
    const { app } = await mount(fixturePage("menu.json"), server(), opts());
    const av = [...app.querySelectorAll<HTMLElement>(".hy-menu-lead .hy-avatars .hy-avatar")];
    expect(av.map(text)).toEqual(["AV", "BK", "TB"]);
    expect(av[2]!.classList).toContain("hy-avatar--agent");
    expect(av[1]!.getAttribute("title")).toBe("Bas Kok · macOS app");
    expect(av[2]!.getAttribute("aria-label")).toBe("Triage bot, automated");
  });

  it("puts the page actions in the + menu, grouping props.menu (vocabulary 15)", async () => {
    const page = fixturePage("menu.json");
    page.actions = [
      ...(page.actions ?? []),
      { id: "a1", kind: "open", label: "Ticket", scope: { level: "page" }, to: "/new/ticket", props: { menu: "Create" } },
      { id: "plain", kind: "open", label: "Export", scope: { level: "page" }, to: "/export" },
      { id: "a2", kind: "open", label: "Bug", scope: { level: "page" }, to: "/new/bug", props: { menu: "Create" } },
    ];
    const { app } = await mount(page, server(), opts());
    const bar = app.querySelector(".hy-menu-actions .hy-menu-list > .hy-actions")!;
    expect([...bar.children].map((e) => e.getAttribute("data-menu") ?? e.getAttribute("data-action"))).toEqual(["new", "Create", "plain"]);
    expect([...bar.querySelectorAll("[data-menu='Create'] [data-action]")].map((e) => e.getAttribute("data-action"))).toEqual(["a1", "a2"]);
  });

  it("opens the page action form from the + menu", async () => {
    const { app } = await mount(fixturePage("menu.json"), server(), opts());
    const details = app.querySelector<HTMLDetailsElement>(".hy-menu-actions")!;
    details.setAttribute("open", "");
    app.querySelector<HTMLButtonElement>('.hy-menu-actions [data-action="new"]')!.click();
    await settle(app);
    expect(details.hasAttribute("open")).toBe(false);
    expect(app.querySelector("dialog[open], .hy-dialog")).not.toBeNull();
  });

  it("opens other entry actions in a context menu", async () => {
    const page = fixturePage("menu.json");
    page.actions = [...(page.actions ?? []), { id: "pin", label: "Pin", scope: { level: "block", target: "inbox" }, kind: "submit" }];
    page.classes = { pinnable: { actions: ["pin"] } };
    page.blocks.find((b) => b.id === "inbox")!.class = "pinnable";
    const s = server();
    const { app } = await mount(page, s, opts());
    expect(app.querySelector('[data-hy-menuitem="next"] .hy-nav-menu')).toBeNull();
    const list = app.querySelector<HTMLElement>('[data-hy-menuitem="inbox"] .hy-nav-menu')!;
    expect(list.hidden).toBe(true);
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    app.querySelector('a[data-hy-block="inbox"]')!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(list.hidden).toBe(false);
    app.requestUpdate();
    await settle(app);
    expect(list.hidden).toBe(false);
    list.querySelector<HTMLButtonElement>('[data-action="pin"]')!.click();
    await settle(app);
    expect(list.hidden).toBe(true);
    expect(s.submits.map((x) => [x.action, x.subject])).toEqual([["pin", "inbox"]]);
  });

  it("draws external entries as browser links and indents by nested groups", async () => {
    const page = fixturePage("menu.json");
    const items = page.blocks.filter((b) => b.type === T.record);
    items[0]!.props = { ...(items[0]!.props as object), href: "https://docs.other.example/x" };
    items[1]!.props = { ...(items[1]!.props as object), href: "/help?x=1#top" };
    items[2]!.props = { ...(items[2]!.props as object), href: "javascript:alert(1)" };
    items[3]!.props = { ...(items[3]!.props as object), href: `${location.origin}/docs?a=1` };
    const id = items[1]!.id;
    page.markup!.splice(1, 0, { id: "g1", kind: T.group, parent: "p:work", start: id, end: id }, { id: "g2", kind: T.group, label: "Sub", parent: "g1", start: id, end: id });
    const s = server();
    const { app } = await mount(page, s, opts());
    const a = (id: string): HTMLAnchorElement => app.querySelector<HTMLAnchorElement>(`a[data-hy-block="${id}"]`)!;
    const a0 = a(items[0]!.id);
    expect(a0.getAttribute("href")).toBe("https://docs.other.example/x");
    expect(a0.getAttribute("target")).toBe("_blank");
    expect(a0.getAttribute("rel")).toBe("noopener noreferrer");
    const a1 = a(items[1]!.id);
    expect(a1.getAttribute("href")).toBe("/help?x=1");
    expect(a1.getAttribute("target")).toBeNull();
    expect(a1.getAttribute("data-level")).toBe("2");
    expect(a1.getAttribute("style")).toContain("32px");
    expect(app.querySelector('[data-hy-markup="g2"] .hy-menu-sub-head')!.textContent).toBe("Sub");
    const a2 = a(items[2]!.id);
    expect(a2.getAttribute("href")).not.toContain("javascript");
    expect(a2.getAttribute("data-level")).toBeNull();
    expect(a(items[3]!.id).getAttribute("href")).toBe("/docs?a=1");
    // An external entry is left to the browser: no Halyard navigation.
    window.addEventListener("click", (e) => e.preventDefault(), { once: true });
    const before = s.fetched.length;
    click(a0);
    await settle(app);
    expect(s.fetched.length).toBe(before);
  });

  it("works as the menu page and pins an unlabelled last section at the end", async () => {
    const side = fixturePage("menu.json");
    const last = side.markup![side.markup!.length - 1]!;
    delete (last as { label?: string }).label;
    const s = server();
    s.pages[side.path] = side;
    const main: Page = { ...blank("/s/eng/board", "Board"), menu: side.path };
    s.pages["/s/eng/inbox"] = { ...blank("/s/eng/inbox", "Inbox"), menu: side.path };
    const { app } = await mount(main, s, opts());
    const nav = app.querySelector(".hy-sidebar .hy-menu-lens")!;
    expect(nav).not.toBeNull();
    const foot = nav.querySelector(`:scope > .hy-menu-footer.hy-side-footer[data-hy-markup="${last.id}"]`);
    expect(foot).not.toBeNull();
    expect(nav.lastElementChild).toBe(foot);
    expect(nav.querySelector(".hy-menu-sections .hy-menu-footer")).toBeNull();
    expect(text(foot)).toContain("Settings");
    expect(app.querySelector('.hy-sidebar a[data-hy-block="board"]')!.getAttribute("aria-current")).toBe("page");
    click(app.querySelector('.hy-sidebar a[data-hy-block="inbox"]')!);
    await settle(app);
    expect(s.fetched).toContain("/s/eng/inbox");
    expect(app.querySelector('.hy-sidebar a[data-hy-block="inbox"]')!.getAttribute("aria-current")).toBe("page");
  });

  it("draws a link-less entry as a focusable item in memory routing", async () => {
    const { app } = await mount(fixturePage("menu.json"), server(), opts(false));
    const inbox = app.querySelector<HTMLAnchorElement>('a[data-hy-block="inbox"]')!;
    expect(inbox.hasAttribute("href")).toBe(false);
    expect(inbox.getAttribute("tabindex")).toBe("0");
  });
});

describe("same-origin links", () => {
  it("keeps server paths on this origin and drops fragments", () => {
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

  it("builds external entry links only from allowed addresses", () => {
    const o = "https://app.example";
    expect(externalLink("https://other.example/a b", o)).toBeNull();
    expect(externalLink("/\\evil.example", o)).toBeNull();
    expect(externalLink(`${o}/x?y=1#z`, o)).toEqual({ href: "/x?y=1", target: "same" });
    expect(externalLink("HTTPS://Other.example/p", o)).toEqual({ href: "https://other.example/p", target: "new" });
    expect(externalLink("data:text/html,x", o)).toBeNull();
  });
});

describe("sidebar overflow", () => {
  it("gives each entry label its full text as a title, for the ellipsis", async () => {
    const { app } = await mount(fixturePage("menu.json"), server(), opts());
    const labels = [...app.querySelectorAll<HTMLElement>(".hy-nav-label")];
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) expect(l.title).toBe(l.textContent);
  });

  it("never scrolls the sidebar sideways", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(`${import.meta.dirname}/../src/styles/shell.css`, "utf8");
    expect(css).toMatch(/\.hy-sidebar \{ overflow-x: hidden;/);
  });
});

it("switches menu tabs from the keyboard with matching content and navigation", async () => {
  const { readFileSync } = await import("node:fs");
  const scenario: { page: Page; steps: { tab: string; visible: string; hidden: string; to: string }[] } =
    JSON.parse(readFileSync(import.meta.dirname + "/../../fixtures/behavior/menu-tabs.json", "utf8"));
  const { app } = await mount(scenario.page, server(), opts());
  for (const [i, step] of scenario.steps.entries()) {
    if (i) {
      app.querySelector('[role="tablist"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      await settle(app);
    }
    const selected = app.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!;
    expect(selected.dataset["tab"]).toBe(step.tab);
    if (i) expect(document.activeElement).toBe(selected);
    const panel = document.getElementById(selected.getAttribute("aria-controls")!)!;
    expect(panel.getAttribute("aria-labelledby")).toBe(selected.id);
    expect(text(app)).toContain("Choose a project");
    expect(text(app)).toContain("Filter");
    expect(text(panel)).toContain(step.visible);
    expect(text(app)).not.toContain(step.hidden);
    expect(panel.querySelector("a")?.getAttribute("href")).toContain(step.to);
  }
});

describe("nav@1 in the top bar (placement top)", () => {
  /** A server whose screens use the menu fixture with placement top, the last section unlabelled. */
  function topServer(): { s: FakeServer; main: Page } {
    const menu = fixturePage("menu.json");
    menu.props = { ...(menu.props ?? {}), placement: "top" };
    const last = menu.markup![menu.markup!.length - 1]!;
    delete (last as { label?: string }).label;
    const s = server();
    s.pages[menu.path] = menu;
    s.pages["/s/eng/inbox"] = { ...blank("/s/eng/inbox", "Inbox"), menu: menu.path };
    return { s, main: { ...blank("/s/eng/board", "Board"), menu: menu.path } };
  }

  it("draws labelled sections as dropdowns in one row and marks the one with the current entry", async () => {
    const { s, main } = topServer();
    const { app } = await mount(main, s, opts());
    expect(app.querySelector(".hy-sidebar")).toBeNull();
    const bar = app.querySelector(".hy-appbar nav.hy-menu-lens--top")!;
    expect(bar).not.toBeNull();
    // The switcher takes the brand slot of the bar.
    expect(app.querySelector(".hy-appbar .hy-menu-page-head .hy-switch-button")).not.toBeNull();
    const sections = [...bar.querySelectorAll<HTMLDetailsElement>("hyc-menubar details.hy-menubar-section")];
    expect(sections.map((d) => text(d.querySelector("summary")))).toEqual(["Work", "Open work"]);
    // Board is the current entry, in Work.
    expect(sections[0]!.querySelector("summary")!.getAttribute("aria-current")).toBe("true");
    expect(sections[1]!.querySelector("summary")!.hasAttribute("aria-current")).toBe(false);
    expect(sections[0]!.querySelector('a[data-hy-block="board"]')!.getAttribute("aria-current")).toBe("page");
    // The unlabelled last section sits in the row, at its end.
    const foot = bar.querySelector(".hy-menubar-row > .hy-menubar-footer")!;
    expect(text(foot)).toContain("Settings");
    expect(bar.querySelector(".hy-menubar-row")!.lastElementChild).toBe(foot);
    // Choosing an entry closes its dropdown and navigates; the mark follows.
    sections[0]!.open = true;
    click(sections[0]!.querySelector('a[data-hy-block="inbox"]')!);
    await settle(app);
    expect(s.fetched).toContain("/s/eng/inbox");
    const work = app.querySelector<HTMLDetailsElement>("details.hy-menubar-section")!;
    expect(work.open).toBe(false);
    expect(work.querySelector('a[data-hy-block="inbox"]')!.getAttribute("aria-current")).toBe("page");
  });

  it("closes a dropdown on Escape, back to its button, and when focus leaves it", async () => {
    const { s, main } = topServer();
    const { app } = await mount(main, s, opts());
    const [work, open] = [...app.querySelectorAll<HTMLDetailsElement>("details.hy-menubar-section")];
    work!.open = true;
    const entry = work!.querySelector<HTMLElement>('a[data-hy-block="inbox"]')!;
    entry.focus();
    entry.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(work!.open).toBe(false);
    expect(document.activeElement).toBe(work!.querySelector("summary"));
    work!.open = true;
    work!.dispatchEvent(new FocusEvent("focusout", { relatedTarget: open!.querySelector("summary") }));
    expect(work!.open).toBe(false);
    // Focus moving inside the dropdown keeps it open.
    work!.open = true;
    work!.dispatchEvent(new FocusEvent("focusout", { relatedTarget: entry }));
    expect(work!.open).toBe(true);
  });

  it("collapses into one Menu dropdown when the row does not fit, and expands when the room comes back", async () => {
    let room = 400;
    const width = (el: Element, name: "clientWidth" | "offsetWidth"): number | undefined => {
      if (el.localName === "hyc-menubar" && name === "clientWidth") return room;
      // Each item of the row needs 200 px.
      if (el.parentElement?.classList.contains("hy-menubar-row") && name === "offsetWidth") return 200;
      return undefined;
    };
    const saved = {
      clientWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth") ?? Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth"),
      offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth"),
    };
    for (const name of ["clientWidth", "offsetWidth"] as const) {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get(this: HTMLElement) {
          return width(this, name) ?? saved[name]?.get?.call(this) ?? 0;
        },
      });
    }
    try {
      const { s, main } = topServer();
      const { app } = await mount(main, s, opts());
      const el = app.querySelector("hyc-menubar")!;
      expect(el.querySelector(".hy-menubar-row")).toBeNull();
      const menu = el.querySelector<HTMLDetailsElement>("details.hy-menubar-collapse")!;
      expect(text(menu.querySelector("summary"))).toBe("Menu");
      // It holds the whole menu in its sidebar form.
      menu.open = true;
      await settle(app);
      expect([...menu.querySelectorAll(".hy-menu-group-head")].map(text)).toEqual(["Work", "Open work"]);
      expect(menu.querySelector('a[data-hy-block="board"]')!.getAttribute("aria-current")).toBe("page");
      room = 800;
      el.requestUpdate();
      await settle(app);
      expect(el.querySelector("details.hy-menubar-collapse")).toBeNull();
      expect(el.querySelectorAll(".hy-menubar-row details.hy-menubar-section")).toHaveLength(2);
    } finally {
      for (const name of ["clientWidth", "offsetWidth"] as const) {
        if (saved[name]) Object.defineProperty(HTMLElement.prototype, name, saved[name]!);
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
      }
    }
  });

  it("draws 200 hostile entries as isolated text, after the app's name and before its controls", async () => {
    const hostile = ["<img src=x onerror=alert(1)>", "**bold** `code` [l](javascript:x)", "a\u2028b\u0085c", "\u202Eevil", "x".repeat(10_000)];
    const blocks = Array.from({ length: 200 }, (_, i) => ({ id: `e${i}`, type: T.record, label: hostile[i % hostile.length]!, props: { fields: [] } }));
    const menu: Page = {
      halyard: "2.0",
      path: "/s/eng/_side",
      title: "Menu",
      position: "p1",
      lens: T.nav,
      props: { placement: "top" },
      blocks,
      markup: [
        { id: "s1", kind: T.group, label: hostile[0]!, start: "e0", end: "e149" },
        { id: "s2", kind: T.group, start: "e150", end: "e199" },
      ],
      actions: blocks.map((b) => ({ id: `go-${b.id}`, kind: "open", label: "Open", to: "/s/eng/inbox", scope: { level: "block", target: b.id } })) as never,
    };
    const s = server();
    s.pages[menu.path] = menu;
    const started = performance.now();
    const { app } = await mount({ ...blank("/s/eng/board", "Board"), menu: menu.path }, s, {
      ...opts(),
      setup: (a) => {
        opts().setup!(a);
        a.footer = () => html`<button class="x-theme">Theme</button>`;
      },
    });
    expect(performance.now() - started).toBeLessThan(5000);
    const bar = app.querySelector(".hy-appbar")!;
    // Server text is text: no element comes from a label.
    expect(bar.querySelector("img, script, strong, code")).toBeNull();
    expect(bar.querySelectorAll("bdi.hy-nav-label")).toHaveLength(200);
    expect(bar.querySelector("bdi.hy-menubar-label")!.textContent).toBe(hostile[0]);
    expect([...bar.querySelectorAll("bdi.hy-nav-label")].some((b) => b.textContent === "a\u2028b\u0085c")).toBe(true);
    // The output grows with the entries, not with the label length: one link per entry.
    expect(bar.querySelectorAll("a.hy-nav-item")).toHaveLength(200);
    // The app's controls stay last in the bar, after the menu.
    expect(bar.lastElementChild!.matches(".hy-appbar-end")).toBe(true);
    expect(bar.lastElementChild!.querySelector(".x-theme")).not.toBeNull();
  });

  it("stays a sidebar without the prop", async () => {
    const { s, main } = topServer();
    delete (s.pages["/s/eng/menu"] ?? Object.values(s.pages).find((p) => p.lens === T.nav))!.props!.placement;
    const { app } = await mount(main, s, opts());
    expect(app.querySelector(".hy-appbar")).toBeNull();
    expect(app.querySelector(".hy-sidebar .hy-menu-lens")).not.toBeNull();
  });
});
