import type { Action, Page } from "@sourcehaven/halyard";
import { T } from "../src/vocab";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { afterEach, describe, expect, it } from "vitest";
import { registerBoard } from "../src/board";
import { addForm, fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const show = (page: Page, server = new FakeServer()) => mount(page, server, { setup: (app) => registerBoard(app.renderers) });

const lane = (app: HalyardAppElement, id: string): HTMLElement => app.querySelector<HTMLElement>(`[data-hy-lane="${id}"]`)!;
const cardsIn = (app: HalyardAppElement, id: string): string[] =>
  [...lane(app, id).querySelectorAll<HTMLElement>(".hy-lane-cards > .hy-card-slot [data-hy-block]")].map((c) => c.dataset["hyBlock"] ?? "");

function fire(el: Element, type: string, init: { clientY?: number } = {}): void {
  el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), init));
}

describe("halyard-components.board@1", () => {
  it("draws lanes, counts, tones and card capabilities", async () => {
    const { app } = await show(fixturePage("board.json"));
    expect(app.querySelector(".hy-lens--board .hy-board")).not.toBeNull();
    expect(app.querySelectorAll(".hy-lane")).toHaveLength(3);
    const ready = lane(app, "lane:ready");
    expect(ready.querySelectorAll("[data-hy-block]")).toHaveLength(2);
    expect(ready.querySelector(".hy-more")?.textContent?.trim()).toBe("+3 more");
    expect(lane(app, "lane:done").classList).toContain("hy-tone--success");
    expect(lane(app, "lane:done").querySelector(".hy-mhead .hy-tone-icon")!.getAttribute("aria-label")).toBe("Success");
    const t1 = app.querySelector('[data-hy-block="T-1"]')!;
    expect(t1.querySelector('[data-field="priority"] [data-action="priority"]')).not.toBeNull();
    expect(app.querySelector('[data-hy-block="T-3"] [data-field="priority"] [data-action="priority"]')).toBeNull();
    expect([...t1.querySelectorAll(".hy-field dd")].map((b) => b.textContent?.trim()).slice(0, 2)).toEqual(["bug", "m"]);
  });

  it("draws a page form the toolbar cannot draw above the lanes as a form and keeps the board (vocabulary 1)", async () => {
    const page = fixturePage("board.json");
    addForm(page, "find", "Find", { id: "find", kind: "open", label: "Find", to: "/board" }, [{ name: "q", label: "Search", input: "longtext" }]);
    const { app, server } = await show(page);
    expect(app.querySelectorAll(".hy-lane")).toHaveLength(3);
    const form = app.querySelector<HTMLFormElement>(".hyc-page-forms form")!;
    expect(form.querySelector('[data-hy-input="in:find:q"]')).not.toBeNull();
    expect(app.querySelector(".hy-board [data-hy-input]")).toBeNull();
    const input = form.querySelector<HTMLInputElement>('[data-hy-input="in:find:q"]')!;
    input.value = "login";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    form.querySelector<HTMLButtonElement>(".hy-buttons button")!.click();
    await settle(app);
    expect(server.fetched.at(-1)).toBe("/board?q=login");
  });

  it("draws swimlanes", async () => {
    const { app } = await show(fixturePage("board-swimlanes.json"));
    expect(app.querySelectorAll(".hy-swim")).toHaveLength(3);
    expect(app.querySelector('[data-hy-group="group:low"] [data-hy-lane="lane:low:doing"] [data-hy-block="T-2"]')).not.toBeNull();
  });

  it("offers markup actions on lanes only, not on swimlane headings", async () => {
    const page = fixturePage("board-swimlanes.json");
    page.actions!.push({ id: "more", kind: "open", label: "Show all", to: "/all", scope: { level: "markup", target: { kind: T.group } } } as never);
    const { app } = await show(page);
    expect(app.querySelector('.hy-mhead[data-hy-markup="group:low"] [data-action="more"]')).toBeNull();
    expect(app.querySelector('.hy-mhead[data-hy-markup="lane:low:doing"] [data-action="more"]')).not.toBeNull();
  });

  it("wraps the whole lane, heading included, in its surface", async () => {
    const { app } = await show(fixturePage("board.json"));
    const box = app.querySelector('.hy-decor-box[data-hy-decor="halyard-components.surface@1"]')!;
    expect([...box.classList]).toEqual(expect.arrayContaining(["hy-surface--well", "hy-surface--tone-danger", "hy-surface--inset-md"]));
    expect(box.querySelector('[data-hy-lane="lane:doing"] .hy-mhead')).not.toBeNull();
    expect(app.querySelectorAll(".hy-decor-box")).toHaveLength(1);
  });

  it("nests block decorations outermost first and drops unknown ones", async () => {
    const page = fixturePage("board.json");
    page.blocks[0] = {
      ...page.blocks[0]!,
      decor: [{ name: "halyard-components.shade@1", props: { tone: "success" } }, { name: "halyard-components.glitter@1" }, { name: "halyard-components.surface@1", props: { variant: "card", inset: "lg" } }],
    };
    const { app } = await show(page);
    const inner = app.querySelector('[data-hy-decor="halyard-components.shade@1"] [data-hy-decor="halyard-components.surface@1"]')!;
    expect([...inner.classList]).toEqual(expect.arrayContaining(["hy-surface--card", "hy-surface--inset-lg", "hy-surface--tone-neutral"]));
    expect(inner.querySelector('[data-hy-block="T-1"]')).not.toBeNull();
    expect(app.querySelectorAll(".hy-decor-box")).toHaveLength(3);
    expect(app.textContent).not.toContain("glitter");
  });

  it("wraps a wall, shows lane summaries and opens a collapsed lane on request", async () => {
    const { app } = await show(fixturePage("board-wall.json"));
    expect(app.querySelector(".hy-board")!.classList).toContain("hy-board--wall");
    const strip = app.querySelector<HTMLElement>(".hy-lane--collapsed")!;
    expect(strip).not.toBeNull();
    const id = strip.dataset["hyLane"]!;
    expect(app.querySelector(".hy-lane-summary")).not.toBeNull();
    strip.click();
    await settle(app);
    expect(app.querySelector(`section[data-hy-lane="${id}"]`)).not.toBeNull();
    app.querySelector<HTMLElement>(`section[data-hy-lane="${id}"] .hy-lane-fold`)!.click();
    await settle(app);
    expect(app.querySelector(`button.hy-lane--collapsed[data-hy-lane="${id}"]`)).not.toBeNull();
  });

  it("draws coloured field values as tags", async () => {
    const page = fixturePage("board.json");
    page.blocks[0]!.decor = [{ name: T.looks, props: { looks: [{ key: "priority", color: { slot: 2, of: 3 } }] } }];
    const { app } = await show(page);
    const tag = app.querySelector('[data-hy-block="T-1"] [data-field="priority"] .hy-tag')!;
    expect(tag.classList).toContain("hyc-s2");
    expect(tag.getAttribute("data-slot")).toBe("2");
    // A slot is no tone: no icon.
    expect(tag.querySelector(".hy-tone-icon")).toBeNull();
    expect(app.querySelector('[data-hy-block="T-2"] [data-field="priority"] .hy-tag')).toBeNull();
  });

  it("highlights only allowed lanes, ignores a drop elsewhere and moves on a drop onto an allowed lane", async () => {
    const { app, server } = await show(fixturePage("board.json"));
    expect(cardsIn(app, "lane:ready")).toEqual(["T-1", "T-2"]);
    const slot = lane(app, "lane:ready").querySelector(".hy-card-slot")!;
    expect(slot.getAttribute("draggable")).toBe("true");
    fire(slot, "dragstart");
    await settle(app);
    expect(app.querySelector(".hy-board")!.classList).toContain("hy-dragging");
    expect(lane(app, "lane:doing").classList).toContain("hy-drop-ok");
    expect(lane(app, "lane:done").classList).toContain("hy-drop-ok");
    expect(lane(app, "lane:ready").classList).toContain("hy-drop-no");
    expect(lane(app, "lane:doing").getAttribute("aria-dropeffect")).toBe("move");

    fire(lane(app, "lane:ready"), "drop");
    await settle(app);
    expect(server.submits).toHaveLength(0);
    expect(app.querySelector(".hy-board")!.classList).not.toContain("hy-dragging");

    fire(lane(app, "lane:ready").querySelector(".hy-card-slot")!, "dragstart");
    await settle(app);
    fire(lane(app, "lane:doing"), "dragover");
    await settle(app);
    expect(lane(app, "lane:doing").classList).toContain("hy-drop-over");
    fire(lane(app, "lane:doing"), "drop");
    await settle(app);
    expect(server.submits).toHaveLength(1);
    expect(server.submits[0]).toMatchObject({ action: "move", subject: "T-1", target: "lane:doing" });
    expect(app.querySelectorAll(".hy-chosen")).toHaveLength(0);
    expect(server.submits[0]!.values).toBeUndefined();
  });

  it.each(["center", "edge", "keyboard", "not offered"])("keeps grouping distinct from ordering on the wall (%s)", async (method) => {
    const page = fixturePage("board.json");
    page.props = { layout: "wall" };
    const move = page.actions!.find((a) => a.id === "move")!;
    move.props = { order: "manual", onto: method === "not offered" ? [] : ["T-2", "T-3", "missing"] };
    page.classes!["closed"] = { drop: ["lane:ready", "lane:done"] };
    const { app, server } = await show(page);
    const source = app.querySelector('[data-hy-block="T-3"]')!.closest(".hy-card-slot")!;
    if (method === "keyboard") {
      source.querySelector<HTMLButtonElement>(".hy-card-grip")!.click();
      await settle(app);
      const opts = [...app.querySelectorAll<HTMLButtonElement>("dialog.hyc-placement fieldset button")];
      expect(opts.filter((b) => b.textContent?.includes("Group with"))).toHaveLength(1);
      opts.find((b) => b.textContent?.includes("Group with Write docs"))!.click();
    } else {
      fire(source, "dragstart");
      await settle(app);
      const slot = lane(app, "lane:ready").querySelectorAll<HTMLElement>(".hy-card-slot")[1]!;
      slot.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
      fire(slot, "dragover", { clientY: method === "edge" ? 5 : 45 });
      await settle(app);
      expect(slot.classList.contains("hy-drop-onto")).toBe(method === "center");
      fire(slot, "drop");
    }
    await settle(app);
    const values = method === "edge" || method === "not offered" ? { before: "T-2" } : { onto: "T-2" };
    expect(server.submits).toMatchObject([{ action: "move", subject: "T-3", target: "lane:ready", values }]);
  });

  it("sends before when a card is dropped onto a place in a lane", async () => {
    const page = fixturePage("board.json");
    const move = page.actions!.find((a) => a.id === "move")!;
    move.props = { order: "manual" };
    page.classes!["closed"] = { drop: ["lane:ready", "lane:done"] };
    const { app, server } = await show(page);
    fire(app.querySelector('[data-hy-block="T-3"]')!.closest(".hy-card-slot")!, "dragstart");
    await settle(app);
    const slots = lane(app, "lane:ready").querySelectorAll<HTMLElement>(".hy-card-slot");
    slots[1]!.getBoundingClientRect = () => ({ top: 0, height: 100, bottom: 100, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON() {} });
    fire(slots[1]!, "dragover", { clientY: 10 });
    await settle(app);
    expect(slots[1]!.classList).toContain("hy-drop-before");
    fire(lane(app, "lane:ready"), "drop");
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "move", subject: "T-3", target: "lane:ready", values: { before: "T-2" } });
  });

  it("drops at the end of a lane with an empty before", async () => {
    const page = fixturePage("board.json");
    page.actions!.find((a) => a.id === "move")!.props = { order: "manual" };
    const { app, server } = await show(page);
    fire(lane(app, "lane:ready").querySelector(".hy-card-slot")!, "dragstart");
    await settle(app);
    fire(lane(app, "lane:done"), "dragover");
    fire(lane(app, "lane:done"), "drop");
    await settle(app);
    expect(server.submits[0]).toMatchObject({ subject: "T-1", target: "lane:done", values: { before: "" } });
  });

  it("offers checkboxes when bulk actions exist", async () => {
    const page = fixturePage("board.json");
    page.actions = [...(page.actions ?? []), { id: "close", label: "Close", scope: { level: "block" }, kind: "submit", many: true } as Action];
    page.classes!["open"]!.actions = ["close"];
    page.classes!["closed"]!.actions = ["close"];
    const { app, server } = await show(page);
    const boxes = app.querySelectorAll<HTMLInputElement>(".hy-choose input");
    expect(boxes).toHaveLength(3);
    boxes[0]!.click();
    await settle(app);
    expect(app.querySelector('[data-hy-block="T-1"]')!.closest(".hy-card-slot")!.classList).toContain("hy-chosen");
    const bulk = [...app.querySelectorAll<HTMLButtonElement>(".hy-bulk button")].find((b) => b.textContent?.trim() === "Close")!;
    bulk.click();
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "close", subjects: ["T-1"] });
  });
});

