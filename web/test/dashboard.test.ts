import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { T } from "../src/vocab";
import { registerDashboard } from "../src/dashboard";
import { fixturePage } from "./fixtures";
import { mount, settle, type MountOptions } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const setup: MountOptions = { setup: (app) => registerDashboard(app.renderers) };

describe("halyard-components.dashboard@1", () => {
  it("fills tiles row by row and spans widths", async () => {
    const { app } = await mount(fixturePage("dashboard.json"), undefined, setup);
    const grid = app.querySelector(".hy-lens--dashboard .hy-dashboard") as HTMLElement;
    expect(grid.style.getPropertyValue("--hy-dash-cols")).toBe("3");
    const cells = [...app.querySelectorAll(".hy-tile-cell")];
    // row/column/span of each tile: the 2-wide Status tile does not fit after three 1-wide tiles, so it starts row 2.
    expect(cells.map((c) => c.getAttribute("data-grid"))).toEqual(["1/1/1", "1/2/1", "1/3/1", "2/1/2", "2/3/1", "3/1/3"]);
    expect((cells[3] as HTMLElement).style.gridColumn).toBe("1 / span 2");
    expect(app.querySelector('[data-hy-markup="t:bugs"]')!.classList).toContain("hy-tone--warning");
    expect(app.querySelector('[data-hy-markup="t:bugs"] .hy-tile-title .hy-tone-icon.hyc-t-warning')).not.toBeNull();
  });

  it("wraps a tile in its decoration", async () => {
    const { app } = await mount(fixturePage("dashboard.json"), undefined, setup);
    const box = app.querySelector('.hy-decor-box[data-hy-decor="halyard-components.surface@1"]')!;
    expect(box.classList).toContain("hy-surface--card");
    expect(box.querySelector('[data-hy-markup="t:overdue"]')).not.toBeNull();
  });

  it("never makes a comment action the card's arrow (vocabulary 5.5)", async () => {
    const page = fixturePage("dashboard.json");
    page.actions = [{ id: "c", kind: "open", label: "2 comments on Bugs", to: "/c", scope: { level: "markup", target: "t:bugs" }, props: { icon: "comment", count: 2 } }, ...page.actions!];
    const { app } = await mount(page, undefined, setup);
    expect(app.querySelector('[data-hy-markup="t:bugs"] .hy-tile-open')!.getAttribute("data-action")).toBe("bugs");
    expect(app.querySelector('[data-hy-markup="t:bugs"] .hy-tile-head .hy-actions [data-action="c"]')).not.toBeNull();
  });

  it("draws rows as a table, the open action as an arrow, and other blocks with their own views", async () => {
    const { app, server } = await mount(fixturePage("dashboard.json"), undefined, setup);
    const rows = [...app.querySelectorAll('[data-hy-markup="t:overdue"] .hy-tile-table tbody tr')];
    expect(rows).toHaveLength(2);
    expect([...app.querySelectorAll('[data-hy-markup="t:overdue"] .hy-tile-table thead th')].map((t) => t.textContent)).toEqual(["Title", "Kind", "Due"]);
    expect(rows[0]!.querySelector(".hy-tile-link")!.textContent).toBe("Fix login");
    expect([...rows[0]!.querySelectorAll("td .hy-field-value")].map((v) => v.textContent)).toEqual(["bug", "2026-11-28"]);
    expect(app.querySelector('[data-hy-markup="t:status"] [data-hy-block="c:status"]')).not.toBeNull();
    // Memory routing has no URLs, so the arrow is a button; with routing it is a link (see below).
    const arrow = app.querySelector('[data-hy-markup="t:bugs"] .hy-tile-open') as HTMLElement;
    expect(arrow.getAttribute("data-action")).toBe("bugs");
    expect(app.querySelector('[data-hy-markup="t:bugs"] .hy-tile-head .hy-actions')).toBeNull();
    arrow.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await settle(app);
    expect(server.fetched).toContain("/s/eng/t/bug?status=open");
  });

  it("keeps a wide row table inside its tile", async () => {
    const { app } = await mount(fixturePage("dashboard.json"), undefined, setup);
    const table = app.querySelector('[data-hy-markup="t:overdue"] .hy-tile-table')!;
    expect(table.parentElement!.classList).toContain("hy-tile-scroll");
    // happy-dom has no layout, so check the rules that contain the table and wrap the title.
    const css = readFileSync(`${import.meta.dirname}/../src/style.css`, "utf8");
    const rule = (sel: string): string => css.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`, "m"))?.[1] ?? "";
    expect(rule(".hy-tile-scroll")).toMatch(/min-width: 0;.*overflow-x: auto/);
    expect(rule(".hy-tile-body")).toContain("min-width: 0");
    expect(rule(".hy-tile-cell")).toContain("min-width: 0");
    expect(rule(".hy-tile-title")).toMatch(/min-width: 0;.*overflow-wrap: anywhere/);
    // The dashboard goes to one column by its own width, not the window's, so a sidebar counts.
    expect(rule(".hy-dashboard")).toContain("container-type: inline-size");
    expect(css).toMatch(/@container \(max-width: 640px\) \{ \.hy-tile-cell \{ grid-column: 1 \/ -1 !important;/);
  });

  it("follows a row's navigation action from its title link", async () => {
    const { app, server } = await mount(fixturePage("dashboard.json"), undefined, setup);
    const link = app.querySelector('[data-hy-block="TKT-15"] .hy-tile-link') as HTMLElement;
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await settle(app);
    expect(server.fetched).toContain("/s/eng/e/TKT-15");
  });

  it("makes the arrow and row titles real links when routing has URLs", async () => {
    const { app } = await mount(fixturePage("dashboard.json"), undefined, {
      setup: (a) => {
        a.routing = "hash";
        registerDashboard(a.renderers);
      },
    });
    const arrow = app.querySelector('[data-hy-markup="t:bugs"] a.hy-tile-open')!;
    expect(arrow.getAttribute("href")).toContain("/s/eng/t/bug?status=open");
    expect(app.querySelector('[data-hy-block="TKT-12"] a.hy-tile-link')!.getAttribute("href")).toContain("/s/eng/e/TKT-12");
  });

  it("draws a text@1 lead above the tiles", async () => {
    const page = fixturePage("dashboard.json");
    page.blocks.unshift({ id: "lead", type: T.text, props: { text: "Overview of everything.", markdown: "Overview of **everything**." } });
    const { app } = await mount(page, undefined, setup);
    expect(app.querySelector(".hy-lens-lead strong")!.textContent).toBe("everything");
    expect(app.querySelector(".hy-dashboard [data-hy-block=lead]")).toBeNull();
  });
});

describe("halyard-components.dashboard@1 tile table cells", () => {
  const matrix = (): ReturnType<typeof fixturePage> => fixturePage("widgets/dashboard-matrix.json");
  const cell = (app: Element, row: string, field: string): Element => app.querySelector(`[data-hy-block="${row}"] td[data-field="${field}"]`)!;
  // Hash routing starts from the location an earlier test left.
  beforeEach(() => history.replaceState(null, "", "/"));

  it("draws a cell's field action as the value and runs it with the filled path", async () => {
    const { app, server } = await mount(matrix(), undefined, setup);
    const heads = [...app.querySelectorAll('[data-hy-markup="t:matrix"] .hy-tile-table thead th')].map((t) => t.textContent);
    expect(heads).toEqual(["Title", "Ready", "Doing", "Review", "Done"]);
    const btn = cell(app, "medium", "done").querySelector(".hy-tile-cell-link") as HTMLElement;
    expect(btn.getAttribute("data-action")).toBe("cell:done");
    expect(btn.getAttribute("aria-label")).toBe("Medium, Done: 8");
    // The cell takes the colours of step 4 of its scale, as a whole; the value is no tag.
    const td = cell(app, "medium", "done") as HTMLElement;
    expect(td.classList).toContain("hyc-scale");
    expect(td.getAttribute("data-step")).toBe("4");
    expect(td.getAttribute("style")).toMatch(/--hyc-sc-standard-light-bg: #[0-9a-f]{6}/);
    expect(btn.querySelector(".hy-tag")).toBeNull();
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await settle(app);
    expect(server.fetched).toContain("/w/table-grouped?priority=medium&status=done");
  });

  it("is a real link when routing has URLs", async () => {
    const { app } = await mount(matrix(), undefined, {
      setup: (a) => {
        a.routing = "hash";
        registerDashboard(a.renderers);
      },
    });
    const a = cell(app, "low", "ready").querySelector("a.hy-tile-cell-link")!;
    expect(a.getAttribute("href")).toContain("/w/table-grouped?priority=low&status=ready");
  });

  it("fails closed: a field the class does not list in edit is plain, muted text", async () => {
    const { app } = await mount(matrix(), undefined, setup);
    const empty = cell(app, "high", "review");
    expect(empty.querySelector(".hy-tile-cell-link, button, a")).toBeNull();
    // Step 0: no colour.
    expect(empty.classList).not.toContain("hyc-scale");
    expect(empty.querySelector(".hy-tag")).toBeNull();
    const page = matrix();
    delete page.classes;
    const bare = await mount(page, undefined, setup);
    expect(bare.app.querySelector(".hy-tile-cell-link")).toBeNull();
  });

  it("offers no cell action whose path breaks the path rules", async () => {
    const page = matrix();
    for (const a of page.actions ?? []) {
      if (a.id === "cell:ready") a.to = "//evil.example/{id}";
      if (a.id === "cell:doing") a.to = "javascript:alert(1)";
    }
    const { app, server } = await mount(page, undefined, {
      setup: (a) => {
        a.routing = "hash";
        registerDashboard(a.renderers);
      },
    });
    for (const f of ["ready", "doing"]) {
      const c = cell(app, "medium", f);
      expect(c.querySelector("a, button")).toBeNull();
    }
    expect([...app.querySelectorAll("a")].some((a) => (a.getAttribute("href") ?? "").includes("evil") || (a.getAttribute("href") ?? "").startsWith("javascript"))).toBe(false);
    expect(server.fetched.some((p) => p.includes("evil"))).toBe(false);
  });

  it("draws a cell's other field kinds as the field controls", async () => {
    const page = matrix();
    page.actions = [
      ...(page.actions ?? []).filter((a) => !a.id.startsWith("cell:")),
      { id: "recount", kind: "submit", label: "Recount", scope: { level: "field", field: "ready", target: { type: "halyard-components.record@1" } } },
    ];
    const { app } = await mount(page, undefined, setup);
    expect(cell(app, "high", "ready").querySelector('.hy-field-edit[data-action="recount"]')).not.toBeNull();
    expect(cell(app, "high", "doing").querySelector(".hy-field-edit")).toBeNull();
  });
});
