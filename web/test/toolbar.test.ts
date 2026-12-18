import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formsOf, sortInput } from "../src/claims";
import { registerBoard } from "../src/board";
import { registerTimeline } from "../src/timeline";
import { mount, settle, type MountOptions } from "./harness";

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

/** A page as the rela demo serves it with the halyard-components caps, with neutral texts and no regions. */
const relaPage = (file: string): Page => JSON.parse(readFileSync(join(import.meta.dirname, "data", file), "utf8")) as Page;

const board: MountOptions = { setup: (app) => registerBoard(app.renderers) };
const timeline: MountOptions = { setup: (app) => registerTimeline(app.renderers) };

describe("query forms on list lenses (vocabulary 5.1)", () => {
  it("finds a sort input without columns when every value has its other direction", () => {
    const forms = formsOf(relaPage("rela-board.json"));
    const s = sortInput(forms)!;
    expect(s.input.name).toBe("sort");
    expect([...s.fields]).toEqual(["titel", "labels", "vervaldatum"]);
    const half = structuredClone(forms);
    half[0]!.fields[1]!.choices = half[0]!.fields[1]!.choices.filter((c) => c.value !== "-labels");
    expect(sortInput(half)).toBeNull();
  });

  it("draws the board's query form as the toolbar above the lanes", async () => {
    const page = relaPage("rela-board.json");
    const { app, server } = await mount(page, undefined, board);
    expect(app.querySelector(".hyc-page-forms")).toBeNull();
    expect(app.querySelector(".hy-lens--board form")).toBeNull();
    const bar = app.querySelector(".hy-lens--board .hyc-toolbar")!;
    expect(bar.compareDocumentPosition(app.querySelector(".hy-board")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const input = bar.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(input.placeholder).toBe("Search");
    expect(input.getAttribute("aria-label")).toBe("Zoeken in taken");
    const select = bar.querySelector<HTMLSelectElement>(".hyc-sort select")!;
    expect(select.getAttribute("aria-label")).toBe("Sorteren");
    expect(bar.querySelector(".hyc-add-filter")).toBeNull();
    select.value = "-vervaldatum";
    select.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.fetched.at(-1)).toBe("/s/projecten/p/verantwoordelijkheidsgebied/AOR-UZBB/board?sort=-vervaldatum");
  });

  it("searches the board after the user stops typing", async () => {
    const { app, server } = await mount(relaPage("rela-board.json"), undefined, board);
    vi.useFakeTimers();
    const input = app.querySelector<HTMLInputElement>('.hyc-toolbar input[type="search"]')!;
    input.value = "kpi";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(300);
    vi.useRealTimers();
    await settle(app);
    expect(server.fetched.at(-1)).toBe("/s/projecten/p/verantwoordelijkheidsgebied/AOR-UZBB/board?q=kpi");
  });

  it("keeps what the user typed after it opens the query, until the box loses focus (core 10.1)", async () => {
    // On the board's own path, the query updates the page in place.
    const page = { ...relaPage("rela-board.json"), path: "/s/projecten/p/verantwoordelijkheidsgebied/AOR-UZBB/board" };
    const { app, server } = await mount(page, undefined, board);
    const box = (): HTMLInputElement => app.querySelector<HTMLInputElement>('.hyc-toolbar input[type="search"]')!;
    const input = box();
    vi.useFakeTimers();
    box().dispatchEvent(new FocusEvent("focus"));
    box().value = "kpi ";
    box().dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(300);
    vi.useRealTimers();
    await settle(app);
    // The server does not echo the query, so its page still says "".
    expect(server.fetched.at(-1)).toBe("/s/projecten/p/verantwoordelijkheidsgebied/AOR-UZBB/board?q=kpi%20");
    expect(box()).toBe(input);
    expect(box().value).toBe("kpi ");
    box().dispatchEvent(new FocusEvent("blur"));
    await settle(app);
    expect(box().value).toBe("");
  });

  it("sends the search text with a sort chosen during the pause, and on blur", async () => {
    const page = { ...relaPage("rela-board.json"), path: "/s/projecten/p/verantwoordelijkheidsgebied/AOR-UZBB/board" };
    const { app, server } = await mount(page, undefined, board);
    const box = (): HTMLInputElement => app.querySelector<HTMLInputElement>('.hyc-toolbar input[type="search"]')!;
    box().dispatchEvent(new FocusEvent("focus"));
    box().value = "kpi";
    box().dispatchEvent(new Event("input"));
    const select = app.querySelector<HTMLSelectElement>(".hyc-sort select")!;
    select.value = "-vervaldatum";
    select.dispatchEvent(new Event("change"));
    await settle(app);
    expect(server.fetched.at(-1)).toBe("/s/projecten/p/verantwoordelijkheidsgebied/AOR-UZBB/board?q=kpi&sort=-vervaldatum");
    const n = server.fetched.length;
    box().value = "kpis";
    box().dispatchEvent(new Event("input"));
    box().dispatchEvent(new FocusEvent("blur"));
    await settle(app);
    // Blur opens the query at once, without waiting for the pause.
    expect(server.fetched.length).toBe(n + 1);
    expect(server.fetched.at(-1)).toContain("?q=kpis");
  });

  it("draws the timeline's search form as the toolbar and keeps the period controls", async () => {
    const { app } = await mount(relaPage("rela-timeline.json"), undefined, timeline);
    expect(app.querySelector(".hyc-page-forms")).toBeNull();
    const bar = app.querySelector(".hy-lens--timeline .hyc-toolbar")!;
    expect(bar.querySelector<HTMLInputElement>('input[type="search"]')!.placeholder).toBe("Search");
    expect(bar.querySelectorAll("input, select")).toHaveLength(1);
    expect(app.querySelector(".hy-tl-period .hy-segmented")).not.toBeNull();
  });
});
