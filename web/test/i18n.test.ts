import { setLocale, localeOf } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it } from "vitest";
import { fieldText, formatAt } from "../src/format";
import { t, textLang } from "../src/i18n";
import { fixturePage } from "./fixtures";
import { FakeServer, mount } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
  setLocale(localeOf(null));
});

const text = (el: Element | null | undefined): string => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

const dutch = (): FakeServer => {
  const server = new FakeServer();
  server.shell = { ...server.shell, lang: "nl-NL", timeZone: "Europe/Amsterdam" };
  return server;
};

describe("own texts follow the shell's lang", () => {
  it("picks the exact tag, then the first subtag, then English", () => {
    setLocale(localeOf({ lang: "nl" }));
    expect(textLang()).toBe("nl");
    setLocale(localeOf({ lang: "NL-be" }));
    expect(textLang()).toBe("nl");
    expect(t("moveSelectedTo", 3)).toBe("3 gekozen verplaatsen naar");
    setLocale(localeOf({ lang: "de-DE" }));
    expect(textLang()).toBe("en");
    expect(t("moveSelectedTo", 3)).toBe("Move 3 selected to");
    setLocale(localeOf({}));
    expect(t("title")).toBe("Title");
  });

  it("draws a table in Dutch, leaving server text as sent", async () => {
    const { app } = await mount(fixturePage("table.json"), dutch());
    expect([...app.querySelectorAll("thead th")].map(text)).toEqual(["Titel", "Status", "Priority", "Effort", "Acties"]);
  });

  it("draws a timeline's own controls in Dutch", async () => {
    const { app } = await mount(fixturePage("timeline.json"), dutch());
    const zoom = app.querySelector(".hy-tl-zoom")!;
    expect(zoom.getAttribute("aria-label")).toBe("Zoomen");
    expect([...zoom.querySelectorAll("button")].map(text)).toEqual(["Uitzoomen", "Inzoomen"]);
  });

  it("draws the theme switch in Dutch", async () => {
    const { app } = await mount(fixturePage("table.json"), dutch(), {
      setup: (a) => {
        a.footer = () => document.createElement("hyc-theme-switch");
      },
    });
    const sw = app.querySelector(".hy-theme")!;
    expect(sw.getAttribute("aria-label")).toBe("Thema");
    expect([...sw.querySelectorAll("button")].map(text)).toEqual(["Systeem", "Licht", "Donker"]);
  });

  it("formats instants in the shell's time zone and language", () => {
    setLocale(localeOf({ lang: "nl", timeZone: "Asia/Tokyo" }));
    const f = { value: "server text", kind: "instant", raw: "2026-12-05T23:30:00Z" };
    expect(fieldText(f)).toBe(new Intl.DateTimeFormat("nl", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(Date.parse(f.raw)));
    expect(fieldText(f)).toContain("08:30");
    // 23:30 UTC on 5 December is 08:30 on 6 December in Tokyo: the same day as now.
    expect(formatAt("2026-12-05T23:30:00Z", new Date("2026-12-06T02:00:00Z"))).toBe("08:30");
  });
});
