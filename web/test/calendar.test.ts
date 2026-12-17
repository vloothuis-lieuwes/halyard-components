import { afterEach, describe, expect, it } from "vitest";
import { T } from "../src/vocab";
import { registerCalendar } from "../src/calendar-view";
import { addForm, fixturePage } from "./fixtures";
import { clickText, mount, settle, type MountOptions } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const setup: MountOptions = { setup: (app) => registerCalendar(app.renderers) };

function drag(el: Element, type: string, clientY = 0): void {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { clientY, dataTransfer: { setData() {}, effectAllowed: "" } });
  el.dispatchEvent(e);
}

describe("halyard-components.calendar@1", () => {
  it("keeps undated entries and their actions in the active tab", async () => {
    const page = fixturePage("calendar.json");
    page.blocks.push({ id: "note", type: T.entry, label: "Unscheduled" });
    page.markup!.push(
      { id: "plan", kind: T.tab, label: "Plan", start: "SPR-8", end: "HOL-1", props: { open: true } },
      { id: "other", kind: T.tab, label: "Other", start: "note", end: "note" },
    );
    page.actions!.push({ id: "details", kind: "open", label: "Details", scope: { level: "block", target: "note" }, to: "/details" });
    const { app, server } = await mount(page, undefined, setup);
    expect(app.textContent).toContain("Release 4.2");
    expect(app.textContent).not.toContain("Unscheduled");
    app.querySelector<HTMLElement>('[data-tab="other"]')!.click();
    await settle(app);
    expect(app.textContent).not.toContain("Release 4.2");
    expect(app.textContent).toContain("Unscheduled");
    app.querySelector<HTMLElement>('[data-action="details"]')!.click();
    await settle(app);
    expect(server.fetched).toContain("/details");
  });

  it("draws events on their days and claims the period controls", async () => {
    const { app } = await mount(fixturePage("calendar.json"), undefined, setup);
    expect(app.querySelector(".hy-lens--calendar .hy-calendar")!.getAttribute("data-view")).toBe("month");
    expect(app.querySelector(".hy-cal-title")!.textContent).toContain("2026");
    expect(app.querySelector('[data-day="2026-12-10"]')!.textContent).toContain("Release 4.2");
    expect(app.querySelector('[data-day="2026-12-05"]')!.textContent).toContain("Sprint 8");
    const outside = [...app.querySelectorAll("button, a")].filter((el) => !el.closest(".hy-calendar")).map((el) => el.textContent?.trim());
    expect(outside).not.toContain("Previous");
    expect(outside).not.toContain("Next");
    expect(app.querySelector(".hy-segmented")!.textContent).toContain("Week");
  });

  it("opens other views through the query form and Next through the server's action", async () => {
    const { app, server } = await mount(fixturePage("calendar.json"), undefined, setup);
    clickText(app, ".hy-segmented button", "Week");
    await settle(app);
    expect(server.fetched).toContain("/s/eng/calendar?view=week&anchor=2026-12-01");
    const { app: app2, server: server2 } = await mount(fixturePage("calendar.json"), undefined, setup);
    (app2.querySelector('[aria-label="Next"]') as HTMLButtonElement).click();
    await settle(app2);
    expect(server2.fetched).toContain("/s/eng/calendar?view=month&anchor=2027-01-01");
  });

  it("draws a multichoice query form as source chips, toggled in place", async () => {
    const page = fixturePage("calendar.json");
    addForm(page, "sources", "Sources", { id: "sources", kind: "open", label: "Sources", to: "/s/eng/calendar" }, [
      { name: "hide", label: "Hide sources", input: "multichoice", values: ["b"], choices: [{ value: "a", label: "Audit" }, { value: "b", label: "Cert" }] },
    ]);
    const { app, server } = await mount(page, undefined, setup);
    expect(app.querySelector(".hy-filters")).toBeNull();
    const chips = [...app.querySelectorAll<HTMLButtonElement>(".hy-cal-source")];
    expect(chips.map((c) => [c.textContent!.trim(), c.getAttribute("aria-pressed")])).toEqual([["Audit", "true"], ["Cert", "false"]]);
    expect(chips[0]!.className).toMatch(/hy-slotted hyc-s1\b/);
    chips[0]!.click();
    await settle(app);
    expect(server.fetched.at(-1)).toBe("/s/eng/calendar?hide=a&hide=b");
  });

  it("colours source chips from the action's choiceColors, ignoring a malformed prop", async () => {
    const withProps = (props: unknown) => {
      const page = fixturePage("calendar.json");
      addForm(page, "sources", "Sources", { id: "sources", kind: "open", label: "Sources", to: "/s/eng/calendar", props } as never, [
        { name: "hide", label: "Hide sources", input: "multichoice", values: [], choices: [{ value: "0", label: "Audit" }, { value: "1", label: "Cert" }] },
      ]);
      return page;
    };
    const classes = async (props: unknown) => {
      const { app } = await mount(withProps(props), undefined, setup);
      return [...app.querySelectorAll(".hy-cal-source")].map((c) => c.className);
    };
    const sent = await classes({ choiceColors: { hide: { "0": { slot: 5, of: 6 }, "1": { slot: 13, of: 6 } } } });
    const fallback = await classes(undefined);
    expect(sent[0]).toMatch(/\bhyc-s5\b/);
    // Out of range: slot 0, the neutral grey.
    expect(sent[1]).toMatch(/\bhyc-s0\b/);
    // Without swatches, source i takes slot i + 1.
    expect(fallback[0]).toMatch(/\bhyc-s1\b/);
    expect(fallback[1]).toMatch(/\bhyc-s2\b/);
    expect(await classes({ choiceColors: { hide: { "0": "blue" } } })).toEqual(fallback);
    expect(await classes({ choiceColors: ["x"] })).toEqual(fallback);
    expect(await classes({ choiceColors: { other: { "0": { slot: 5, of: 6 } } } })).toEqual(fallback);
  });

  it("reschedules by dragging an event to another day", async () => {
    const { app, server } = await mount(fixturePage("calendar.json"), undefined, setup);
    const ev = app.querySelector('[data-day="2026-12-10"] [data-hy-block="REL-4"]')!;
    expect(ev.getAttribute("draggable")).toBe("true");
    drag(ev, "dragstart");
    const target = app.querySelector('[data-day="2026-12-12"]')!;
    drag(target, "dragover");
    drag(target, "drop");
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "reschedule", subject: "REL-4", values: { start: "2026-12-12", end: "2026-12-12" } });
  });

  it("moves a timed event to a time in week view, snapped to 15 minutes", async () => {
    const page = fixturePage("calendar.json");
    page.props = { view: "week", anchor: "2026-12-14" };
    const { app, server } = await mount(page, undefined, setup);
    const ev = app.querySelector('.hy-cal-daycol [data-hy-block="MTG-31"]')!;
    const day = ev.closest(".hy-cal-daycol")!.getAttribute("data-day")!;
    const start = new Date("2026-12-14T09:30:00+01:00");
    const was = start.getHours() * 60 + start.getMinutes();
    drag(ev, "dragstart", 0);
    const col = app.querySelector(`.hy-cal-daycol[data-day="${day}"]`)!;
    // 2 hours and 7 minutes later: snaps to 2 hours and 0 minutes.
    const y = ((was + 127) / 60) * 44;
    drag(col, "dragover", y);
    drag(col, "drop", y);
    await settle(app);
    expect(server.submits[0]).toMatchObject({ action: "reschedule", subject: "MTG-31", values: { start: "2026-12-14T11:30:00+01:00", end: "2026-12-14T12:30:00+01:00" } });
  });

  it("shows three events a day and opens the rest with +N more", async () => {
    const page = fixturePage("calendar.json");
    for (let i = 0; i < 3; i++) {
      page.blocks.push({ id: `X-${i}`, type: "halyard-components.record@1", label: `Extra ${i}`, props: { span: { start: "2026-12-10", end: "2026-12-10" } } });
    }
    const { app } = await mount(page, undefined, setup);
    const cell = (): Element => app.querySelector('[data-day="2026-12-10"]')!;
    expect(cell().querySelectorAll(".hy-cal-event")).toHaveLength(3);
    clickText(cell(), ".hy-cal-more", "+2 more");
    await settle(app);
    expect(cell().querySelectorAll(".hy-cal-event")).toHaveLength(5);
    expect(cell().querySelector(".hy-cal-more")).toBeNull();
  });

  it("shows coloured fields as tags and other fields as lines", async () => {
    const page = fixturePage("calendar.json");
    const b = page.blocks.find((x) => x.id === "REL-4")!;
    b.props = {
      ...(b.props as object),
      fields: [{ field: "kind", label: "Kind", value: "Chore" }, { field: "feature", label: "Feature", value: "REST API" }],
    };
    b.decor = [{ name: T.looks, props: { looks: [{ key: "kind", color: { slot: 6, of: 8 } }] } }];
    const { app } = await mount(page, undefined, setup);
    const ev = app.querySelector('[data-day="2026-12-10"] [data-hy-block="REL-4"]')!;
    expect(ev.querySelector(".hy-tag.hyc-s6")!.textContent).toBe("Chore");
    expect(ev.querySelector(".hy-cal-event-field")!.textContent!.replace(/\s+/g, " ").trim()).toBe("Feature: REST API");
  });
});
