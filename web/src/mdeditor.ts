/*
 * A Markdown editor over the `longtext` textareas of forms and the thread
 * composer. The textarea stays in the form, hidden, and holds the Markdown
 * the form sends; it is the fallback when the editor cannot load.
 */

/** A mounted editor. */
export interface EditorHandle {
  setMarkdown(md: string): void;
  focus(): void;
  destroy(): void;
}

/** Mounts an editor in mount with initial Markdown and reports each change. */
export type EditorFactory = (mount: HTMLElement, initial: string, onChange: (md: string) => void, label: string) => Promise<EditorHandle>;

const loadMilkdown: EditorFactory = async (...args) => (await import("./milkdown")).milkdownEditor(...args);

interface Attached {
  ta: HTMLTextAreaElement;
  box: HTMLElement;
  handle: EditorHandle | null;
}

const attached = new Map<HTMLTextAreaElement, Attached>();
const VALUE = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!;

function labelOf(ta: HTMLTextAreaElement): string {
  return (ta.labels?.[0]?.textContent ?? ta.getAttribute("aria-label") ?? ta.placeholder ?? "").trim();
}

/**
 * Puts a Markdown editor in place of textarea ta. Resolves to true when the
 * editor is shown; on failure the textarea stays as it was. Edits set the
 * textarea's value and fire `input` on it, so forms read it unchanged; a
 * value set on the textarea from code (a cleared composer) reaches the editor.
 */
export async function attachMarkdownEditor(ta: HTMLTextAreaElement, factory: EditorFactory = loadMilkdown): Promise<boolean> {
  if (attached.has(ta)) return true;
  const box = document.createElement("div");
  box.className = "hyc-md-editor";
  const entry: Attached = { ta, box, handle: null };
  attached.set(ta, entry);
  ta.after(box);
  let last = ta.value;
  try {
    entry.handle = await factory(
      box,
      last,
      (md) => {
        last = md;
        VALUE.set!.call(ta, md);
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      },
      labelOf(ta),
    );
  } catch {
    box.remove();
    attached.delete(ta);
    return false;
  }
  if (!ta.isConnected) {
    detach(ta);
    return false;
  }
  Object.defineProperty(ta, "value", {
    configurable: true,
    get: () => VALUE.get!.call(ta) as string,
    set: (v: string) => {
      VALUE.set!.call(ta, v);
      if (v !== last) {
        last = v;
        entry.handle?.setMarkdown(v);
      }
    },
  });
  ta.hidden = true;
  ta.classList.add("hyc-md-source");
  // Cmd or Ctrl+Enter reaches the textarea's own handler (the composer sends).
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    e.stopPropagation();
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: e.metaKey, ctrlKey: e.ctrlKey, bubbles: true, cancelable: true }));
  });
  // A click on the textarea's label focuses the editor.
  ta.addEventListener("focus", () => entry.handle?.focus());
  return true;
}

/** Removes the editor of ta and shows the textarea again. */
export function detach(ta: HTMLTextAreaElement): void {
  const e = attached.get(ta);
  if (!e) return;
  attached.delete(ta);
  e.handle?.destroy();
  e.box.remove();
  delete (ta as { value?: string }).value;
  ta.hidden = false;
}

/** The textareas that hold Markdown: core form inputs with `format: markdown` and the thread composer. */
export const MARKDOWN_INPUTS = 'form textarea[data-hy-input][data-hy-format="markdown"], .hy-composer textarea';

/**
 * Gives every Markdown textarea under root an editor, now and as forms
 * open, and drops editors whose textarea left the page. Returns a stop
 * function. Call it once on `<halyard-app>`.
 */
export function enhanceMarkdownInputs(root: HTMLElement, factory: EditorFactory = loadMilkdown): () => void {
  const scan = (): void => {
    for (const ta of root.querySelectorAll<HTMLTextAreaElement>(MARKDOWN_INPUTS)) void attachMarkdownEditor(ta, factory);
    for (const ta of [...attached.keys()]) if (!ta.isConnected) detach(ta);
  };
  scan();
  const obs = new MutationObserver(scan);
  obs.observe(root, { childList: true, subtree: true });
  return () => obs.disconnect();
}
