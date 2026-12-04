import type { Frame, Outcome, Page, Shell, Submit } from "@sourcehaven/halyard";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import HalyardApp from "../src/components/HalyardApp.vue";
import type { AppClient } from "../src/context";
import { fixturePage } from "./fixtures";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

class FakeClient implements AppClient {
  submits: Submit[] = [];
  fetched: string[] = [];
  pending: Deferred<Outcome>[] = [];
  pages: Record<string, Page> = {};
  streamed: string[] = [];

  async shell(): Promise<Shell> {
    return { halyard: "2.0", title: "Test", home: "/board", nav: [{ label: "Board", path: "/board" }] };
  }

  async page(path: string): Promise<Page> {
    this.fetched.push(path);
    const p = this.pages[path];
    if (!p) throw new Error(`no page ${path}`);
    return structuredClone(p);
  }

  submit(s: Submit): Promise<Outcome> {
    this.submits.push(s);
    const d = deferred<Outcome>();
    this.pending.push(d);
    return d.promise;
  }
}

class StreamingClient extends FakeClient {
  feeds: Frame[][] = [];
  live: ((f: Frame) => void | Promise<void>) | null = null;
  ends: Deferred<void>[] = [];

  async stream(_path: string, position: string, onFrame: (f: Frame) => void | Promise<void>, signal?: AbortSignal, onOpen?: () => void): Promise<void> {
    this.streamed.push(position);
    onOpen?.();
    for (const f of this.feeds.shift() ?? []) {
      await onFrame(f);
      if (f.gone) return;
    }
    this.live = onFrame;
    const end = deferred<void>();
    this.ends.push(end);
    signal?.addEventListener("abort", () => end.resolve(), { once: true });
    await end.promise;
  }
}

const lane = (w: VueWrapper, id: string) => w.find(`[data-hy-lane="${id}"]`);
const cardsIn = (w: VueWrapper, id: string): string[] =>
  lane(w, id)
    .findAll(".hy-lane-cards > .hy-card-slot > [data-hy-block]")
    .map((c) => c.attributes("data-hy-block") ?? "");

let wrapper: VueWrapper | null = null;
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

async function start(): Promise<{ w: VueWrapper; c: FakeClient }> {
  const c = new FakeClient();
  c.pages["/board"] = fixturePage("board.json");
  c.pages["/item/T-1"] = fixturePage("item.json");
  const w = mount(HalyardApp, { props: { client: c, routing: "none" }, attachTo: document.body });
  wrapper = w;
  await flushPromises();
  return { w, c };
}

