import { localeOf, setLocale } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it } from "vitest";
import { setEditorFactory, type EditorFactory, type EditorHandle, type HycMdEditor, type MdControl } from "../src/mdeditor";
import { isIcon } from "../src/icons";
import { ariaShortcut, GLYPHS, linkTarget, MAX_HREF, shortcutLabel, stepOf, TOOL_GROUPS, type ToolId, type ToolState } from "../src/mdtoolbar";
import { fixturePage } from "./fixtures";
import { mount, settle } from "./harness";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

let restore: EditorFactory | null = null;
afterEach(() => {
  document.body.innerHTML = "";
  if (restore) setEditorFactory(restore);
  restore = null;
  setLocale(localeOf(null));
});

const key = (el: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};

describe("toolbar helpers", () => {
  it("has rela's buttons in rela's order", () => {
    expect(TOOL_GROUPS.map((g) => g.map((x) => x.id))).toEqual([
      ["strong", "emphasis", "strike", "code", "link"],
      ["h1", "h2", "h3", "bullet", "ordered", "task", "quote", "codeBlock", "hr"],
      ["undo", "redo"],
    ]);
  });

  it("writes shortcuts for Apple devices and for others", () => {
    expect(shortcutLabel("Mod-b", false)).toBe("Ctrl+B");
    expect(shortcutLabel("Mod-Alt-1", false)).toBe("Ctrl+Alt+1");
    expect(shortcutLabel("Mod-Shift-z", false)).toBe("Ctrl+Shift+Z");
    expect(shortcutLabel("Mod-b", true)).toBe("⌘B");
    expect(shortcutLabel("Mod-Alt-1", true)).toBe("⌥⌘1");
    expect(shortcutLabel("Mod-Shift-z", true)).toBe("⇧⌘Z");
    expect(ariaShortcut("Mod-Alt-c", false)).toBe("Control+Alt+C");
    expect(ariaShortcut("Mod-b", true)).toBe("Meta+B");
  });

  it("moves with arrows, Home and End, and wraps", () => {
    expect(stepOf("ArrowRight", "strong")).toBe("emphasis");
    expect(stepOf("ArrowLeft", "strong")).toBe("redo");
    expect(stepOf("ArrowRight", "redo")).toBe("strong");
    expect(stepOf("ArrowRight", "link")).toBe("h1");
    expect(stepOf("End", "h2")).toBe("redo");
    expect(stepOf("Home", "h2")).toBe("strong");
    expect(stepOf("a", "h2")).toBeNull();
  });

  it("takes http, https and mailto links and host names only", () => {
    expect(linkTarget(" https://example.com/a?b=1#c ")).toBe("https://example.com/a?b=1#c");
    expect(linkTarget("http://example.com")).toBe("http://example.com");
    expect(linkTarget("example.com/x")).toBe("https://example.com/x");
    expect(linkTarget("intranet.example.nl:8443/a")).toBe("https://intranet.example.nl:8443/a");
    expect(linkTarget("mailto:a@example.com")).toBe("mailto:a@example.com");
    for (const bad of [
      "",
      "   ",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "java\tscript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:x",
      "file:///etc/passwd",
      "//evil.example",
      "/\\evil.example",
      "https:/\\evil.example",
      "https://\\evil.example",
      "/local/path",
      "#top",
      "mailto:",
      "https://a.example/\u2028x",
      "https://a.example/\u0085x",
      "https://a.example/\u200bx",
      "https://a.example/a b",
      "a.example)](javascript:alert(1)",
      "localhost",
      `https://a.example/${"x".repeat(MAX_HREF)}`,
    ])
      expect(linkTarget(bad), bad).toBeNull();
  });

  it("takes an address of up to MAX_HREF characters", () => {
    const at = (n: number): string => `https://a.example/${"x".repeat(n - 18)}`;
    expect(at(MAX_HREF)).toHaveLength(MAX_HREF);
    expect(linkTarget(at(MAX_HREF))).toBe(at(MAX_HREF));
    expect(linkTarget(at(MAX_HREF + 1))).toBeNull();
  });

  it("draws every button with a glyph of the icon set", () => {
    for (const g of TOOL_GROUPS) for (const x of g) expect(isIcon(GLYPHS[x.id]), x.id).toBe(true);
  });

  it("checks the longest input quickly", () => {
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) linkTarget(`${"a.".repeat(MAX_HREF / 2 - 1)}a!`);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

/** A fake editor with tools: it records the tools run and the links set. */
function fake(state: Partial<ToolState> = {}): { factory: EditorFactory; runs: string[]; links: (string | null)[]; focused: number; handle: () => EditorHandle; update: () => void; st: ToolState } {
  const st: ToolState = { on: new Set(), off: new Set(), href: null, ...state };
  const out = { runs: [] as string[], links: [] as (string | null)[], focused: 0, h: null as EditorHandle | null, up: (): void => {} };
  const factory: EditorFactory = async (mountEl, _initial, hooks) => {
    out.up = () => hooks.update?.();
    const dom = document.createElement("div");
    dom.contentEditable = "true";
    mountEl.append(dom);
    out.h = {
      dom,
      tools: { state: () => st, run: (id) => void out.runs.push(id), link: (href) => void out.links.push(href) },
      setMarkdown: () => {},
      focus: () => void out.focused++,
      destroy: () => dom.remove(),
      before: () => null,
      replaceBefore: () => {},
    };
    return out.h;
  };
  return {
    factory,
    get runs() {
      return out.runs;
    },
    get links() {
      return out.links;
    },
    get focused() {
      return out.focused;
    },
    handle: () => out.h!,
    update: () => out.up(),
    st,
  };
}

async function editor(f: ReturnType<typeof fake>, toolbar = true): Promise<{ el: HycMdEditor; sets: string[]; enters: number }> {
  restore ??= setEditorFactory(f.factory);
  setEditorFactory(f.factory);
  const sets: string[] = [];
  let enters = 0;
  const control: MdControl = { id: "e", labelId: "e-label", part: "p", value: "Hi", set: (v) => void sets.push(v), enter: () => void enters++, suggest: null };
  document.body.innerHTML = `<label id="e-label" for="e">Body</label>`;
  const el = document.createElement("hyc-md-editor");
  el.toolbar = toolbar;
  el.control = control;
  document.body.append(el);
  await settle(el as never);
  await tick();
  await settle(el as never);
  return {
    el,
    sets,
    get enters() {
      return enters;
    },
  };
}

const buttons = (el: Element): HTMLButtonElement[] => [...el.querySelectorAll<HTMLButtonElement>(".hyc-md-tool")];
const tool = (el: Element, id: ToolId): HTMLButtonElement => el.querySelector<HTMLButtonElement>(`.hyc-md-tool[data-tool="${id}"]`)!;

describe("<hyc-md-editor> toolbar", () => {
  it("is a toolbar of named buttons with tooltips and shortcuts", async () => {
    const f = fake();
    const { el } = await editor(f);
    const bar = el.querySelector(".hyc-md-toolbar")!;
    expect(bar.getAttribute("role")).toBe("toolbar");
    expect(bar.getAttribute("aria-label")).toBe("Formatting");
    const bs = buttons(el);
    expect(bs.map((b) => b.dataset["tool"])).toEqual(TOOL_GROUPS.flat().map((x) => x.id));
    expect(bs.every((b) => b.type === "button" && b.getAttribute("aria-label"))).toBe(true);
    expect(tool(el, "strong").getAttribute("aria-label")).toBe("Bold");
    expect(tool(el, "strong").title).toMatch(/^Bold \((Ctrl\+B|⌘B)\)$/);
    expect(tool(el, "strong").getAttribute("aria-keyshortcuts")).toMatch(/^(Control|Meta)\+B$/);
    expect(tool(el, "task").title).toBe("Task list");
    expect(tool(el, "task").hasAttribute("aria-keyshortcuts")).toBe(false);
    // Toggles show their state; actions do not.
    expect(tool(el, "strong").getAttribute("aria-pressed")).toBe("false");
    expect(tool(el, "hr").hasAttribute("aria-pressed")).toBe(false);
    expect(tool(el, "undo").hasAttribute("aria-pressed")).toBe(false);
    // The toolbar comes before the editor, and the editor keeps the input's id.
    expect(bar.nextElementSibling?.classList.contains("hyc-md-editor")).toBe(true);
    expect(f.handle().dom.id).toBe("e");
  });

  it("speaks Dutch with a Dutch shell", async () => {
    setLocale(localeOf({ lang: "nl" }));
    const { el } = await editor(fake());
    expect(el.querySelector(".hyc-md-toolbar")!.getAttribute("aria-label")).toBe("Opmaak");
    expect(tool(el, "strong").getAttribute("aria-label")).toBe("Vet");
    expect(tool(el, "bullet").getAttribute("aria-label")).toBe("Opsomming");
    expect(tool(el, "undo").getAttribute("aria-label")).toBe("Ongedaan maken");
  });

  it("shows the formatting at the caret and follows the editor's updates", async () => {
    const f = fake({ on: new Set<ToolId>(["strong", "h2"]), off: new Set<ToolId>(["redo"]) });
    const { el } = await editor(f);
    expect(tool(el, "strong").getAttribute("aria-pressed")).toBe("true");
    expect(tool(el, "h2").getAttribute("aria-pressed")).toBe("true");
    expect(tool(el, "emphasis").getAttribute("aria-pressed")).toBe("false");
    expect(tool(el, "redo").getAttribute("aria-disabled")).toBe("true");
    expect(tool(el, "redo").title).toMatch(/\(not available here\)$/);
    expect(tool(el, "redo").disabled).toBe(false);
    f.st.on = new Set<ToolId>(["emphasis"]);
    f.update();
    await settle(el as never);
    expect(tool(el, "strong").getAttribute("aria-pressed")).toBe("false");
    expect(tool(el, "emphasis").getAttribute("aria-pressed")).toBe("true");
  });

  it("runs a tool on click, keeps focus off the button on a mouse press, and ignores a disabled one", async () => {
    const f = fake({ off: new Set<ToolId>(["undo"]) });
    const { el } = await editor(f);
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    tool(el, "strong").dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    tool(el, "strong").click();
    tool(el, "h1").click();
    tool(el, "undo").click();
    expect(f.runs).toEqual(["strong", "h1"]);
  });

  it("has one tab stop and moves it with the arrow keys", async () => {
    const { el } = await editor(fake());
    const stops = () => buttons(el).filter((b) => b.tabIndex === 0).map((b) => b.dataset["tool"]);
    expect(stops()).toEqual(["strong"]);
    tool(el, "strong").focus();
    const e = key(tool(el, "strong"), "ArrowRight");
    expect(e.defaultPrevented).toBe(true);
    await settle(el as never);
    expect(stops()).toEqual(["emphasis"]);
    expect(document.activeElement).toBe(tool(el, "emphasis"));
    key(document.activeElement!, "End");
    await settle(el as never);
    expect(document.activeElement).toBe(tool(el, "redo"));
    key(document.activeElement!, "ArrowRight");
    await settle(el as never);
    expect(document.activeElement).toBe(tool(el, "strong"));
    // Other keys, such as Escape and Tab, pass through.
    expect(key(tool(el, "strong"), "Escape").defaultPrevented).toBe(false);
    expect(key(tool(el, "strong"), "Tab").defaultPrevented).toBe(false);
  });

  it("asks for a link address, refuses an unsafe one, and sets a good one", async () => {
    const f = fake();
    const { el, enters } = await editor(f);
    tool(el, "link").click();
    await settle(el as never);
    await tick();
    const input = el.querySelector<HTMLInputElement>(".hyc-md-linkform input")!;
    expect(document.activeElement).toBe(input);
    expect(el.querySelector(`label[for="${input.id}"]`)?.textContent).toBe("Address");
    expect(el.querySelector(".hyc-md-linkform")!.textContent).not.toContain("Remove link");
    input.value = "javascript:alert(1)";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const enter = key(input, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    await settle(el as never);
    expect(f.links).toEqual([]);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(el.querySelector(".hyc-md-linkerror")!.getAttribute("role")).toBe("alert");
    input.value = "example.com";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    key(input, "Enter", { metaKey: true });
    await settle(el as never);
    // Cmd+Enter in the field applies the link and does not submit the form.
    expect(enters).toBe(0);
    expect(f.links).toEqual(["https://example.com"]);
    expect(el.querySelector(".hyc-md-linkform")).toBeNull();
    expect(f.focused).toBeGreaterThan(0);
  });

  it("closes the link field on Escape and takes the key, and offers removal in a link", async () => {
    const f = fake({ on: new Set<ToolId>(["link"]), href: "https://a.example/" });
    const { el } = await editor(f);
    expect(tool(el, "link").getAttribute("aria-pressed")).toBe("true");
    tool(el, "link").click();
    await settle(el as never);
    const input = el.querySelector<HTMLInputElement>(".hyc-md-linkform input")!;
    expect(input.value).toBe("https://a.example/");
    expect(key(input, "Escape").defaultPrevented).toBe(true);
    await settle(el as never);
    expect(el.querySelector(".hyc-md-linkform")).toBeNull();
    expect(f.links).toEqual([]);
    tool(el, "link").click();
    await settle(el as never);
    const remove = [...el.querySelectorAll<HTMLButtonElement>(".hyc-md-linkform button")].find((b) => b.textContent === "Remove link")!;
    remove.click();
    expect(f.links).toEqual([null]);
  });

  it("has no toolbar where it is not asked for, as in the thread composer", async () => {
    const { el } = await editor(fake(), false);
    expect(el.querySelector(".hyc-md-toolbar")).toBeNull();
  });
});

describe("the toolbar on a Markdown input", () => {
  it("draws the toolbar in the core form, and its keys do not submit or drop the draft", async () => {
    const f = fake();
    restore ??= setEditorFactory(f.factory);
    setEditorFactory(f.factory);
    const { app, server } = await mount(fixturePage("widgets/input-mention.json"));
    await tick();
    await settle(app);
    const bar = app.querySelector('[data-hy-input="in:body"] .hyc-md-toolbar');
    expect(bar).not.toBeNull();
    tool(app, "strong").focus();
    expect(key(tool(app, "strong"), "ArrowRight").defaultPrevented).toBe(true);
    tool(app, "link").click();
    await settle(app);
    await tick();
    const input = app.querySelector<HTMLInputElement>(".hyc-md-linkform input")!;
    expect(key(input, "Enter").defaultPrevented).toBe(true);
    expect(key(input, "Escape").defaultPrevented).toBe(true);
    await settle(app);
    expect(server.submits).toEqual([]);
  });
});

describe("toolbar commands in Milkdown", () => {
  async function open(src: string): Promise<{ h: EditorHandle; changes: string[] }> {
    const { milkdownEditor } = await import("../src/milkdown");
    const el = document.createElement("div");
    document.body.append(el);
    const changes: string[] = [];
    const h = await milkdownEditor(el, src, { change: (md) => void changes.push(md), select: () => {} });
    return { h, changes };
  }

  /** Selects the text of the first text node that holds s. */
  async function select(h: EditorHandle, s: string): Promise<void> {
    const { TextSelection } = await import("@milkdown/prose/state");
    const view = (await import("../src/milkdown")).viewOf.get(h.dom)!;
    let at = -1;
    view.state.doc.descendants((n, pos) => {
      if (at < 0 && n.isText && n.text!.includes(s)) at = pos + n.text!.indexOf(s);
    });
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at, at + s.length)));
  }

  it("toggles marks and reports them at the selection", async () => {
    const { h, changes } = await open("Hello world\n");
    await select(h, "world");
    expect(h.tools!.state().on.has("strong")).toBe(false);
    h.tools!.run("strong");
    expect(changes.at(-1)).toBe("Hello **world**\n");
    expect(h.tools!.state().on.has("strong")).toBe(true);
    h.tools!.run("emphasis");
    h.tools!.run("strong");
    expect(changes.at(-1)).toBe("Hello *world*\n");
    h.tools!.run("undo");
    expect(changes.at(-1)).toBe("Hello ***world***\n");
    h.destroy();
  });

  it("toggles headings, lists, task lists, quotes and code blocks", async () => {
    const { h, changes } = await open("Plan\n");
    await select(h, "Plan");
    h.tools!.run("h2");
    expect(changes.at(-1)).toBe("## Plan\n");
    expect(h.tools!.state().on.has("h2")).toBe(true);
    h.tools!.run("h2");
    expect(changes.at(-1)).toBe("Plan\n");
    h.tools!.run("task");
    expect(changes.at(-1)).toMatch(/^[*+-] \[ \] Plan\n$/);
    expect(h.tools!.state().on.has("task")).toBe(true);
    h.tools!.run("task");
    expect(changes.at(-1)).toMatch(/^[*+-] Plan\n$/);
    expect(h.tools!.state().on.has("bullet")).toBe(true);
    h.tools!.run("bullet");
    expect(changes.at(-1)).toBe("Plan\n");
    h.tools!.run("ordered");
    expect(changes.at(-1)).toBe("1. Plan\n");
    h.tools!.run("ordered");
    h.tools!.run("quote");
    expect(changes.at(-1)).toBe("> Plan\n");
    h.tools!.run("quote");
    expect(changes.at(-1)).toBe("Plan\n");
    h.tools!.run("codeBlock");
    expect(changes.at(-1)).toBe("```\nPlan\n```\n");
    // In a code block, marks and links do nothing.
    expect(h.tools!.state().off.has("strong")).toBe(true);
    expect(h.tools!.state().off.has("link")).toBe(true);
    h.destroy();
  });

  it("sets, changes and removes a link, and escapes Markdown in the address", async () => {
    const { h, changes } = await open("See the docs\n");
    await select(h, "docs");
    h.tools!.link("https://a.example/x_(y)");
    expect(changes.at(-1)).toMatch(/^See the \[docs\]\(<?https:\/\/a\.example\/x_\\?\(y\\?\)>?\)\n$/);
    expect(h.tools!.state().href).toBe("https://a.example/x_(y)");
    await select(h, "oc");
    expect(h.tools!.state().href).toBe("https://a.example/x_(y)");
    h.tools!.link("https://b.example/");
    expect(changes.at(-1)).toBe("See the [docs](https://b.example/)\n");
    h.tools!.link(null);
    expect(changes.at(-1)).toBe("See the docs\n");
    // An accepted address with Markdown in it stays one link with that address.
    const tricky = linkTarget("https://a.example/x)](javascript:alert(1)<b>")!;
    expect(tricky).not.toBeNull();
    await select(h, "docs");
    h.tools!.link(tricky);
    const md = changes.at(-1)!;
    h.setMarkdown(md);
    const view = (await import("../src/milkdown")).viewOf.get(h.dom)!;
    const hrefs: string[] = [];
    view.state.doc.descendants((n) => {
      for (const m of n.marks) if (m.type.name === "link") hrefs.push(String(m.attrs["href"]));
    });
    expect(hrefs).toEqual([tricky]);
    expect(view.state.doc.textContent).toBe("See the docs");
    h.destroy();
  });

  it("starts with nothing to undo or redo", async () => {
    const { h } = await open("A\n");
    const s = h.tools!.state();
    expect(s.off.has("undo")).toBe(true);
    expect(s.off.has("redo")).toBe(true);
    expect(s.off.has("strong")).toBe(false);
    h.destroy();
  });
});