describe("bulk drop (spec 6.8)", () => {
  const bulkPage = (): Page => {
    const page = fixturePage("board.json");
    page.actions!.find((a) => a.id === "move")!.many = true;
    return page;
  };

  it("drags the selection, marks lanes with counts and sends the cards that fit", async () => {
    const { app, server } = await show(bulkPage());
    const box = (id: string) => app.querySelector<HTMLInputElement>(`[data-hy-block="${id}"]`)!.closest(".hy-card-slot")!.querySelector<HTMLInputElement>(".hy-choose input")!;
    box("T-1").click();
    box("T-3").click();
    await settle(app);
    fire(app.querySelector('[data-hy-block="T-1"]')!.closest(".hy-card-slot")!, "dragstart");
    await settle(app);
    expect(lane(app, "lane:done").classList).toContain("hy-drop-ok");
    expect(lane(app, "lane:ready").classList).toContain("hy-drop-ok");
    expect(lane(app, "lane:done").querySelector(".hy-drop-count")!.textContent).toBe("1 of 2");
    fire(lane(app, "lane:done"), "dragover");
    fire(lane(app, "lane:done"), "drop");
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "move", subjects: ["T-1"], target: "lane:done" });
    expect(server.submits[0]!.subject).toBeUndefined();
  });

  it("offers a lane choice with counts as the twin of the drag", async () => {
    const { app, server } = await show(bulkPage());
    const slots = app.querySelectorAll<HTMLElement>(".hy-card-slot .hy-choose input");
    slots[0]!.click();
    slots[1]!.click();
    await settle(app);
    const to = (lane: string) => app.querySelector<HTMLButtonElement>(`.hy-bulk-move [data-hy-move-to="${lane}"]`);
    expect(to("lane:ready")).toBeNull();
    expect(to("lane:doing")!.textContent).toContain("2");
    to("lane:doing")!.click();
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "move", subjects: ["T-1", "T-2"], target: "lane:doing" });
  });
});