describe("HalyardApp with a fake client", () => {
  it("highlights only allowed lanes, moves optimistically and rolls back on refusal", async () => {
    const { w, c } = await start();
    expect(cardsIn(w, "lane:ready")).toEqual(["T-1", "T-2"]);

    const slot = lane(w, "lane:ready").find(".hy-card-slot");
    await slot.trigger("dragstart");
    expect(lane(w, "lane:doing").classes()).toContain("hy-drop-ok");
    expect(lane(w, "lane:done").classes()).toContain("hy-drop-ok");
    expect(lane(w, "lane:ready").classes()).toContain("hy-drop-no");

    await lane(w, "lane:ready").trigger("drop");
    expect(c.submits).toHaveLength(0);

    await slot.trigger("dragstart");
    await lane(w, "lane:doing").trigger("dragover");
    expect(lane(w, "lane:doing").classes()).toContain("hy-drop-over");
    await lane(w, "lane:doing").trigger("drop");
    await flushPromises();

    expect(c.submits).toEqual([
      { path: "/board", position: "p7", action: "move", subject: "T-1", target: "lane:doing", preconditions: { status: "s1" } },
    ]);
    expect(cardsIn(w, "lane:doing")).toEqual(["T-1"]);
    expect(cardsIn(w, "lane:ready")).toEqual(["T-2"]);

    c.pending[0]!.resolve({
      outcome: "refused",
      refused: [{ code: "stale", subject: "T-1", path: "/fields/status", detail: "Changed by someone else." }],
    });
    await flushPromises();

    expect(cardsIn(w, "lane:ready")).toEqual(["T-1", "T-2"]);
    expect(cardsIn(w, "lane:doing")).toEqual([]);
    const problems = w.find(".hy-problems--refused");
    expect(problems.text()).toContain("stale");
    expect(problems.text()).toContain("Changed by someone else.");
  });

  it("keeps a stored move from the outcome frame", async () => {
    const { w, c } = await start();
    await lane(w, "lane:ready").find(".hy-card-slot").trigger("dragstart");
    await lane(w, "lane:done").trigger("drop");
    await flushPromises();
    const after = structuredClone(c.pages["/board"]!);
    after.position = "p8";
    after.blocks = [after.blocks[1]!, after.blocks[0]!, after.blocks[2]!];
    after.markup = [
      { id: "lane:ready", kind: "lane@1", label: "Ready", start: "T-2", end: "T-2", props: { count: 4 } },
      { id: "lane:doing", kind: "lane@1", label: "Doing", at: "T-1", props: { count: 0 } },
      { id: "lane:done", kind: "lane@1", label: "Done", start: "T-1", end: "T-3", props: { count: 2 } },
    ];
    const frame: Frame = { position: "p8", page: after };
    c.pending[0]!.resolve({ outcome: "stored", frame });
    await flushPromises();
    expect(cardsIn(w, "lane:done")).toEqual(["T-1", "T-3"]);
    expect(w.find(".hy-problems--refused").exists()).toBe(false);
  });

  it("offers the drop twin from the keyboard and opens the navigation action on Enter", async () => {
    const { w, c } = await start();
    const card = w.find('[data-hy-block="T-1"]');
    (card.element as HTMLElement).focus();
    await card.trigger("keydown", { key: "m" });
    const dialog = w.find(".hy-dialog");
    expect(dialog.exists()).toBe(true);
    const options = dialog.findAll('[data-input="halyard:target"] option').map((o) => o.text());
    expect(options).toEqual(["Doing", "Done"]);
    await dialog.find("select").setValue("lane:done");
    await dialog.trigger("submit");
    await flushPromises();
    expect(c.submits[0]).toMatchObject({ action: "move", subject: "T-1", target: "lane:done" });
    expect(cardsIn(w, "lane:done")).toEqual(["T-3", "T-1"]);
    c.pending[0]!.resolve({ outcome: "refused", refused: [{ code: "forbidden", detail: "No." }] });
    await flushPromises();
    // A refused form stays open with the refusal, so the user can change it.
    expect(w.find(".hy-dialog").text()).toContain("No.");
    window.confirm = () => true;
    await w.find(".hy-dialog .hy-dialog-buttons button").trigger("click");
    expect(w.find(".hy-dialog").exists()).toBe(false);

    (w.find('[data-hy-block="T-2"]').element as HTMLElement).focus();
    await w.find('[data-hy-block="T-2"]').trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(c.fetched).toContain("/item/T-2");
  });

  it("edits a field with an optimistic value", async () => {
    const { w, c } = await start();
    await w.find('[data-hy-block="T-1"] [data-field="priority"] [data-action="priority"]').trigger("click");
    const dialog = w.find(".hy-dialog");
    expect((dialog.find("select").element as HTMLSelectElement).value).toBe("high");
    await dialog.find("select").setValue("low");
    await dialog.trigger("submit");
    await flushPromises();
    expect(c.submits[0]).toMatchObject({ action: "priority", subject: "T-1", field: "priority", values: { value: "low" } });
    expect(w.find('[data-hy-block="T-1"] [data-field="priority"] .hy-field-value').text()).toBe("low");
    c.pending[0]!.resolve({ outcome: "refused", refused: [{ code: "stale", subject: "T-1", path: "/fields/priority", detail: "Changed." }] });
    await flushPromises();
    expect(w.find('[data-hy-block="T-1"] [data-field="priority"] .hy-field-value').text()).toBe("high");
    expect(w.find('[data-hy-block="T-1"] [data-field="priority"] .hy-field-problem').text()).toBe("Changed.");
  });
});

describe("timeline drag", () => {
  it("fills start and end from a drag and holds the bar until the outcome", async () => {
    const c = new FakeClient();
    c.pages["/timeline"] = fixturePage("timeline.json");
    const w = mount(HalyardApp, { props: { client: c, routing: "none", path: "/timeline" }, attachTo: document.body });
    wrapper = w;
    await flushPromises();
    const bar = w.find('[data-hy-bar="B-2"]');
    const left = (): string => (w.find('[data-hy-bar="B-2"]').element as HTMLElement).style.left;
    const before = left();
    await bar.trigger("pointerdown", { clientX: 100, pointerId: 1 });
    await w.find(".hy-tl-scroll").trigger("pointermove", { clientX: 156, pointerId: 1 });
    await bar.trigger("pointerup", { clientX: 156, pointerId: 1 });
    await flushPromises();
    expect(c.submits[0]).toMatchObject({
      action: "reschedule",
      subject: "B-2",
      values: { start: "2026-12-06", end: "2026-12-12" },
    });
    expect(left()).not.toBe(before);
    c.pending[0]!.resolve({ outcome: "refused", refused: [{ code: "conflict", subject: "B-2", detail: "Overlaps a freeze." }] });
    await flushPromises();
    expect(left()).toBe(before);
    expect(w.find(".hy-problems--refused").text()).toContain("Overlaps a freeze.");
  });

  it("does not drag a bar whose class lacks the drag action", async () => {
    const c = new FakeClient();
    c.pages["/timeline"] = fixturePage("timeline.json");
    const w = mount(HalyardApp, { props: { client: c, routing: "none", path: "/timeline" }, attachTo: document.body });
    wrapper = w;
    await flushPromises();
    const bar = w.find('[data-hy-bar="B-1"]');
    await bar.trigger("pointerdown", { clientX: 100, pointerId: 1 });
    await w.find(".hy-tl-scroll").trigger("pointermove", { clientX: 200, pointerId: 1 });
    await bar.trigger("pointerup", { clientX: 200, pointerId: 1 });
    await flushPromises();
    expect(c.submits).toHaveLength(0);
  });
});

