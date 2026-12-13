import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Action, Page } from "@sourcehaven/halyard";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copiedNotice, copyText, pageAddress } from "../src/copy";
import { T } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

interface Case {
  name: string;
  text: string;
  repeat?: number;
  copied: string | null;
}
const { cases } = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "fixtures", "copy", "text.json"), "utf8")) as { cases: Case[] };

describe("copyText", () => {
  it.each(cases)("$name", ({ text, repeat = 1, copied }) => {
    expect(copyText(text.repeat(repeat))).toBe(copied === null ? null : copied.repeat(repeat));
  });
});

describe("pageAddress", () => {
  const client = (href: string | null) => ({ href: () => href });
  it("is the absolute address of the app's own link, on this site only", () => {
    expect(pageAddress("/item/1", client("#/item/1"))).toBe(new URL("#/item/1", location.href).href);
    expect(pageAddress("/item/1", client("/app/item/1"))).toBe(`${location.origin}/app/item/1`);
    expect(pageAddress("/item/1", client(null))).toBeNull();
    expect(pageAddress("/item/1", client("https://evil.test/item/1"))).toBeNull();
    expect(pageAddress("/item/1", client("javascript:alert(1)"))).toBeNull();
    for (const bad of ["", "item/1", "//evil.test", "/\\evil.test", "/a\nb"]) expect(pageAddress(bad, client("/x")), bad).toBeNull();
  });
});

describe("copiedNotice", () => {
  it("shows the start, the end and the length of a long text", () => {
    expect(copiedNotice("TKT-12")).toBe("Copied: “TKT-12”");
    const s = copiedNotice("a".repeat(300) + " and the end");
    expect(s).toContain("Copied 312 characters");
    expect(s).toContain("and the end");
    expect(s.length).toBeLessThan(160);
  });
});

describe("copy@1", () => {
  const writeText = vi.fn<(s: string) => Promise<void>>();
  let now = 0;
  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    clipboard({ writeText });
    now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    delete (navigator as { clipboard?: unknown }).clipboard;
    delete (document as { execCommand?: unknown }).execCommand;
  });

  function clipboard(value: unknown): void {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value });
  }

  /** Mounts the fixture with one copy action with props, waits out the delay, and returns its button. */
  async function copyButton(props: Record<string, unknown>, opts: { routing?: "hash"; lang?: string } = {}) {
    const page: Page = fixturePage("widgets/overlay-copy.json");
    page.actions = [{ id: "cp", kind: T.copy, label: "Copy it", weight: "main", scope: { level: "page" }, props } as Action];
    const server = new FakeServer();
    if (opts.lang) server.shell.lang = opts.lang;
    const { app } = await mount(page, server, { setup: (a) => opts.routing && (a.routing = opts.routing) });
    now += 1000;
    const find = () => [...app.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes("Copy it"));
    const click = async () => {
      find()!.click();
      await settle(app);
      return app.querySelector(".hy-toasts")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    };
    return { app, server, find, click };
  }

  it("copies the cleaned text inside the click and says what it copied", async () => {
    const { find, click, server } = await copyButton({ text: "TKT-12\n" });
    expect(writeText).not.toHaveBeenCalled();
    find()!.click();
    // Called before anything is awaited, so the browser still sees the user's click.
    expect(writeText.mock.calls).toEqual([["TKT-12"]]);
    expect(await click()).toContain("Copied: “TKT-12”");
    expect(server.submits).toEqual([]);
  });

  it("copies the web address of path, or the text where pages have none", async () => {
    const hash = await copyButton({ path: "/item/TKT-12", text: "TKT-12" }, { routing: "hash" });
    await hash.click();
    const address = writeText.mock.calls[0]![0];
    expect(new URL(address).origin).toBe(location.origin);
    expect(address).toContain("/item/TKT-12");
    document.body.innerHTML = "";
    writeText.mockClear();
    const memory = await copyButton({ path: "/item/TKT-12", text: "TKT-12" });
    await memory.click();
    expect(writeText.mock.calls).toEqual([["TKT-12"]]);
  });

  it("does not offer the action with nothing to copy", async () => {
    expect((await copyButton({})).find()).toBeUndefined();
    expect((await copyButton({ path: "//evil.test" })).find()).toBeUndefined();
    expect((await copyButton({ text: "x".repeat(4097) })).find()).toBeUndefined();
  });

  it("gives the text to copy by hand when the browser refuses, and tries nothing else", async () => {
    writeText.mockRejectedValue(new DOMException("no", "NotAllowedError"));
    const execCommand = vi.fn(() => true);
    Object.assign(document, { execCommand });
    const { click } = await copyButton({ text: "TKT-12" }, { lang: "nl" });
    expect(await click()).toContain("Selecteer deze tekst en kopieer die zelf: TKT-12");
    expect(execCommand).not.toHaveBeenCalled();
  });

  it("uses the copy command, as plain text, where there is no clipboard API", async () => {
    clipboard(undefined);
    const set = vi.fn();
    Object.assign(document, {
      execCommand: () => {
        const e = new Event("copy", { bubbles: true, cancelable: true });
        Object.defineProperty(e, "clipboardData", { value: { setData: set } });
        document.dispatchEvent(e);
        return true;
      },
    });
    const { click } = await copyButton({ text: "TKT-12" }, { lang: "nl" });
    expect(await click()).toContain("Gekopieerd: “TKT-12”");
    expect(set.mock.calls).toEqual([["text/plain", "TKT-12"]]);
    // Nothing answers the command: nothing was copied.
    Object.assign(document, { execCommand: () => true });
    expect(await click()).toContain("kopieer die zelf: TKT-12");
  });
});
