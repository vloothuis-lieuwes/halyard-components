import type { Block, Outcome } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { registerTimeline } from "../src/timeline";
import { barMarkers, barPlan, MAX_MARKERS, T } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle, type MountOptions } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const setup: MountOptions = { setup: (app) => registerTimeline(app.renderers) };
const DAY_W = 28;

function bar(props: Record<string, unknown>): Block {
  return { id: "b", type: T.record, label: "Build", props: { span: { start: "2026-12-04", end: "2026-12-10" }, ...props } };
}

function pointer(el: Element, type: string, clientX: number): void {
  el.dispatchEvent(new PointerEvent(type, { clientX, pointerId: 1, bubbles: true, cancelable: true, button: 0 }));
}

/** The timeline fixture with a plan and markers on B-2 (Dec 4 to 10). */
function planPage(plan: unknown, markers: unknown[]) {
  const page = fixturePage("timeline.json");
  const b = page.blocks.find((x) => x.id === "B-2")!;
  b.props = { ...(b.props as object), plan, markers };
  return page;
}

const px = (el: Element | null, prop: "left" | "width"): number => parseFloat((el as HTMLElement).style[prop]);

describe("bar plan and markers", () => {
  it("reads a plan of the same kind as the span, and ignores its progress", () => {
    expect(barPlan(bar({ plan: { start: "2026-12-04", end: "2026-12-08", progress: 9 } }))).toMatchObject({ start: "2026-12-04", end: "2026-12-08", dateOnly: true });
    expect(barPlan(bar({}))).toBeNull();
    expect(barPlan(bar({ plan: { start: "2026-12-08", end: "2026-12-04" } }))).toBeNull();
    expect(barPlan(bar({ plan: { start: "2026-02-30", end: "2026-03-04" } }))).toBeNull();
    expect(barPlan(bar({ plan: { start: "2026-12-04T09:00:00Z", end: "2026-12-04T17:00:00Z" } }))).toBeNull();
    expect(barPlan({ id: "r", type: T.record, label: "R", props: { plan: { start: "2026-12-04", end: "2026-12-08" } } })).toBeNull();
  });

  it("places markers at the end of their day, drops bad dates and keeps the first 20", () => {
    const ms = barMarkers(
      bar({
        markers: [
          { at: "2026-12-09", label: "Commit", tone: "info" },
          { at: "2026-12-09T15:30:00Z", label: "Demo" },
          { at: "javascript:alert(1)", label: "Bad" },
          { at: "2026-13-01", label: "Bad month" },
        ],
      }),
    );
    expect(ms.map((m) => m.label)).toEqual(["Commit", "Demo"]);
    expect(ms[0]!.ms).toBe(Date.parse("2026-12-10T00:00:00Z"));
    expect(ms[1]!.ms).toBe(Date.parse("2026-12-09T15:30:00Z"));
    const many = Array.from({ length: 30 }, (_, i) => ({ at: `2026-12-${String((i % 28) + 1).padStart(2, "0")}` }));
    expect(barMarkers(bar({ markers: many }))).toHaveLength(MAX_MARKERS);
  });

  it("draws the plan behind the bar, the overrun inside it and a flag per marker", async () => {
    const { app } = await mount(planPage({ start: "2026-12-04", end: "2026-12-08" }, [{ at: "2026-12-09", label: "Commit", tone: "info" }]), undefined, setup);
    const barEl = app.querySelector('[data-hy-bar="B-2"]')!;
    const plan = app.querySelector('[data-hy-plan="B-2"]');
    expect(px(plan, "left")).toBe(px(barEl, "left"));
    expect(px(plan, "width")).toBe(5 * DAY_W);
    const over = barEl.querySelectorAll(".hy-tl-overrun");
    expect(over).toHaveLength(1);
    expect(over[0]!.classList).toContain("hy-tl-overrun--end");
    expect(px(over[0]!, "left")).toBe(5 * DAY_W);
    expect(px(over[0]!, "width")).toBe(2 * DAY_W);
    const flag = app.querySelector('[data-hy-marker="B-2"]')!;
    expect(flag.getAttribute("aria-label")).toBe("Commit: 2026-12-09");
    expect(flag.classList).toContain("hy-tone--info");
    expect(flag.querySelector(".hy-tone-icon.hyc-t-info")).not.toBeNull();
    expect(px(flag, "left")).toBe(px(barEl, "left") + 6 * DAY_W);
    const tip = barEl.getAttribute("title")!;
    expect(tip).toContain("Planned: 2026-12-04 to 2026-12-08");
    expect(tip).toContain("Ends 2 days after the plan");
    expect(tip).toContain("Commit: 2026-12-09");
  });

  it("marks overrun before the plan's start", async () => {
    const { app } = await mount(planPage({ start: "2026-12-06", end: "2026-12-12" }, []), undefined, setup);
    const over = app.querySelectorAll('[data-hy-bar="B-2"] .hy-tl-overrun');
    expect(over).toHaveLength(1);
    expect(over[0]!.classList).toContain("hy-tl-overrun--start");
    expect(px(over[0]!, "width")).toBe(2 * DAY_W);
    expect(app.querySelector('[data-hy-bar="B-2"]')!.getAttribute("title")).toContain("Starts 2 days before the plan");
  });

  it("draws no plan or marker for bad values, and the label as plain text", async () => {
    const { app } = await mount(
      planPage({ start: "2026-12-04T09:00:00Z", end: "2026-12-08T09:00:00Z" }, [
        { at: "<img src=x onerror=alert(1)>", label: "Bad" },
        { at: "2026-12-09", label: "<img src=x onerror=alert(1)>" },
      ]),
      undefined,
      setup,
    );
    expect(app.querySelector("[data-hy-plan]")).toBeNull();
    expect(app.querySelectorAll(".hy-tl-overrun")).toHaveLength(0);
    const flags = app.querySelectorAll("[data-hy-marker]");
    expect(flags).toHaveLength(1);
    expect(flags[0]!.getAttribute("title")).toBe("<img src=x onerror=alert(1)>: 2026-12-09");
    expect(app.querySelector(".hy-timeline img")).toBeNull();
  });

  it("widens the axis to show a plan and markers outside the bars", async () => {
    const base = await mount(fixturePage("timeline.json"), undefined, setup);
    const before = px(base.app.querySelector(".hy-tl-head"), "width");
    document.body.innerHTML = "";
    const { app } = await mount(planPage({ start: "2026-12-04", end: "2026-12-20" }, [{ at: "2026-12-28" }]), undefined, setup);
    expect(px(app.querySelector(".hy-tl-head"), "width")).toBeGreaterThan(before);
    expect(app.querySelector("[data-hy-marker]")!.getAttribute("title")).toBe("Marker: 2026-12-28");
  });

  it("keeps the plan in place during a drag and submits only start and end", async () => {
    const server = new FakeServer();
    let resolve!: (o: Outcome) => void;
    server.answer = () => new Promise<Outcome>((r) => (resolve = r));
    const { app } = await mount(planPage({ start: "2026-12-04", end: "2026-12-10" }, [{ at: "2026-12-10" }]), server, setup);
    const plan = (): number => px(app.querySelector('[data-hy-plan="B-2"]'), "left");
    const flag = (): number => px(app.querySelector('[data-hy-marker="B-2"]'), "left");
    const p0 = plan();
    const f0 = flag();
    pointer(app.querySelector('[data-hy-bar="B-2"]')!, "pointerdown", 100);
    await settle(app);
    pointer(app.querySelector(".hy-tl-scroll")!, "pointermove", 156);
    await settle(app);
    expect(plan()).toBe(p0);
    expect(app.querySelectorAll('[data-hy-bar="B-2"] .hy-tl-overrun--end')).toHaveLength(1);
    pointer(app.querySelector('[data-hy-bar="B-2"]')!, "pointerup", 156);
    await settle(app);
    expect(server.submits[0]).toMatchObject({ subject: "B-2", values: { start: "2026-12-06", end: "2026-12-12" } });
    expect(Object.keys(server.submits[0]!.values ?? {})).toEqual(["start", "end"]);
    expect(plan()).toBe(p0);
    expect(flag()).toBe(f0);
    resolve({ outcome: "refused", refused: [{ code: "conflict", subject: "B-2", detail: "No." }] });
    await settle(app);
  });
});
