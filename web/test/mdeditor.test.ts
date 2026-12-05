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
