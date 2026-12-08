import { localeOf, setLocale } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dayAt, instantAt, minutesAt, timeLabel, toEvent } from "../src/calendar";
import { registerCalendar, timedPlace } from "../src/calendar-view";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle, type MountOptions } from "./harness";

const AMS = "Europe/Amsterdam";
const zone = process.env.TZ;

afterEach(() => {
  document.body.innerHTML = "";
  setLocale(localeOf(null));
  vi.useRealTimers();
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const setup: MountOptions = { setup: (app) => registerCalendar(app.renderers) };
const utc = (s: string): number => Date.parse(s);

describe("calendar days and hours in the app's time zone", () => {
  it("puts an instant on its day and minute in the zone", () => {
    const late = utc("2026-12-05T23:30:00Z");
    expect(dayAt(late, AMS)).toBe("2026-12-06");
    expect(dayAt(late, "UTC")).toBe("2026-12-05");
    expect(dayAt(late, "America/New_York")).toBe("2026-12-05");
    expect(minutesAt(late, AMS)).toBe(30);
    expect(minutesAt(late, "America/New_York")).toBe(18 * 60 + 30);
    expect(timeLabel(late, AMS)).toMatch(/00:30|12:30/);
  });

  it("falls back to the device's zone when none is set", () => {
    const late = utc("2026-12-05T23:30:00Z");
    process.env.TZ = "Asia/Tokyo";
    expect(dayAt(late, undefined)).toBe("2026-12-06");
    process.env.TZ = "UTC";
    expect(dayAt(late, undefined)).toBe("2026-12-05");
    expect(dayAt(late)).toBe("2026-12-05");
  });

  it("finds wall-clock instants across Amsterdam's DST changes", () => {
    // Last Sunday of October 2026: 03:00 CEST becomes 02:00 CET at 01:00Z.
    expect(instantAt("2026-10-25", 0, AMS)).toBe(utc("2026-10-24T22:00:00Z"));
    expect(instantAt("2026-10-26", 0, AMS)).toBe(utc("2026-10-25T23:00:00Z"));
    expect(instantAt("2026-10-25", 150, AMS)).toBe(utc("2026-10-25T00:30:00Z"));
    expect(instantAt("2026-10-25", 180, AMS)).toBe(utc("2026-10-25T02:00:00Z"));
    // Last Sunday of March 2027: 02:00 CET becomes 03:00 CEST at 01:00Z; 02:30 does not exist.
    expect(instantAt("2027-03-28", 0, AMS)).toBe(utc("2027-03-27T23:00:00Z"));
    expect(instantAt("2027-03-29", 0, AMS)).toBe(utc("2027-03-28T22:00:00Z"));
    expect(instantAt("2027-03-28", 150, AMS)).toBe(utc("2027-03-28T01:30:00Z"));
    expect(instantAt("2027-03-28", 180, AMS)).toBe(utc("2027-03-28T01:00:00Z"));
  });

  it("spreads an event over the days it crosses in the zone", () => {
    const start = "2026-12-05T22:30:00Z";
    const end = "2026-12-05T23:45:00Z";
    expect(toEvent("e", start, end, AMS)).toMatchObject({ first: "2026-12-05", last: "2026-12-06" });
    expect(toEvent("e", start, end, "UTC")).toMatchObject({ first: "2026-12-05", last: "2026-12-05" });
    expect(toEvent("e", start, end, "Asia/Tokyo")).toMatchObject({ first: "2026-12-06", last: "2026-12-06" });
    // An end at midnight does not reach the next day.
    expect(toEvent("e", "2026-12-05T22:00:00Z", "2026-12-05T23:00:00Z", AMS)).toMatchObject({ first: "2026-12-05", last: "2026-12-05" });
  });

  it("places timed events by the zone's wall clock, also on DST days", () => {
    setLocale(localeOf({ timeZone: AMS }));
    const ev = (s: string, e: string) => toEvent("e", s, e)!;
    const h = 44;
    const cross = ev("2026-12-05T22:30:00Z", "2026-12-05T23:45:00Z");
    expect(timedPlace(cross, "2026-12-05")).toEqual({ top: 23.5 * h, height: 0.5 * h });
    expect(timedPlace(cross, "2026-12-06")).toEqual({ top: 0, height: 0.75 * h });
    // After fall back: 02:00 to 04:00 CET.
    expect(timedPlace(ev("2026-10-25T01:00:00Z", "2026-10-25T03:00:00Z"), "2026-10-25")).toEqual({ top: 2 * h, height: 2 * h });
    // 02:30 CEST to 02:15 CET, in the repeated hour: 45 minutes from 02:30.
    expect(timedPlace(ev("2026-10-25T00:30:00Z", "2026-10-25T01:15:00Z"), "2026-10-25")).toEqual({ top: 2.5 * h, height: 0.75 * h });
    // 23:00 CET to 00:30: cut at the end of the 25-hour day.
    expect(timedPlace(ev("2026-10-25T22:00:00Z", "2026-10-25T23:30:00Z"), "2026-10-25")).toEqual({ top: 23 * h, height: h });
    // Spring forward: 01:30 CET to 04:00 CEST.
    expect(timedPlace(ev("2027-03-28T00:30:00Z", "2027-03-28T02:00:00Z"), "2027-03-28")).toEqual({ top: 1.5 * h, height: 2.5 * h });
  });
});

const zoned = (timeZone?: string): FakeServer => {
  const server = new FakeServer();
  if (timeZone) server.shell = { ...server.shell, timeZone };
  return server;
};

const lateEvent = (view: string, anchor: string) => {
  const page = fixturePage("calendar.json");
  page.props = { view, anchor };
  page.blocks.push({ id: "LATE", type: "halyard-components.record@1", label: "Late call", props: { span: { start: "2026-12-05T22:30:00Z", end: "2026-12-05T23:45:00Z" } } });
  return page;
};

describe("calendar lens in the shell's time zone", () => {
  it("draws an event that crosses midnight on both days in the shell's zone", async () => {
    process.env.TZ = "America/New_York";
    const { app } = await mount(lateEvent("month", "2026-12-01"), zoned(AMS), setup);
    expect(app.querySelector('[data-day="2026-12-05"] [data-hy-block="LATE"]')).not.toBeNull();
    expect(app.querySelector('[data-day="2026-12-06"] [data-hy-block="LATE"]')).not.toBeNull();
  });

  it("uses the device's zone when the shell has none", async () => {
    process.env.TZ = "Asia/Tokyo";
    const { app } = await mount(lateEvent("month", "2026-12-01"), zoned(), setup);
    expect(app.querySelector('[data-day="2026-12-05"] [data-hy-block="LATE"]')).toBeNull();
    expect(app.querySelector('[data-day="2026-12-06"] [data-hy-block="LATE"]')).not.toBeNull();
  });

  it("marks today and places hours in the shell's zone", async () => {
    process.env.TZ = "America/New_York";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T23:30:00Z"));
    const { app } = await mount(lateEvent("week", "2026-12-03"), zoned(AMS), setup);
    expect(app.querySelector(".hy-cal-daycol.hy-cal-today")!.getAttribute("data-day")).toBe("2026-12-06");
    const sat = app.querySelector<HTMLElement>('.hy-cal-daycol[data-day="2026-12-05"] [data-hy-block="LATE"]')!;
    const sun = app.querySelector<HTMLElement>('.hy-cal-daycol[data-day="2026-12-06"] [data-hy-block="LATE"]')!;
    expect(sat.style.top).toBe(`${23.5 * 44}px`);
    expect(sun.style.top).toBe("0px");
    expect(sat.querySelector(".hy-cal-time")!.textContent).toMatch(/23:30|11:30/);
  });

  it("keeps the wall-clock time when an event is dragged across a DST change", async () => {
    process.env.TZ = "UTC";
    const page = fixturePage("calendar.json");
    page.props = { view: "month", anchor: "2026-10-01" };
    page.blocks.push({ id: "SAT", type: "halyard-components.record@1", label: "Standup", props: { span: { start: "2026-10-24T09:00:00+02:00", end: "2026-10-24T09:15:00+02:00" } }, class: "plan", v: { start: "d1", end: "d1" } } as never);
    const { app, server } = await mount(page, zoned(AMS), setup);
    const ev = app.querySelector('[data-day="2026-10-24"] [data-hy-block="SAT"]')!;
    const fire = (el: Element, type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { clientY: 0, dataTransfer: { setData() {}, effectAllowed: "" } });
      el.dispatchEvent(e);
    };
    fire(ev, "dragstart");
    const target = app.querySelector('[data-day="2026-10-25"]')!;
    fire(target, "dragover");
    fire(target, "drop");
    await settle(app);
    // 09:00 CET on Sunday, written in the span's own offset.
    expect(server.submits[0]).toMatchObject({ subject: "SAT", values: { start: "2026-10-25T10:00:00+02:00", end: "2026-10-25T10:15:00+02:00" } });
    expect(Date.parse(String(server.submits[0]!.values!.start))).toBe(utc("2026-10-25T08:00:00Z"));
  });
});
