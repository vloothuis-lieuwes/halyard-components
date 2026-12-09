import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { setEditorFactory, type EditorFactory, type EditorHandle, type EditorHooks, type HycMdEditor, type MdControl } from "../src/mdeditor";
import { mergeMarkdown } from "../src/mdmerge";
import { fixturePage } from "./fixtures";
import { mount, settle } from "./harness";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A fake editor: a div that records what it is given and lets a test report edits. */
interface Fake {
  factory: EditorFactory;
  made: string[];
  set: string[];
  destroyed: number;
  focused: number;
  before: string | null;
  replaced: [number, string][];
  hooks: EditorHooks;
  handle: EditorHandle;
}

function fake(): Fake {
  const f = { made: [], set: [], destroyed: 0, focused: 0, before: null, replaced: [] } as unknown as Fake;
  f.factory = async (mount, initial, hooks) => {
    f.made.push(initial);
    f.hooks = hooks;
    const dom = document.createElement("div");
    dom.contentEditable = "true";
    mount.append(dom);
    f.handle = {
      dom,
      setMarkdown: (md) => void f.set.push(md),
      focus: () => void f.focused++,
      destroy: () => void (f.destroyed++, dom.remove()),
      before: () => f.before,
      replaceBefore: (start, insert) => void f.replaced.push([start, insert]),
    };
    return f.handle;
  };
  return f;
}

let restore: EditorFactory | null = null;
function useFactory(f: EditorFactory): void {
  restore ??= setEditorFactory(f);
  setEditorFactory(f);
}

afterEach(() => {
  document.body.innerHTML = "";
  if (restore) setEditorFactory(restore);
  restore = null;
});

const key = (el: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};

describe("<hyc-md-editor> on its own", () => {
  function editor(c: Partial<MdControl> = {}): { el: HycMdEditor; control: MdControl; sets: string[]; enters: number[] } {
    const sets: string[] = [];
    const enters: number[] = [];
    const control: MdControl = { id: "e", labelId: "e-label", part: "p", value: "# Hi", set: (v) => void sets.push(v), enter: () => void enters.push(1), suggest: null, ...c };
    document.body.innerHTML = `<label id="e-label" for="e">Body</label>`;
    const el = document.createElement("hyc-md-editor");
    el.control = control;
    document.body.append(el);
    return { el, control, sets, enters };
  }

  it("loads the value, then gives the editor the input's id and label", async () => {
    const f = fake();
    useFactory(f.factory);
    const { el, sets } = editor();
    await settle(el as never);
    expect(f.made).toEqual(["# Hi"]);
    expect(el.querySelector("textarea")).toBeNull();
    expect(f.handle.dom.id).toBe("e");
    expect(f.handle.dom.getAttribute("aria-labelledby")).toBe("e-label");
    expect(sets).toEqual([]);
    document.getElementById("e-label")!.click();
    expect(f.focused).toBe(1);
  });

  it("shows the placeholder only while empty and never sets it as the value", async () => {
    const f = fake();
    useFactory(f.factory);
    const { el, sets } = editor({ value: "" });
    el.placeholder = "Beschrijving:";
    await settle(el as never);
    const box = el.querySelector(".hyc-md-editor")!;
    expect(box.classList.contains("hyc-md-empty")).toBe(true);
    expect(box.getAttribute("data-placeholder")).toBe("Beschrijving:");
    expect(f.handle.dom.getAttribute("aria-placeholder")).toBe("Beschrijving:");
    expect(f.made).toEqual([""]);
    expect(sets).toEqual([]);
    el.control = { ...el.control!, value: "x" };
    await settle(el as never);
    expect(box.classList.contains("hyc-md-empty")).toBe(false);
  });

  it("puts the placeholder on the textarea until the editor loads", async () => {
    useFactory(() => new Promise<EditorHandle>(() => {}));
    const { el } = editor({ value: "" });
    el.placeholder = "Acceptatiecriteria:";
    await settle(el as never);
    expect(el.querySelector("textarea")!.getAttribute("placeholder")).toBe("Acceptatiecriteria:");
    expect(el.querySelector("textarea")!.value).toBe("");
  });

  it("sets the draft for an edit and replaces the text only for a new value", async () => {
    const f = fake();
    useFactory(f.factory);
    const { el, control, sets } = editor();
    await settle(el as never);
    f.hooks.change("# Hi there", false);
    expect(sets).toEqual(["# Hi there"]);
    // The control comes back with the draft: no reload.
    el.control = { ...control, value: "# Hi there" };
    await el.updateComplete;
    expect(f.set).toEqual([]);
    // The draft is dropped.
    el.control = { ...control, value: "# Hi" };
    await el.updateComplete;
    expect(f.set).toEqual(["# Hi"]);
    expect(sets).toEqual(["# Hi there"]);
  });

  it("makes a new editor for another input", async () => {
    const f = fake();
    useFactory(f.factory);
    const { el, control } = editor();
    await settle(el as never);
    el.control = { ...control, part: "q", value: "Other" };
    await settle(el as never);
    expect(f.destroyed).toBe(1);
    expect(f.made).toEqual(["# Hi", "Other"]);
  });

  it("keeps a plain textarea when the editor cannot load", async () => {
    useFactory(async () => {
      throw new Error("no editor");
    });
    const { el, sets } = editor();
    await settle(el as never);
    const ta = el.querySelector("textarea")!;
    expect(ta.id).toBe("e");
    ta.value = "typed";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    expect(sets).toEqual(["typed"]);
  });

  it("runs enter on Cmd or Ctrl Enter, after the last edit", async () => {
    const f = fake();
    useFactory(f.factory);
    const { el, sets, enters } = editor();
    await settle(el as never);
    f.hooks.change("# Hi!", false);
    const e = key(f.handle.dom, "Enter", { ctrlKey: true });
    expect(e.defaultPrevented).toBe(true);
    expect(sets).toEqual(["# Hi!"]);
    expect(enters).toHaveLength(1);
    expect(key(f.handle.dom, "Enter").defaultPrevented).toBe(false);
  });
});

