/*
 * The Markdown editor for `longtext` inputs with `format: markdown`,
 * registered through the core input hook (core 6.5), and for the thread
 * composer. `<hyc-md-editor>` shows a plain textarea until the editor
 * (Milkdown, milkdown.ts) has loaded, and keeps it when the editor cannot
 * load.
 */
import type { SuggestChoice, SuggestQuery } from "@sourcehaven/halyard";
import { msg, type InputControl, type InputRenderer, type Renderers } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { ref } from "lit/directives/ref.js";

/** What a mounted editor reports. */
export interface EditorHooks {
  /** The Markdown after an edit of the user; typed is true when one typed character made it. */
  change(md: string, typed: boolean): void;
  /** The selection moved with no change to the text. */
  select(): void;
}

/** A mounted editor. */
export interface EditorHandle {
  /** The focusable, editable element. */
  readonly dom: HTMLElement;
  /** Replaces the text. This is not an edit: no change is reported. */
  setMarkdown(md: string): void;
  focus(): void;
  destroy(): void;
  /** The text of the caret's text block up to the caret, or null with a selection, in code or while composing. */
  before(): string | null;
  /** Replaces from code point start of before() to the caret with insert, parsed as inline Markdown. An edit. */
  replaceBefore(start: number, insert: string): void;
}

/** Mounts an editor in mount with initial Markdown. */
export type EditorFactory = (mount: HTMLElement, initial: string, hooks: EditorHooks) => Promise<EditorHandle>;

let factory: EditorFactory = async (...args) => (await import("./milkdown")).milkdownEditor(...args);

/** Sets the editor factory, for tests; returns the one before. */
export function setEditorFactory(f: EditorFactory): EditorFactory {
  const old = factory;
  factory = f;
  return old;
}

/** What the editor needs of its input: the core control, or the thread composer's own. */
export type MdControl = Pick<InputControl, "id" | "labelId" | "part" | "value" | "set" | "enter" | "suggest">;

/**
 * A Markdown editor for one input. It sets the draft only for the user's
 * edits, and replaces its content only when the control's value differs
 * from the text it last set, so the caret and undo history survive a
 * redraw.
 */
export class HycMdEditor extends LitElement {
  static override properties = { control: { attribute: false } };
  declare control: MdControl | null;

  private handle: EditorHandle | null = null;
  private mount: HTMLElement | null = null;
  /** The part of the control the editor was made for; another part makes a new editor. */
  private madeFor: string | null = null;
  private lastSet = "";
  /** The control of the last update. Between a set and the redraw it brings, an update still has the old one. */
  private seen: MdControl | null = null;
  private label: HTMLElement | null = null;
  private q: SuggestQuery | null = null;
  private choices: SuggestChoice[] | null = null;
  private at = 0;
  private abort: AbortController | null = null;

  constructor() {
    super();
    this.control = null;
    this.addEventListener("keydown", (e) => this.key(e), { capture: true });
    this.addEventListener("focusout", (e) => {
      if (!this.contains(e.relatedTarget as Node | null)) this.close();
    });
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.reset();
  }

  /** Drops the editor and its list; the next update makes a new one. */
  private reset(): void {
    this.close();
    this.handle?.destroy();
    this.handle = null;
    this.madeFor = null;
    this.label?.removeEventListener("click", this.focusEditor);
    this.label = null;
  }

  private focusEditor = (): void => this.handle?.focus();

  protected override updated(): void {
    const c = this.control;
    if (!c || !this.isConnected) return;
    const fresh = c !== this.seen;
    this.seen = c;
    if (c.part !== this.madeFor) {
      this.reset();
      this.madeFor = c.part;
      this.lastSet = c.value;
      void this.load(c.part);
    } else if (this.handle && fresh && c.value !== this.lastSet) {
      // A new control with other text: the draft was dropped, cleared after a save, or the page changed.
      this.lastSet = c.value;
      this.close();
      this.handle.setMarkdown(c.value);
    } else if (!this.handle && fresh) {
      // The textarea shows the value until the editor has loaded.
      this.lastSet = c.value;
    }
    if (this.handle) this.aria();
  }

  private async load(part: string): Promise<void> {
    const mount = this.mount;
    if (!mount) return;
    const initial = this.lastSet;
    let h: EditorHandle;
    try {
      h = await factory(mount, initial, { change: (md, typed) => this.changed(md, typed), select: () => this.follow() });
    } catch {
      // The textarea stays.
      return;
    }
    if (!this.isConnected || this.madeFor !== part) {
      h.destroy();
      return;
    }
    const hadFocus = this.querySelector("textarea") === document.activeElement;
    this.handle = h;
    // Typed in the textarea while the editor loaded.
    if (this.lastSet !== initial) h.setMarkdown(this.lastSet);
    this.requestUpdate();
    await this.updateComplete;
    // The textarea is gone, so the editor can take its id and label.
    const c = this.control;
    if (!c || this.handle !== h) return;
    h.dom.id = c.id;
    h.dom.setAttribute("aria-labelledby", c.labelId);
    // A label does not focus a contenteditable by itself.
    this.label = document.getElementById(c.labelId);
    this.label?.addEventListener("click", this.focusEditor);
    this.aria();
    if (hadFocus) h.focus();
  }

