import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Action, Outcome, Page } from "@sourcehaven/halyard";
import type { HalyardAppElement } from "@sourcehaven/halyard/lit/app";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_SOURCE } from "../src/markdown";
import { tasks, tickOf } from "../src/tasks";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

interface Vectors {
  cases: { name: string; source: string; tasks: { line: number; done: boolean; text: string }[] }[];
}

const vectors = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "fixtures", "tasks", "tasks.json"), "utf8")) as Vectors;

const page = (): Page => fixturePage("widgets/item-task-ticks.json");

function boxes(app: HalyardAppElement, block: string): HTMLInputElement[] {
  const el = app.querySelector(`[data-hy-block="${block}"]`);
  return [...(el?.querySelectorAll<HTMLInputElement>(".hy-md-task input[type=checkbox]") ?? [])];
}

function click(box: HTMLInputElement): void {
  box.checked = !box.checked;
  box.dispatchEvent(new Event("change"));
}

function progress(app: HalyardAppElement, block: string): string {
  return app.querySelector(`[data-hy-block="${block}"] .hy-md-progress`)?.textContent ?? "";
}

describe("task items (vocabulary 12.1)", () => {
  for (const c of vectors.cases)
    it(c.name, () => {
      expect(tasks(c.source)).toEqual(c.tasks);
    });

  it("stays linear on hostile input", () => {
    const src = ">".repeat(100_000) + "- [".repeat(50_000) + "\r\r\n\n" + "- [x] a\n".repeat(20_000);
    const t0 = performance.now();
    expect(tasks(src)).toHaveLength(20_000);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe("tickOf", () => {
  const tick: Action = { id: "t", kind: "submit", label: "Tick", scope: { level: "block" }, props: { tick: true } };
  it("finds the first block submit with props.tick true", () => {
    const open: Action = { id: "o", kind: "open", label: "Open", scope: { level: "block" }, to: "/x", props: { tick: true } };
    expect(tickOf([open, tick])).toBe(tick);
  });
  it("ignores a string, a confirm and a field action", () => {
    expect(tickOf([{ ...tick, props: { tick: "true" } }])).toBeNull();
    expect(tickOf([{ ...tick, confirm: "Sure?" }])).toBeNull();
    expect(tickOf([{ ...tick, scope: { level: "field", field: "x" } }])).toBeNull();
  });
});

describe("task ticks (vocabulary 5.3)", () => {
  it("draws boxes as controls where the class lists the tick, read-only elsewhere, and no tick button", async () => {
    const { app } = await mount(page());
    const body = boxes(app, "body");
    expect(body).toHaveLength(5);
    expect(body.every((b) => !b.disabled)).toBe(true);
    expect(body.map((b) => b.checked)).toEqual([true, false, true, false, false]);
    expect(body[1]!.getAttribute("aria-label")).toBe("Keep the refresh token");
    // No class: fail closed (core 6.3).
    const criteria = boxes(app, "criteria");
    expect(criteria).toHaveLength(2);
    expect(criteria.every((b) => b.disabled)).toBe(true);
    expect([...app.querySelectorAll("button")].some((b) => b.textContent?.trim() === "Tick a task")).toBe(false);
    expect(progress(app, "body")).toBe("2/5");
  });

  it("a click sends task, done and text, and shows the new state at once", async () => {
    const server = new FakeServer();
    let release: (o: Outcome) => void = () => {};
    server.answer = () => new Promise((r) => (release = r));
    const { app } = await mount(page(), server);
    click(boxes(app, "body")[3]!);
    await settle(app);
    expect(server.submits).toHaveLength(1);
    expect(server.submits[0]).toMatchObject({ action: "tick", subject: "body", values: { task: "3", done: "true", text: "Refresh before expiry" } });
    expect(boxes(app, "body")[3]!.checked).toBe(true);
    expect(progress(app, "body")).toBe("3/5");
    release({ outcome: "stored" });
    await settle(app);
    // Stored without a new source: the new state stays.
    expect(boxes(app, "body")[3]!.checked).toBe(true);
  });

  it("a refusal shows the source's state again and the problem", async () => {
    const server = new FakeServer();
    server.answer = async (s) => ({ outcome: "refused", refused: [{ code: "stale", subject: s.subject, detail: "The description changed." }] }) as Outcome;
    const { app } = await mount(page(), server);
    click(boxes(app, "body")[0]!);
    await settle(app);
    expect(server.submits[0]).toMatchObject({ values: { task: "0", done: "false", text: "Reproduce on staging" } });
    expect(boxes(app, "body")[0]!.checked).toBe(true);
    expect(progress(app, "body")).toBe("2/5");
    expect(app.querySelector('[data-hy-block="body"] .hy-block-problem')?.textContent).toBe("The description changed.");
  });

  it("sends the index of the rule, not of the drawn boxes", async () => {
    const p = page();
    const body = p.blocks.find((b) => b.id === "body")!;
    // A task in a comment and one in a quote count but are not drawn; one in a tilde fence is drawn by the parser but is no task item.
    body.props = { text: "x", markdown: "<!--\n- [ ] hidden\n-->\n> - [ ] quoted\n\n~~~\n- [ ] code\n~~~\n\n- [ ] last" };
    const { app, server } = await mount(p);
    const drawn = boxes(app, "body");
    const live = drawn.filter((b) => !b.disabled);
    expect(live).toHaveLength(1);
    click(live[0]!);
    await settle(app);
    expect(server.submits[0]).toMatchObject({ values: { task: "2", done: "true", text: "last" } });
  });

  it("draws every box read-only when the source is cut", async () => {
    const p = page();
    p.blocks.find((b) => b.id === "body")!.props = { text: "x", markdown: "- [ ] a\n\n" + "x".repeat(MAX_SOURCE) };
    const { app } = await mount(p);
    const drawn = boxes(app, "body");
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.disabled).toBe(true);
  });

  it("task text with markup is text, not HTML", async () => {
    const p = page();
    p.blocks.find((b) => b.id === "body")!.props = { text: "x", markdown: '- [ ] <img src=x onerror="alert(1)"> [go](javascript:alert(1))' };
    const { app, server } = await mount(p);
    const el = app.querySelector('[data-hy-block="body"]')!;
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector("a")).toBeNull();
    click(boxes(app, "body")[0]!);
    await settle(app);
    expect(server.submits[0]!.values).toEqual({ task: "0", done: "true", text: '<img src=x onerror="alert(1)"> [go](javascript:alert(1))' });
  });
});