describe("Markdown inputs through the core hook", () => {
  function page(): Page {
    return fixturePage("widgets/input-mention.json");
  }

  it("draws a Markdown input with the editor and sends its edit", async () => {
    const f = fake();
    useFactory(f.factory);
    const { app, server } = await mount(page());
    expect(f.made).toEqual(["Blocked by "]);
    expect(app.querySelector('[data-hy-input="in:body"] hyc-md-editor')).not.toBeNull();
    f.hooks.change("Blocked by **x**", false);
    key(f.handle.dom, "Enter", { metaKey: true });
    await settle(app);
    expect(server.submits.map((s) => s.values)).toEqual([{ body: "Blocked by **x**" }]);
  });

  it("opens suggestions on a typed trigger, picks with Enter and closes with Escape", async () => {
    const f = fake();
    useFactory(f.factory);
    const p = page();
    const { app, server } = await mount(p);
    server.pages["/w/input-mention/pick"] = {
      halyard: "2.0",
      path: "/w/input-mention/pick",
      title: "Mention candidates",
      position: "p1",
      blocks: [
        { id: "TKT-9", type: "halyard.entry@1", label: "TKT-9 Session store", props: { insert: "`TKT-9`" } },
        { id: "EPC-2", type: "halyard.entry@1", label: "EPC-2 Login revamp", props: { insert: "`EPC-2`" } },
      ],
    } as Page;
    // A paste opens nothing.
    f.before = "Blocked by @";
    f.hooks.change("Blocked by @", false);
    await settle(app);
    expect(app.querySelector(".hy-suggest-list")).toBeNull();
    f.before = "Blocked by @T";
    f.hooks.change("Blocked by @T", true);
    await tick(250);
    await settle(app);
    const items = [...app.querySelectorAll(".hy-suggest-list [role=option]")].map((x) => x.textContent);
    expect(items).toEqual(["TKT-9 Session store", "EPC-2 Login revamp"]);
    expect(server.fetched.at(-1)).toBe("/w/input-mention/pick?q=T");
    expect(f.handle.dom.getAttribute("aria-expanded")).toBe("true");
    key(f.handle.dom, "ArrowDown");
    const enter = key(f.handle.dom, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(f.replaced).toEqual([[11, "`EPC-2`"]]);
    await settle(app);
    expect(app.querySelector(".hy-suggest-list")).toBeNull();
    // Escape closes an open list and is prevented, so the form does not drop the draft.
    f.before = "x @";
    f.hooks.change("x @", true);
    await settle(app);
    expect(app.querySelector(".hy-suggest-list")).not.toBeNull();
    expect(key(f.handle.dom, "Escape").defaultPrevented).toBe(true);
    await settle(app);
    expect(app.querySelector(".hy-suggest-list")).toBeNull();
    expect(server.submits).toEqual([]);
  });

  it("keeps the core display for a read-only input", async () => {
    const f = fake();
    useFactory(f.factory);
    const p = page();
    p.blocks[0]!.props!["readonly"] = true;
    const { app } = await mount(p);
    expect(app.querySelector("hyc-md-editor")).toBeNull();
    expect(f.made).toEqual([]);
  });
});

describe("mergeMarkdown", () => {
  class B {
    constructor(readonly v: string) {}
    eq(o: B): boolean {
      return o.v === this.v;
    }
  }
  const text = "+ a\n+ b\n\nOld\n\nPara __two__\n";
  const src = { text, blocks: [new B("list"), new B("old"), new B("two")], ranges: [[0, 7], [9, 12], [14, 26]] as [number, number][] };
  const ser = (run: readonly B[]): string => run.map((b) => `<${b.v}>`).join("\n\n") + "\n";

  it("gives back the text when nothing changed", () => {
    expect(mergeMarkdown(src, src.blocks, ser)).toBe(text);
  });

  it("writes only the changed blocks", () => {
    expect(mergeMarkdown(src, [src.blocks[0]!, new B("new"), src.blocks[2]!], ser)).toBe("+ a\n+ b\n\n<new>\n\nPara __two__\n");
    expect(mergeMarkdown(src, [src.blocks[0]!, src.blocks[2]!], ser)).toBe("+ a\n+ b\n\nPara __two__\n");
    expect(mergeMarkdown(src, [...src.blocks, new B("end")], ser)).toBe("+ a\n+ b\n\nOld\n\nPara __two__\n\n<end>\n");
    expect(mergeMarkdown(src, [], ser)).toBe("");
  });

  it("merges a large document quickly and writes only the changed block", () => {
    const n = 20000;
    const parts = Array.from({ length: n }, (_, i) => `Paragraph ${i} with *emphasis*.`);
    const big = parts.join("\n\n") + "\n";
    const ranges: [number, number][] = [];
    let at = 0;
    for (const p of parts) {
      ranges.push([at, at + p.length]);
      at += p.length + 2;
    }
    const blocks = parts.map((p) => new B(p));
    const edited = [...blocks];
    edited[n / 2] = new B("changed");
    const t0 = performance.now();
    const out = mergeMarkdown({ text: big, blocks, ranges }, edited, ser);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(out).toBe(big.replace(`Paragraph ${n / 2} with *emphasis*.`, "<changed>"));
  });
});

describe("Milkdown", () => {
  async function open(src: string): Promise<{ el: HTMLElement; changes: [string, boolean][]; h: EditorHandle }> {
    const { milkdownEditor } = await import("../src/milkdown");
    const el = document.createElement("div");
    document.body.append(el);
    const changes: [string, boolean][] = [];
    const h = await milkdownEditor(el, src, { change: (md, typed) => void changes.push([md, typed]), select: () => {} });
    return { el, changes, h };
  }

  /** What the user does before an edit: a key press. */
  const touch = (h: EditorHandle): void => void h.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));

  it("edits Markdown and draws raw HTML, images and links as text", async () => {
    const src = "Hello <img src=x onerror=alert(1)> ![a](http://evil/x.png) [l](javascript:alert(1))";
    const { el, h } = await open(src);
    expect(el.querySelector("img:not(.ProseMirror-separator)")).toBeNull();
    expect(el.querySelector("a")).toBeNull();
    expect(el.querySelector("[onerror]")).toBeNull();
    expect(el.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(h.dom.getAttribute("role")).toBe("textbox");
    h.destroy();
  });

  it("reports no change the user did not make", async () => {
    const { el, changes, h } = await open("+ a\n+ b\n\nOld\n");
    el.querySelector(".hyc-md-content > p")!.remove();
    await tick(50);
    expect(changes).toEqual([]);
    h.destroy();
  });

  it("keeps the original text of the blocks the user did not change", async () => {
    const { el, changes, h } = await open("+ a\n+ b\n\nOld\n\nPara __two__\n");
    touch(h);
    el.querySelectorAll(".hyc-md-content > p")[0]!.remove();
    await tick(50);
    expect(changes.at(-1)).toEqual(["+ a\n+ b\n\nPara __two__\n", false]);
    h.destroy();
  });

  it("loads a new value without reporting it", async () => {
    const { el, changes, h } = await open("One\n");
    h.setMarkdown("Two\n\nThree\n");
    expect(el.textContent).toContain("Three");
    touch(h);
    el.querySelectorAll(".hyc-md-content > p")[1]!.remove();
    await tick(50);
    expect(changes).toEqual([["Two\n", false]]);
    h.destroy();
  });
});

