import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Action, Page } from "@sourcehaven/halyard";
import type { Host } from "@sourcehaven/halyard/lit";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerBoard } from "../src/board";
import { applyQuery } from "../src/forms";
import { ViewContext } from "../src/view";
import { T } from "../src/vocab";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const relaPage = (file: string): Page => JSON.parse(readFileSync(join(import.meta.dirname, "data", file), "utf8")) as Page;

describe("applyQuery", () => {
  it("hands the query form to the client with the values", () => {
    const openQuery = vi.fn();
    const open = vi.fn();
    const view = new ViewContext({ openQuery, open } as unknown as Host);
    const query = { id: "q", kind: "open", label: "Search", to: "/x", form: "form:q", scope: { level: "markup", target: "form:q" } } as Action;
    applyQuery(view, { id: "form:q", label: "Search", node: { children: [] } as never, fields: [], query }, { q: "kpi" });
    expect(openQuery).toHaveBeenCalledWith(query, "form:q", { q: "kpi" });
    expect(open).not.toHaveBeenCalled();
  });

  it("does nothing for a form without a query action", () => {
    const openQuery = vi.fn();
    applyQuery(new ViewContext({ openQuery } as unknown as Host), { id: "form:s", label: "Add", node: { children: [] } as never, fields: [] }, {});
    expect(openQuery).not.toHaveBeenCalled();
  });
});

describe("flyout@1 (vocabulary 17)", () => {
  /** A screen with a flyout and a menu entry that opens the rela board in it. */
  async function openFlyout(): Promise<{ app: HalyardAppElement; server: FakeServer; board: Page }> {
    const board = relaPage("rela-board.json");
    // Its query form leads to this path, so a query is the same page.
    board.path += "/board";
    const server = new FakeServer();
    server.pages[board.path] = board;
    server.shell = { ...server.shell, menu: "/_menu" };
    server.pages["/_menu"] = {
      halyard: "2.1", path: "/_menu", title: "Menu", position: "m1",
      blocks: [{ id: "board", type: "halyard.entry@1", label: "Board" }],
      actions: [{ id: "go", kind: "open", label: "Board", to: board.path, region: "fly", scope: { level: "block", target: "board" } }],
    } as Page;
    const home: Page = {
      halyard: "2.1", path: "/home", title: "Home", position: "p1",
      blocks: [{ id: "b", type: "halyard.text@1", label: "Welcome" }],
      regions: [{ id: "fly", type: T.flyout }],
    } as Page;
    const { app } = await mount(home, server, { setup: (a) => registerBoard(a.renderers) });
    expect(app.querySelector(".hy-regions-overlay")).toBeNull();
    app.querySelector<HTMLElement>('[data-hy-menu] [data-hy-id="board"] .hy-open')!.click();
    await settle(app);
    return { app, server, board };
  }

  it("opens over the screen, beside the sidebar", async () => {
    const { app } = await openFlyout();
    const region = app.querySelector(`.hy-regions-overlay > section[data-hy-region-type="${T.flyout}"]`);
    expect(region?.querySelector(".hy-board")).not.toBeNull();
    expect(app.querySelector(".hy-main-area")!.textContent).toContain("Welcome");
  });

  it("updates its page in place when a toolbar query runs in it", async () => {
    const { app, server, board } = await openFlyout();
    const select = app.querySelector<HTMLSelectElement>(".hy-regions-overlay .hyc-sort select")!;
    select.value = "-vervaldatum";
    select.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.fetched.at(-1)).toBe(`${board.path}?sort=-vervaldatum`);
    // The region still shows the board; the screen did not navigate.
    expect(app.querySelector(".hy-regions-overlay .hy-board")).not.toBeNull();
    expect(app.querySelector(".hy-main-area")!.textContent).toContain("Welcome");
    expect(app.querySelectorAll(".hy-regions-overlay .hy-region-column")).toHaveLength(0);
  });
});