  private listId(): string {
    return `${this.control?.id ?? ""}-suggest`;
  }

  private aria(): void {
    const d = this.handle?.dom;
    if (!d || !this.control?.suggest) return;
    d.setAttribute("aria-autocomplete", "list");
    d.setAttribute("aria-controls", this.listId());
    d.setAttribute("aria-expanded", this.q ? "true" : "false");
    if (this.q && this.choices?.[this.at]) d.setAttribute("aria-activedescendant", `${this.listId()}-${this.at}`);
    else d.removeAttribute("aria-activedescendant");
  }

  private changed(md: string, typed: boolean): void {
    const c = this.control;
    if (!c) return;
    if (md !== this.lastSet) {
      this.lastSet = md;
      c.set(md);
    }
    if (this.q) this.follow();
    else if (typed && c.suggest && this.handle) {
      // Only a typed character opens the list: not a paste, a drop or a pick (core 6.5.2).
      const before = this.handle.before();
      const q = before === null ? null : c.suggest.query(before);
      if (q) {
        this.q = q;
        this.choices = null;
        this.at = 0;
        void this.fetch(q);
      }
    }
  }

  /** Follows the caret while the list is open: a new query fetches again; no query of the entry closes it. */
  private follow(): void {
    const open = this.q;
    const s = this.control?.suggest;
    if (!open || !s || !this.handle) return;
    const before = this.handle.before();
    const q = before === null ? null : s.query(before);
    if (!q || q.trigger !== open.trigger || q.start !== open.start) this.close();
    else if (q.query !== open.query) {
      this.q = q;
      void this.fetch(q);
    }
  }

  private async fetch(q: SuggestQuery): Promise<void> {
    const s = this.control?.suggest;
    if (!s) return;
    this.abort?.abort();
    const ctl = new AbortController();
    this.abort = ctl;
    this.requestUpdate();
    const got = await s.choices(q, ctl.signal);
    if (got === null || ctl.signal.aborted || this.q !== q) return;
    this.choices = got;
    this.at = 0;
    this.requestUpdate();
  }

  private close(): void {
    this.abort?.abort();
    this.abort = null;
    if (!this.q) return;
    this.q = null;
    this.choices = null;
    this.requestUpdate();
  }

  private pick(c: SuggestChoice | undefined): void {
    const q = this.q;
    if (!c || !q || !this.handle) return;
    this.close();
    this.handle.replaceBefore(q.start, c.insert);
  }

  private key(e: KeyboardEvent): void {
    if (e.isComposing || e.defaultPrevented) return;
    if (this.q) {
      const n = this.choices?.length ?? 0;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        this.at = Math.max(0, Math.min(n - 1, this.at + (e.key === "ArrowDown" ? 1 : -1)));
        this.requestUpdate();
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && n > 0 && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        this.pick(this.choices![this.at]);
        return;
      }
      if (e.key === "Escape") {
        // Closes the list and does nothing else, such as dropping the draft (core 6.5.4).
        e.preventDefault();
        this.close();
        return;
      }
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      this.control?.enter();
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const c = this.control;
    if (!c) return nothing;
    const list = this.q
      ? html`<ul class="hy-relation-list hy-suggest-list" role="listbox" id=${this.listId()}>
          ${(this.choices ?? []).map(
            (ch, i) => html`<li role="option" id=${`${this.listId()}-${i}`} aria-selected=${i === this.at ? "true" : "false"} class=${i === this.at ? "hy-active" : ""}
              @mousedown=${(e: Event) => (e.preventDefault(), this.pick(ch))}><bdi>${ch.label}</bdi></li>`,
          )}
          ${this.choices?.length === 0 ? html`<li class="hy-caption">${msg("nothingFound")}</li>` : nothing}
        </ul>`
      : nothing;
    return html`${this.handle
        ? nothing
        : html`<textarea id=${c.id} rows="4" .value=${live(c.value)}
            @input=${(e: Event) => {
              const v = (e.target as HTMLTextAreaElement).value;
              this.lastSet = v;
              c.set(v);
            }}></textarea>`}<div class="hyc-md-editor" ?hidden=${!this.handle} ${ref((el) => (this.mount = (el as HTMLElement | undefined) ?? null))}></div>${list}`;
  }
}

if (!customElements.get("hyc-md-editor")) customElements.define("hyc-md-editor", HycMdEditor);

declare global {
  interface HTMLElementTagNameMap {
    "hyc-md-editor": HycMdEditor;
  }
}

/** The control of a `longtext` input with `format: markdown`. */
export const markdownInput: InputRenderer = (c) => html`<hyc-md-editor .control=${c}></hyc-md-editor>`;

/** Registers the Markdown editor for `longtext` inputs with `format: markdown` (core 6.5). */
export function registerMarkdownEditor(r: Renderers): void {
  r.input("longtext", markdownInput, { format: "markdown" });
}
