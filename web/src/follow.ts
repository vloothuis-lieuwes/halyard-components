import { html, LitElement, type PropertyValues, type TemplateResult } from "lit";
import { defineOnce } from "./draw";

/**
 * `<hyc-follow>`: a scroll box that opens at its end and stays there when
 * its content changes, but only when the user was at the end (vocabulary
 * 11.4 and 11.6). `kind` picks the box: the `pre` of a log or the message
 * list of a thread. Light DOM, so the stylesheet applies; the element
 * itself has no box.
 */
export class HycFollow extends LitElement {
  static override properties = { kind: {}, content: { attribute: false } };
  declare kind: "log" | "thread";
  declare content: unknown;
  private atEnd = true;
  private follow = true;

  constructor() {
    super();
    this.kind = "thread";
    this.content = "";
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.style.display = "contents";
  }

  /** The scroll box. */
  get box(): HTMLElement | null {
    return this.querySelector<HTMLElement>(":scope > .hy-log-body, :scope > .hy-thread-scroll");
  }

  /** Moves to the end and follows new content again, as after the user sent a message. */
  pin(): void {
    this.atEnd = true;
    this.toEnd();
  }

  private toEnd(): void {
    const el = this.box;
    if (el) el.scrollTop = el.scrollHeight;
  }

  private scrolled = (): void => {
    const el = this.box;
    if (el) this.atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < (this.kind === "log" ? 8 : 24);
  };

  protected override willUpdate(_changed: PropertyValues): void {
    this.follow = this.atEnd;
  }

  protected override updated(_changed: PropertyValues): void {
    if (this.follow) this.toEnd();
  }

  protected override render(): TemplateResult {
    // No whitespace inside the pre: it would show.
    return this.kind === "log"
      ? html`<pre class="hy-log-body" @scroll=${this.scrolled}>${this.content}</pre>`
      : html`<div class="hy-thread-scroll" @scroll=${this.scrolled}>${this.content}</div>`;
  }
}

defineOnce("hyc-follow", HycFollow);

declare global {
  interface HTMLElementTagNameMap {
    "hyc-follow": HycFollow;
  }
}
