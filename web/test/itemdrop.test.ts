import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { registerItem } from "../src/item";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

const show = (page: Page, server = new FakeServer()) => mount(page, server, { setup: (app) => registerItem(app.renderers) });

afterEach(() => {
  document.body.innerHTML = "";
});

function fire(el: Element, type: string): void {
  el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: null }));
}

const part = (root: Element, id: string): Element => root.querySelector(`[data-hy-section="${id}"]`)!;
const source = (root: Element, id: string): Element => root.querySelector(`[data-hy-block="${id}"]`)!.closest(".hyc-drag-source")!;

describe("drop on item pages (vocabulary 3)", () => {
  it("makes only blocks with a drop zone draggable", async () => {
    const { app } = await show(fixturePage("widgets/assign.json"));
    expect(source(app, "pieter").getAttribute("draggable")).toBe("true");
    expect(source(app, "m1").getAttribute("draggable")).toBe("true");
    // A link block has a remove action but no drop.
    expect(app.querySelector('[data-hy-block="q113~pieter"]')!.closest(".hyc-drag-source")).toBeNull();
  });

  it("outlines only allowed zones and copies a person onto a question", async () => {
    const { app, server } = await show(fixturePage("widgets/assign.json"));
    fire(source(app, "lotte"), "dragstart");
    await settle(app);
    for (const q of ["q113", "q114", "q115"]) expect(part(app, q).classList).toContain("hy-drop-ok");
    expect(part(app, "people").classList).not.toContain("hy-drop-ok");
    expect(part(app, "r1").classList).not.toContain("hy-drop-ok");

    // A drop on the pool does nothing.
    fire(part(app, "people"), "drop");
    await settle(app);
    expect(server.submits).toHaveLength(0);

    fire(source(app, "lotte"), "dragstart");
    await settle(app);
    fire(part(app, "q115"), "dragover");
    await settle(app);
    expect(part(app, "q115").classList).toContain("hy-drop-over");
    fire(part(app, "q115"), "drop");
    await settle(app);
    expect(server.submits).toMatchObject([{ action: "assign", subject: "lotte", target: "q115" }]);
    expect(server.submits[0]!.values).toBeUndefined();
    // Kept: the person is still in the pool.
    expect(part(app, "people").querySelector('[data-hy-block="lotte"]')).not.toBeNull();
    expect(part(app, "q115").querySelector('[data-hy-block="lotte"]')).toBeNull();
  });

  it("moves a measure onto a risk", async () => {
    const { app, server } = await show(fixturePage("widgets/assign.json"));
    fire(source(app, "m1"), "dragstart");
    await settle(app);
    expect(part(app, "r2").classList).toContain("hy-drop-ok");
    expect(part(app, "q113").classList).not.toContain("hy-drop-ok");
    fire(part(app, "r2"), "drop");
    await settle(app);
    expect(server.submits).toMatchObject([{ action: "link", subject: "m1", target: "r2" }]);
  });

  it("ignores a drop that did not start on the page", async () => {
    const { app, server } = await show(fixturePage("widgets/assign.json"));
    fire(part(app, "q113"), "dragover");
    fire(part(app, "q113"), "drop");
    await settle(app);
    expect(server.submits).toHaveLength(0);
  });

  it("offers the remove action on an assigned block and the twin on a person", async () => {
    const { app, server } = await show(fixturePage("widgets/assign.json"));
    const remove = app.querySelector<HTMLButtonElement>('[data-hy-block="q113~sanne"] [data-action="unassign"], [data-hy-block="q113~sanne"] ~ * [data-action="unassign"]')
      ?? part(app, "q113").querySelectorAll<HTMLButtonElement>('[data-action="unassign"]')[1]!;
    remove.click();
    await settle(app);
    expect(server.submits).toMatchObject([{ action: "unassign", subject: "q113~sanne" }]);
    expect(part(app, "people").querySelector('[data-action="assign"]')).not.toBeNull();
  });
});
