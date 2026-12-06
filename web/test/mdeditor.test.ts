import { afterEach, describe, expect, it } from "vitest";
import { attachMarkdownEditor, detach, enhanceMarkdownInputs, type EditorFactory } from "../src/mdeditor";

afterEach(() => {
  document.body.innerHTML = "";
});

/** A fake editor: a contenteditable-free div that records what it is given. */
function fake(): { factory: EditorFactory; set: string[]; emit: (md: string) => void } {
  const rec = { set: [] as string[], emit: (_: string) => {} };
  const factory: EditorFactory = async (mount, initial, onChange) => {
    mount.dataset["initial"] = initial;
    rec.emit = onChange;
    return { setMarkdown: (md) => void rec.set.push(md), focus: () => {}, destroy: () => {} };
  };
  return { factory, ...rec, get emit() { return rec.emit; } } as never;
}

function form(value = "# Hi"): HTMLTextAreaElement {
  document.body.innerHTML = `<form><textarea data-hy-input="0"></textarea></form>`;
  const ta = document.querySelector("textarea")!;
  ta.value = value;
  return ta;
}

describe("Markdown editor over longtext", () => {
  it("hides the textarea and keeps its value in step with the editor's Markdown", async () => {
    const ta = form();
    const f = fake();
    let inputs = 0;
    ta.addEventListener("input", () => inputs++);
    expect(await attachMarkdownEditor(ta, f.factory)).toBe(true);
    const box = ta.nextElementSibling as HTMLElement;
    expect(box.className).toBe("hyc-md-editor");
    expect(box.dataset["initial"]).toBe("# Hi");
    expect(ta.hidden).toBe(true);
    f.emit("**bold** <b>x</b>");
    expect(ta.value).toBe("**bold** <b>x</b>");
    expect(inputs).toBe(1);
  });

  it("passes a value set from code to the editor, once", async () => {
    const ta = form();
    const f = fake();
    await attachMarkdownEditor(ta, f.factory);
    ta.value = "";
    ta.value = "";
    expect(f.set).toEqual([""]);
  });

  it("keeps the plain textarea when the editor cannot load", async () => {
    const ta = form();
    const ok = await attachMarkdownEditor(ta, async () => {
      throw new Error("no editor");
    });
    expect(ok).toBe(false);
    expect(ta.hidden).toBe(false);
    expect(document.querySelector(".hyc-md-editor")).toBeNull();
  });

  it("detaches and shows the textarea again", async () => {
    const ta = form();
    await attachMarkdownEditor(ta, fake().factory);
    detach(ta);
    expect(ta.hidden).toBe(false);
    expect(document.querySelector(".hyc-md-editor")).toBeNull();
  });

  it("enhances textareas as forms open and drops editors whose textarea left", async () => {
    document.body.innerHTML = `<div id="app"></div>`;
    const root = document.getElementById("app")!;
    const stop = enhanceMarkdownInputs(root, fake().factory);
    root.innerHTML = `<form><textarea data-hy-input="0" data-hy-format="markdown"></textarea><textarea data-hy-input="1"></textarea><input data-hy-input="2"></form>`;
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(root.querySelectorAll(".hyc-md-editor")).toHaveLength(1);
    root.querySelector("textarea[data-hy-format]")!.remove();
    await new Promise((r) => setTimeout(r, 0));
    expect(root.querySelectorAll(".hyc-md-editor")).toHaveLength(0);
    stop();
  });
});

describe("Milkdown", () => {
  it("edits Markdown and draws raw HTML, images and links as text", async () => {
    const { milkdownEditor } = await import("../src/milkdown");
    const mount = document.createElement("div");
    document.body.append(mount);
    const src = "Hello <img src=x onerror=alert(1)> ![a](http://evil/x.png) [l](javascript:alert(1))";
    const h = await milkdownEditor(mount, src, () => {}, "Body");
    expect(mount.querySelector("img")).toBeNull();
    expect(mount.querySelector("a")).toBeNull();
    expect(mount.querySelector("[onerror]")).toBeNull();
    expect(mount.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(mount.querySelector(".hyc-md-content")!.getAttribute("aria-label")).toBe("Body");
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

  async function mount(src: string): Promise<{ mount: HTMLElement; changes: string[]; h: import("../src/mdeditor").EditorHandle }> {
    const { milkdownEditor } = await import("../src/milkdown");
    const el = document.createElement("div");
    document.body.append(el);
    const changes: string[] = [];
    const h = await milkdownEditor(el, src, (md) => changes.push(md), "Body");
    return { mount: el, changes, h };
  }

  it("draws each comment as a faint, non-editable hint with its inner text", async () => {
    const { mount: el, changes, h } = await mount(TEMPLATE);
    await new Promise((r) => setTimeout(r, 300));
    // No edit, no change: the textarea keeps the source as it was.
    expect(changes).toEqual([]);
    const hints = [...el.querySelectorAll<HTMLElement>(".hyc-md-comment")];
    expect(hints.map((x) => x.textContent)).toEqual(["Voeg zoveel stappen toe als nodig; vink af wat klaar is", "Wat is er gedaan?", "kort"]);
    expect(hints.every((x) => x.contentEditable === "false")).toBe(true);
    expect(hints[1]!.classList.contains("hyc-md-comment--block")).toBe(true);
    expect(el.textContent).not.toContain("<!--");
    h.destroy();
  });

  it("draws a comment body as text and keeps a comment joined to markup as raw text", async () => {
    const { mount: el, h } = await mount("<!-- <img src=x onerror=alert(1)> -->\n\n<!-- a --><div>\n");
    // ProseMirror's own separator image is the only image.
    expect(el.querySelector("img:not(.ProseMirror-separator)")).toBeNull();
    expect(el.querySelector("[onerror]")).toBeNull();
    expect(el.querySelector(".hyc-md-comment")!.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(el.querySelectorAll(".hyc-md-comment")).toHaveLength(1);
    expect(el.textContent).toContain("<!-- a --><div>");
    h.destroy();
  });

  it("writes comments back byte for byte", async () => {
    // An edit elsewhere (removing the last paragraph) makes the editor serialize the whole document.
    const { mount: el, changes, h } = await mount(`${TEMPLATE}\nWeg\n`);
    [...el.querySelectorAll(".hyc-md-content > p")].at(-1)!.remove();
    await new Promise((r) => setTimeout(r, 300));
    expect(changes.at(-1)).toBe(TEMPLATE);
    h.destroy();
  });

  it("removes the comment from the Markdown when the hint is deleted", async () => {
    const { mount: el, changes, h } = await mount("Notitie <!-- kort --> hier\n");
    el.querySelector(".hyc-md-comment")!.remove();
    await new Promise((r) => setTimeout(r, 300));
    expect(changes.at(-1)).toBe("Notitie  hier\n");
    h.destroy();
  });
});
