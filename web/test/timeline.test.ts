import type { Outcome } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { claimedActions } from "../src/claims";
import { registerTimeline } from "../src/timeline";
import { T } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle, type MountOptions } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const setup: MountOptions = { setup: (app) => registerTimeline(app.renderers) };

function pointer(el: Element, type: string, clientX: number): void {
  el.dispatchEvent(new PointerEvent(type, { clientX, pointerId: 1, bubbles: true, cancelable: true, button: 0 }));
}

describe("halyard-components.timeline@1", () => {
  it("draws bars, group summaries and dependency arrows", async () => {
    const { app } = await mount(fixturePage("timeline.json"), undefined, setup);
    expect(app.querySelector(".hy-lens--timeline .hy-timeline")).not.toBeNull();
    expect(app.querySelectorAll(".hy-tl-bar")).toHaveLength(3);
    expect(app.querySelectorAll(".hy-tl-summary")).toHaveLength(2);
    expect(app.querySelectorAll(".hy-tl-arrows path[data-link]")).toHaveLength(2);
    expect(app.querySelector('[data-hy-bar="B-2"]')!.classList).toContain("hy-tl-movable");
    expect(app.querySelector('[data-hy-bar="B-1"]')!.classList).not.toContain("hy-tl-movable");
  });

  it("colours the row label with a decoration", async () => {
    const page = fixturePage("timeline.json");
    page.blocks[0] = { ...page.blocks[0]!, decor: [{ name: "halyard-components.shade@1", props: { tone: "waiting" } }] };
    const { app } = await mount(page, undefined, setup);
    expect(app.querySelector(".hy-tl-label.hy-shade--waiting")).not.toBeNull();
  });

  it("paints a bar with its palette colour", async () => {
    const page = fixturePage("timeline.json");
    const bar = page.blocks.find((b) => b.type === "halyard-components.bar@1")!;
    bar.props = { ...(bar.props as object), color: "violet" };
    const { app } = await mount(page, undefined, setup);
    expect(app.querySelector(`.hy-tl-bar[data-hy-bar="${bar.id}"]`)!.classList).toContain("hy-color--purple");
  });

  it("zooms in and out within its levels", async () => {
    const { app } = await mount(fixturePage("timeline.json"), undefined, setup);
    const width = (): string => (app.querySelector(".hy-tl-head") as HTMLElement).style.width;
    const before = width();
    const zoomIn = [...app.querySelectorAll<HTMLButtonElement>(".hy-tl-tools button")].find((b) => b.textContent === "Zoom in")!;
    zoomIn.click();
    await settle(app);
    expect(width()).not.toBe(before);
    expect(zoomIn.disabled).toBe(true);
  });

  it("shows the selected bar in the side detail pane", async () => {
    const { app } = await mount(fixturePage("timeline.json"), undefined, setup);
    expect(app.querySelector(".hy-tl-detail")).toBeNull();
    (app.querySelector('[data-hy-bar="B-3"]') as HTMLElement).focus();
    await settle(app);
    expect(app.querySelector('.hy-tl-detail [data-hy-block="B-3"]')).not.toBeNull();
    expect(app.querySelector('.hy-tl-label.hy-selected')!.textContent).toContain("Write guide");
  });

  it("fills start and end from a drag and holds the bar until the outcome", async () => {
    const server = new FakeServer();
    let resolve!: (o: Outcome) => void;
    server.answer = () => new Promise<Outcome>((r) => (resolve = r));
    const { app } = await mount(fixturePage("timeline.json"), server, setup);
    const left = (): string => (app.querySelector('[data-hy-bar="B-2"]') as HTMLElement).style.left;
    const before = left();
    pointer(app.querySelector('[data-hy-bar="B-2"]')!, "pointerdown", 100);
    await settle(app);
    pointer(app.querySelector(".hy-tl-scroll")!, "pointermove", 156);
    await settle(app);
    pointer(app.querySelector('[data-hy-bar="B-2"]')!, "pointerup", 156);
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "reschedule", subject: "B-2", values: { start: "2026-12-06", end: "2026-12-12" } });
    expect(left()).not.toBe(before);
    resolve({ outcome: "refused", refused: [{ code: "conflict", subject: "B-2", detail: "Overlaps a freeze." }] });
    await settle(app);
    expect(left()).toBe(before);
    expect(app.querySelector(".hy-refused")!.textContent).toContain("Overlaps a freeze.");
  });

  it("resizes the end by its grip", async () => {
    const page = fixturePage("timeline.json");
    page.actions!.push({
      id: "resize",
      label: "Resize",
      scope: { level: "gesture", gesture: "drag", target: { type: "halyard-components.bar@1" } },
      touches: ["end"],
      kind: "submit",
      form: [{ name: "start", label: "Start", type: "date" }, { name: "end", label: "End", type: "date" }],
      props: { drag: { axis: "time", mode: "end" } },
    });
    page.classes!["plan"]!.actions!.push("resize");
    const { app, server } = await mount(page, undefined, setup);
    const grip = app.querySelector('[data-hy-bar="B-2"] .hy-tl-grip--end')!;
    expect(app.querySelector('[data-hy-bar="B-2"] .hy-tl-grip--start')).toBeNull();
    pointer(grip, "pointerdown", 100);
    await settle(app);
    pointer(app.querySelector(".hy-tl-scroll")!, "pointermove", 128);
    await settle(app);
    pointer(app.querySelector('[data-hy-bar="B-2"] .hy-tl-grip--end')!, "pointerup", 128);
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "resize", subject: "B-2", values: { start: "2026-12-04", end: "2026-12-11" } });
  });

  it("does not drag a bar whose class lacks the drag action", async () => {
    const { app, server } = await mount(fixturePage("timeline.json"), undefined, setup);
    pointer(app.querySelector('[data-hy-bar="B-1"]')!, "pointerdown", 100);
    await settle(app);
    pointer(app.querySelector(".hy-tl-scroll")!, "pointermove", 200);
    await settle(app);
    pointer(app.querySelector('[data-hy-bar="B-1"]')!, "pointerup", 200);
    await settle(app);
    expect(server.submits).toHaveLength(0);
  });

  it("draws tabs as the tab bar, not as group rows", async () => {
    const page = fixturePage("timeline.json");
    page.markup = [
      { id: "tab:board", kind: "halyard-components.tab@1", label: "Board", at: "B-1" },
      { id: "tab:tl", kind: "halyard-components.tab@1", label: "Tijdlijn", start: "B-1", end: "B-3", props: { open: true } },
      ...(page.markup ?? []).map((m) => ({ ...m, parent: "tab:tl" })),
    ];
    const { app } = await mount(page, undefined, setup);
    expect(app.querySelector('[data-tab="tab:tl"]')).not.toBeNull();
    const labels = [...app.querySelectorAll(".hy-tl-labels .hy-tl-label")].map((l) => l.textContent ?? "");
    expect(labels.some((t) => t.includes("Board") || t.includes("Tijdlijn"))).toBe(false);
    expect(app.querySelectorAll(".hy-tl-bar")).toHaveLength(3);
  });

  it("draws period steps from same-page links and claims them", async () => {
    const page = fixturePage("timeline.json");
    page.path = "/timeline?anchor=2026-12-01";
    page.actions = [
      ...(page.actions ?? []),
      { id: "prev", kind: "open", label: "Previous", scope: { level: "page" }, to: "/timeline?anchor=2026-11-01" },
      { id: "next", kind: "open", label: "Next", scope: { level: "page" }, to: "/timeline?anchor=2027-01-01" },
    ];
    const server = new FakeServer();
    const { app } = await mount(page, server, setup);
    const prev = app.querySelector<HTMLButtonElement>('.hy-tl-period [aria-label="Previous"]')!;
    const next = app.querySelector<HTMLButtonElement>('.hy-tl-period [aria-label="Next"]')!;
    expect(prev.disabled).toBe(false);
    expect(next.disabled).toBe(false);
    expect([...app.querySelectorAll(".hy-act")].some((b) => b.textContent?.trim() === "Previous" && !b.closest(".hy-tl-period"))).toBe(false);
  });

  it("leaves a drilled gantt's All work link in the header", async () => {
    const page = fixturePage("timeline.json");
    page.path = "/timeline?root=P-1&anchor=2026-12-01";
    page.actions = [
      ...(page.actions ?? []),
      { id: "next", kind: "open", label: "Next", scope: { level: "page" }, to: "/timeline?root=P-1&anchor=2027-01-01" },
      { id: "all", kind: "open", label: "All work", scope: { level: "page" }, to: "/timeline" },
    ];
    const claimed = claimedActions(T.timeline, page);
    expect(claimed.has("next")).toBe(true);
    expect(claimed.has("all")).toBe(false);
    const { app } = await mount(page, undefined, setup);
    const outside = [...app.querySelectorAll("button, a")].filter((el) => !el.closest(".hy-tl-period")).map((el) => el.textContent?.trim());
    expect(outside).toContain("All work");
    expect(outside).not.toContain("Next");
  });

  it("claims a link that changes only view or anchor when the page has a period form", () => {
    const page = fixturePage("timeline.json");
    page.path = "/timeline?root=P-1&view=month";
    const step = { id: "wk", kind: "open", label: "Week", scope: { level: "page" }, to: "/timeline?root=P-1&view=week" } as const;
    const other = { id: "up", kind: "open", label: "Up", scope: { level: "page" }, to: "/timeline?view=month" } as const;
    page.actions = [step, other];
    expect(claimedActions(T.timeline, page).has("wk")).toBe(false);
    page.actions = [
      step,
      other,
      { id: "period", kind: "open", label: "Period", scope: { level: "page" }, to: "/timeline", form: [{ name: "view", label: "View", type: "choice", choices: [] }, { name: "anchor", label: "Anchor", type: "date" }] },
    ];
    const claimed = claimedActions(T.timeline, page);
    expect(claimed.has("wk")).toBe(true);
    expect(claimed.has("up")).toBe(false);
  });

  it("marks today on the axis when today is in range", async () => {
    const page = fixturePage("timeline.json");
    const day = (d: number): string => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
    const bar = page.blocks.find((b) => b.id === "B-1")!;
    bar.props = { ...(bar.props as object), start: day(-2), end: day(2) };
    const { app } = await mount(page, undefined, setup);
    expect(app.querySelector(".hy-tl-today")).not.toBeNull();
  });
});