describe("Milkdown HTML comments", () => {
  const TEMPLATE = [
    "## Checklist",
    "",
    "<!-- Voeg zoveel stappen toe als nodig; vink af wat klaar is -->",
    "",
    "* [ ] Stap 1",
    "",
    "## Log",
    "",
    "<!--",
    "Wat is er gedaan?",
    "-->",
    "",
    "## Evaluatie en bijsturing (C & A)",
    "",
    "Notitie <!-- kort --> hier",
    "",
  ].join("\n");

  async function open(src: string): Promise<{ el: HTMLElement; changes: string[]; h: EditorHandle }> {
    const { milkdownEditor } = await import("../src/milkdown");
    const el = document.createElement("div");
    document.body.append(el);
    const changes: string[] = [];
    const h = await milkdownEditor(el, src, { change: (md) => void changes.push(md), select: () => {} });
    h.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
    return { el, changes, h };
  }

  it("draws each comment as a faint, non-editable hint with its inner text", async () => {
    const { el, changes, h } = await open(TEMPLATE);
    await tick(50);
    expect(changes).toEqual([]);
    const hints = [...el.querySelectorAll<HTMLElement>(".hyc-md-comment")];
    expect(hints.map((x) => x.textContent)).toEqual(["Voeg zoveel stappen toe als nodig; vink af wat klaar is", "Wat is er gedaan?", "kort"]);
    expect(hints.every((x) => x.contentEditable === "false")).toBe(true);
    expect(hints[1]!.classList.contains("hyc-md-comment--block")).toBe(true);
    expect(el.textContent).not.toContain("<!--");
    h.destroy();
  });

  it("draws a comment body as text and keeps a comment joined to markup as raw text", async () => {
    const { el, h } = await open("<!-- <img src=x onerror=alert(1)> -->\n\n<!-- a --><div>\n");
    expect(el.querySelector("img:not(.ProseMirror-separator)")).toBeNull();
    expect(el.querySelector("[onerror]")).toBeNull();
    expect(el.querySelector(".hyc-md-comment")!.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(el.querySelectorAll(".hyc-md-comment")).toHaveLength(1);
    expect(el.textContent).toContain("<!-- a --><div>");
    h.destroy();
  });

  it("writes comments back byte for byte", async () => {
    const { el, changes, h } = await open(`${TEMPLATE}\nWeg\n`);
    [...el.querySelectorAll(".hyc-md-content > p")].at(-1)!.remove();
    await tick(50);
    expect(changes.at(-1)).toBe(TEMPLATE);
    h.destroy();
  });

  it("removes the comment from the Markdown when the hint is deleted", async () => {
    const { el, changes, h } = await open("Notitie <!-- kort --> hier\n");
    el.querySelector(".hyc-md-comment")!.remove();
    await tick(50);
    expect(changes.at(-1)).toBe("Notitie  hier\n");
    h.destroy();
  });
});
