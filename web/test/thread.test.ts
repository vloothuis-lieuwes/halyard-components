import type { Outcome } from "@sourcehaven/halyard";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setEditorFactory, type EditorFactory } from "../src/mdeditor";
import { registerThread } from "../src/thread";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle, type MountOptions } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

// The composer's editor does not load here, so it stays a textarea; the last test gives it a fake editor.
const noEditor: EditorFactory = () => Promise.reject(new Error("no editor"));
let restore: EditorFactory;
beforeAll(() => void (restore = setEditorFactory(noEditor)));
afterAll(() => void setEditorFactory(restore));

const opts: MountOptions = { setup: (app) => registerThread(app.renderers) };
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

function type(area: HTMLTextAreaElement, value: string): void {
  area.value = value;
  area.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("halyard-components.thread@1", () => {
  it("draws messages in page order with group headings and every outline title", async () => {
    const { app } = await mount(fixturePage("thread.json"), new FakeServer(), opts);
    expect(app.querySelector(".hy-lens--thread .hy-thread .hy-thread-scroll")).not.toBeNull();
    expect([...app.querySelectorAll(".hy-message")].map((m) => m.getAttribute("data-hy-block"))).toEqual(["c1", "c2", "c3", "c4"]);
    expect([...app.querySelectorAll(".hy-message-author")].map(text)).toEqual(["Ann de Vries", "Bas Kok", "Triage bot", "Ann de Vries"]);
    expect([...app.querySelectorAll(".hy-thread-group")].map((g) => g.getAttribute("data-hy-markup"))).toEqual(["d:2026-12-02", "d:2026-12-03"]);
    expect(text(app.querySelector('.hy-thread-group[data-hy-markup="d:2026-12-02"] .hy-mtitle'))).toBe("2 December 2026");
  });

  it("falls back to the list for a row in a thread", async () => {
    const { app } = await mount(fixturePage("thread-row.json"), new FakeServer(), opts);
    expect(app.querySelector(".hy-thread")).toBeNull();
    expect(text(app)).toContain("Session refresh");
  });

  it("draws Markdown, the edited mark, reactions and the message menu", async () => {
    const { app } = await mount(fixturePage("thread.json"), new FakeServer(), opts);
    const c1 = app.querySelector('.hy-message[data-hy-block="c1"]')!;
    expect(text(c1.querySelector(".hy-markdown strong"))).toBe("expires");
    expect(c1.querySelector(".hy-message-text")).toBeNull();
    expect(text(c1.querySelector(".hy-avatar"))).toBe("AV");
    expect(c1.querySelector("time.hy-message-at")?.getAttribute("datetime")).toBe("2026-12-02T10:14:00+01:00");
    const r = c1.querySelector(".hy-reaction")!;
    expect(r.classList).toContain("hy-reaction--mine");
    expect(r.getAttribute("aria-label")).toBe("+1 2, yours");
    const c2 = app.querySelector('.hy-message[data-hy-block="c2"]')!;
    expect(text(c2.querySelector(".hy-message-text"))).toBe("Reproduced. The refresh token is dropped.");
    expect(c2.querySelector(".hy-message-edited")).not.toBeNull();
    expect(app.querySelector('.hy-message[data-hy-block="c3"]')!.classList).toContain("hy-tone--danger");
    expect(app.querySelector('.hy-message[data-hy-block="c3"] .hy-tone-icon')!.getAttribute("aria-label")).toBe("Danger");
    // Only c2 has the class that allows edit and delete; a message without actions has no menu.
    expect([...c2.querySelectorAll(".hy-menu [data-action]")].map((e) => e.getAttribute("data-action"))).toEqual(["edit", "delete"]);
    expect(c2.querySelector("summary.hy-menu-button")?.getAttribute("aria-label")).toBe("Message actions");
    expect(c1.querySelector(".hy-menu")).toBeNull();
    // An autolink is an external link that asks first.
    expect(app.querySelector('.hy-message[data-hy-block="c4"] .hy-md-link--external')?.getAttribute("data-href")).toBe("https://example.org/issues/77");
  });

  it("runs a message action from its menu and closes the menu", async () => {
    const server = new FakeServer();
    const { app } = await mount(fixturePage("thread.json"), server, opts);
    const menu = app.querySelector<HTMLDetailsElement>('.hy-message[data-hy-block="c2"] details.hy-menu')!;
    menu.setAttribute("open", "");
    menu.querySelector<HTMLButtonElement>('[data-action="delete"]')!.click();
    await settle(app);
    expect(menu.hasAttribute("open")).toBe(false);
    expect(server.submits.map((s) => [s.action, s.subject])).toEqual([["delete", "c2"]]);
  });

  it("selects a message on focus", async () => {
    const { app } = await mount(fixturePage("thread.json"), new FakeServer(), opts);
    app.querySelector<HTMLElement>('.hy-message[data-hy-block="c3"]')!.focus();
    await settle(app);
    expect(app.querySelector('.hy-message[data-hy-block="c3"]')!.classList).toContain("hy-selected");
  });

  it("draws the composer form and sends it, clearing only on a stored outcome", async () => {
    const server = new FakeServer();
    const { app } = await mount(fixturePage("thread.json"), server, opts);
    expect(app.querySelector(".hy-header .hy-menu")?.textContent ?? "").not.toContain("Comment");
    const form = app.querySelector<HTMLFormElement>("form.hy-composer")!;
    expect(form.getAttribute("data-action")).toBe("comment");
    const area = form.querySelector("textarea")!;
    const send = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
    expect(send.disabled).toBe(true);
    type(area, "Looks good");
    await settle(app);
    expect(send.disabled).toBe(false);
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await settle(app);
    expect(server.submits).toHaveLength(1);
    expect(server.submits[0]!.action).toBe("comment");
    // A form action's subject is its form (core 6.5).
    expect(server.submits[0]!.subject).toBe("form:comment");
    expect(server.submits[0]!.values).toEqual({ text: "Looks good" });
    expect(app.querySelector<HTMLTextAreaElement>(".hy-composer textarea")!.value).toBe("");
  });

  it("keeps the text when the submit is refused, and across a redraw", async () => {
    const server = new FakeServer();
    server.answer = async (): Promise<Outcome> => ({ outcome: "refused", refused: [{ code: "too_short", detail: "Too short." }] });
    const { app } = await mount(fixturePage("thread.json"), server, opts);
    const area = app.querySelector<HTMLTextAreaElement>(".hy-composer textarea")!;
    type(area, "x");
    app.requestUpdate();
    await settle(app);
    expect(app.querySelector<HTMLTextAreaElement>(".hy-composer textarea")!.value).toBe("x");
    area.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
    await settle(app);
    expect(server.submits).toHaveLength(1);
    expect(app.querySelector<HTMLTextAreaElement>(".hy-composer textarea")!.value).toBe("x");
  });

  it("sends with cmd-Enter but not with a plain Enter", async () => {
    const server = new FakeServer();
    const { app } = await mount(fixturePage("thread.json"), server, opts);
    const area = app.querySelector<HTMLTextAreaElement>(".hy-composer textarea")!;
    type(area, "Hi");
    area.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await settle(app);
    expect(server.submits).toHaveLength(0);
    area.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true, cancelable: true }));
    await settle(app);
    expect(server.submits.map((s) => s.values)).toEqual([{ text: "Hi" }]);
  });

  it("opens at the end and follows new content only when the user was at the end", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    const { app } = await mount(fixturePage("thread.json"), new FakeServer(), opts);
    const box = app.querySelector<HTMLElement>(".hy-thread-scroll")!;
    expect(box.scrollTop).toBe(900);
    box.scrollTop = 100;
    box.dispatchEvent(new Event("scroll"));
    app.requestUpdate();
    await settle(app);
    expect(box.scrollTop).toBe(100);
    // Sending pins the end again.
    const area = app.querySelector<HTMLTextAreaElement>(".hy-composer textarea")!;
    type(area, "Hi");
    app.querySelector<HTMLFormElement>("form.hy-composer")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await settle(app);
    expect(box.scrollTop).toBe(900);
  });

  it("says when there are no messages", async () => {
    const page = fixturePage("thread.json");
    page.blocks = [];
    page.markup = [];
    const { app } = await mount(page, new FakeServer(), opts);
    expect(text(app.querySelector(".hy-thread .hy-empty"))).toBe("No messages yet.");
  });

  it("writes in the Markdown editor and clears it after a stored send", async () => {
    const made: string[] = [];
    const loaded: string[] = [];
    let hooks: Parameters<EditorFactory>[2] | null = null;
    let dom: HTMLElement | null = null;
    setEditorFactory(async (mount, initial, h) => {
      made.push(initial);
      hooks = h;
      dom = document.createElement("div");
      mount.append(dom);
      return { dom, setMarkdown: (md) => void loaded.push(md), focus: () => {}, destroy: () => {}, before: () => null, replaceBefore: () => {} };
    });
    try {
      const server = new FakeServer();
      const { app } = await mount(fixturePage("thread.json"), server, opts);
      expect(made).toEqual([""]);
      expect(app.querySelector(".hy-composer textarea")).toBeNull();
      expect(dom!.getAttribute("aria-labelledby")).toBe(`${dom!.id}-label`);
      hooks!.change("**Hi**", false);
      await settle(app);
      dom!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
      await settle(app);
      expect(server.submits.map((s) => s.values)).toEqual([{ text: "**Hi**" }]);
      expect(loaded).toEqual([""]);
    } finally {
      setEditorFactory(noEditor);
    }
  });
});

describe("thread tabs", () => {
  it("keeps the composer and grouped messages when navigating between views", async () => {
    const page = fixturePage("thread.json");
    const groups = page.markup!.slice(0, 2);
    page.markup = [
      { id: "discussion", kind: "halyard-components.tab@1", label: "Discussion", start: "c1", end: "c4", props: { open: true } },
      { id: "details", kind: "halyard-components.tab@1", label: "Details" },
      ...groups.map((m) => ({ ...m, parent: "discussion" })),
      page.markup![2]!,
    ];
    page.actions = [...(page.actions ?? []), { id: "fill", kind: "open", label: "Show", scope: { level: "markup", target: "details" }, to: "/details" }];
    const server = new FakeServer();
    const { app } = await mount(page, server, opts);
    expect(app.querySelectorAll('[role="tabpanel"] .hy-message')).toHaveLength(4);
    expect(app.querySelectorAll("hyc-composer")).toHaveLength(1);
    app.querySelectorAll<HTMLElement>('[role="tab"]')[1]!.click();
    await settle(app);
    expect(server.fetched).toContain("/details");
  });
});