describe("card drag", () => {
  /** A dragstart with a recording DataTransfer. */
  function dragFrom(el: Element): { image: Element | null; data: string } {
    const rec = { image: null as Element | null, data: "" };
    const dt = {
      effectAllowed: "",
      setData: (_t: string, v: string) => void (rec.data = v),
      setDragImage: (img: Element) => void (rec.image = img),
    };
    el.dispatchEvent(Object.assign(new Event("dragstart", { bubbles: true, cancelable: true }), { dataTransfer: dt, clientX: 0, clientY: 0 }));
    return rec;
  }

  it("gives every movable card a handle, and none to a fixed one", async () => {
    const { app } = await show(fixturePage("board.json"));
    for (const slot of app.querySelectorAll(".hy-card-slot")) {
      const movable = slot.getAttribute("draggable") === "true";
      expect(!!slot.querySelector(":scope > .hy-card-grip")).toBe(movable);
    }
  });

  it("shows the whole card as the drag preview, also when the drag starts on its title link", async () => {
    const { app } = await show(fixturePage("board.json"));
    const slot = lane(app, "lane:ready").querySelector(".hy-card-slot")!;
    const inner = slot.querySelector("a") ?? slot.querySelector("[data-hy-block]")!;
    const rec = dragFrom(inner);
    const image = rec.image as HTMLElement;
    expect(image.classList).toContain("hy-drag-image");
    expect(image.getAttribute("aria-label")).toBe("Fix login");
    expect(rec.data).toBe("T-1");
  });

  it("draws the same plain preview for a selected card as for any other", async () => {
    const { app } = await show(fixturePage("board.json"));
    const slot = lane(app, "lane:ready").querySelector(".hy-card-slot")!;
    slot.querySelector(".hy-block")!.classList.add("hy-selected");
    const image = dragFrom(slot.querySelector("[data-hy-block]")!).image as HTMLElement;
    expect(image.classList).not.toContain("hy-selected");
    expect(image.hasAttribute("data-hy-block")).toBe(false);
  });
});