describe("HalyardApp with a session", () => {
  async function mountWith(c: FakeClient, path = "/board"): Promise<VueWrapper> {
    c.pages["/board"] ??= fixturePage("board.json");
    const w = mount(HalyardApp, { props: { client: c, routing: "none", path, retryMs: 0 }, attachTo: document.body });
    wrapper = w;
    await flushPromises();
    return w;
  }

  it("shows a gone problem instead of the page and does not reconnect", async () => {
    const c = new StreamingClient();
    c.feeds = [[{ position: "p8", gone: { code: "forbidden", detail: "You no longer have access." } }]];
    const w = await mountWith(c);
    await flushPromises();
    expect(w.find(".hy-gone").text()).toContain("You no longer have access.");
    expect(w.find(".hy-page").exists()).toBe(false);
    await new Promise((r) => setTimeout(r, 10));
    expect(c.streamed).toEqual(["p7"]);
  });

  it("reconnects from the confirmed position when the stream ends", async () => {
    const c = new StreamingClient();
    const w = await mountWith(c);
    expect(w.find(".hy-stream").attributes("data-state")).toBe("live");
    await c.live!({ position: "p8", base: "p7", patch: { blocks: [{ ...c.pages["/board"]!.blocks[0]!, label: "Renamed" }] } });
    c.ends[0]!.resolve();
    await flushPromises();
    await new Promise((r) => setTimeout(r, 10));
    expect(c.streamed).toEqual(["p7", "p8"]);
    expect(c.fetched).toEqual(["/board"]);
    expect(w.find('[data-hy-block="T-1"]').text()).toContain("Renamed");
  });

  it("selects the outcome focus", async () => {
    const c = new FakeClient();
    const w = await mountWith(c);
    await w.find('[data-hy-lane="lane:ready"] .hy-card-slot').trigger("dragstart");
    await w.find('[data-hy-lane="lane:done"]').trigger("drop");
    await flushPromises();
    c.pending[0]!.resolve({ outcome: "stored", focus: "T-3", frame: { position: "p8", base: "p7", patch: {} } });
    await flushPromises();
    expect(w.find('[data-hy-block="T-3"]').classes()).toContain("hy-selected");
    expect((document.activeElement as HTMLElement | null)?.dataset["hyBlock"]).toBe("T-3");
  });

  it("keeps several moves pending at once and sends them in order", async () => {
    const c = new FakeClient();
    const w = await mountWith(c);
    await lane(w, "lane:ready").find(".hy-card-slot").trigger("dragstart");
    await lane(w, "lane:done").trigger("drop");
    await flushPromises();
    await lane(w, "lane:ready").find(".hy-card-slot").trigger("dragstart");
    await lane(w, "lane:doing").trigger("drop");
    await flushPromises();
    // The window's submit queue sends the second only after the first is answered (core 7.3).
    expect(c.submits.map((s) => [s.subject, s.target])).toEqual([["T-1", "lane:done"]]);
    expect(cardsIn(w, "lane:ready")).toEqual([]);
    expect(w.find(".hy-page").attributes("aria-busy")).toBe("true");
    c.pending[0]!.resolve({ outcome: "refused", refused: [{ code: "stale" }] });
    await flushPromises();
    expect(cardsIn(w, "lane:ready")).toEqual(["T-1"]);
    expect(cardsIn(w, "lane:doing")).toEqual(["T-2"]);
    expect(c.submits.map((s) => [s.subject, s.target])).toEqual([["T-1", "lane:done"], ["T-2", "lane:doing"]]);
    c.pending[1]!.resolve({ outcome: "refused", refused: [{ code: "stale" }] });
    await flushPromises();
    expect(cardsIn(w, "lane:ready")).toEqual(["T-1", "T-2"]);
    expect(w.find(".hy-page").attributes("aria-busy")).toBe("false");
  });
});
