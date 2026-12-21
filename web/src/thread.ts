import { tabbedBody } from "./tabs-view";
import type { Block, TreeNode } from "@sourcehaven/halyard";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { claimedActions } from "./claims";
import { isComposer, pageForms, splitForms, submitForm, type PageForm } from "./forms";
import { defineOnce, drawBlock } from "./draw";
import "./follow";
import { formatAt, initials } from "./format";
import { markdown } from "./markdown";
import "./mdeditor";
import type { MdControl } from "./mdeditor";
import { actionBar, lensFrame, markupHead, SAVING_MS, toneMark } from "./ui";
import { viewOf, type ViewContext } from "./view";
import { CHECK_OK, checkLens, decodeMessageV1, decodeThreadV1, decorTone, T, type MessageV1, leadOf, withoutLead } from "./vocab";
import { t } from "./i18n";
import { msg } from "@sourcehaven/halyard/lit";

/**
 * Registers the `halyard-components.thread@1` lens and the `halyard-components.message@1` block (vocabulary
 * 11.4). The lens draws its composer: a page form with one longtext
 * input and a main submit (vocabulary 5.1).
 */
export function registerThread(r: Renderers): void {
  r.lens(
    T.thread,
    decodeThreadV1,
    (it) => {
      const view = viewOf(it.host);
      const draw = (b: Block): unknown => drawBlock(viewOf(it.host), b);
      const composer = pageForms(view.resolver, it.root).find(isComposer);
      const { root, forms } = splitForms(view, it.root, (f) => f.id === composer?.id);
      // The lead, such as the session's steps, stays above the conversation (vocabulary 15).
      const lead = leadOf(root);
      const body = withoutLead(root, lead);
      const conversation = (node: TreeNode) => {
        const nodes = node.children;
        const content = html`${repeat(
          nodes,
          (n) => n.block?.id ?? n.markup?.id ?? "",
          (n) =>
            n.markup
              ? html`<section class="hy-thread-group" data-hy-markup=${n.markup.id}>
                  ${markupHead(view, n.markup, { level: 3 })}
                  ${repeat(n.children.filter((c) => c.block), (c) => c.block!.id, (c) => draw(c.block!))}
                </section>`
              : n.block
                ? draw(n.block)
                : nothing,
        )}${nodes.length ? nothing : html`<p class="hy-empty">${t("noMessages")}</p>`}`;
        return html`<hyc-follow .kind=${"thread"} .content=${content}></hyc-follow>`;
      };
      return lensFrame(
        view,
        T.thread,
        html`${forms}<div class="hy-thread">
          ${lead.length ? html`<div class="hy-thread-lead">${lead.map((n) => draw(n.block!))}</div>` : nothing}
          ${tabbedBody(view, body, conversation)}
          ${composer ? html`<hyc-composer .view=${view} .form=${composer}></hyc-composer>` : nothing}
        </div>`,
      );
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.thread, page) },
  );
  r.block(T.message, decodeMessageV1, (it) => message(viewOf(it.host), it.block, it.props));
}

/** Closes the message menu on a click inside it. Capturing, since action buttons stop the click from bubbling. */
const CLOSE_MENU = {
  handleEvent: (e: Event): void => (e.currentTarget as HTMLElement).closest("details")?.removeAttribute("open"),
  capture: true,
};

/** A `halyard-components.message@1`: author, time, the Markdown (or text), an edited mark and reaction chips. Its actions are in a message menu. */
function message(view: ViewContext, block: Block, p: MessageV1): TemplateResult {
  const actions = view.resolver.blockActions(block.id);
  const author = p.author.name || block.label || "";
  const tone = decorTone(block.decor);
  const target = view.page.links?.find(l => l.from === block.id && l.kind === "halyard.related@1" && l.label);
  const jump = (e: Event) => {
    const root = (e.currentTarget as HTMLElement).closest(".hy-item");
    if (!root || !target) return;
    const id = CSS.escape(target.to);
    const el = root.querySelector<HTMLElement>(`[data-hy-input="${id}"],[data-hy-block="${id}"],[data-hy-id="${id}"]`);
    if (!el) return;
    const field = el.closest<HTMLElement>(".hy-input") ?? el;
    if (!field.getClientRects().length) field.closest("form")?.querySelector<HTMLButtonElement>(".hy-show-empty[aria-expanded=false]")?.click();
    requestAnimationFrame(() => {
      const focus = el.matches("input,select,button,textarea,[tabindex]") ? el : el.querySelector<HTMLElement>("input,select,button,textarea");
      focus?.focus({ preventScroll: true });
      field.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
  };
  return html`<article class="hy-message hy-tone--${tone} ${view.selected === block.id ? "hy-selected" : ""}" tabindex="0"
    data-hy-block=${block.id} @focus=${() => view.select(block.id)}>
    <span class="hy-avatar" aria-hidden="true">${initials(author)}</span>
    <div class="hy-message-main">
      <header class="hy-message-head">
        ${toneMark(tone)}<span class="hy-message-author">${author}</span>${p.author.agent ? html` <span class="hy-message-agent">${t("automated")}</span>` : nothing}
        ${p.at ? html`<time class="hy-message-at" datetime=${p.at} title=${p.at}>${formatAt(p.at, new Date(), view.page.lens === T.item)}</time>` : nothing}
        ${target ? html`<button type="button" class="hy-message-target" @click=${jump}>${target.label}</button>` : nothing}
        ${p.edited ? html`<span class="hy-message-edited">${t("edited")}</span>` : nothing}
        ${actions.length
          ? html`<details class="hy-menu">
              <summary class="hy-menu-button" aria-haspopup="true" aria-label=${t("messageActions")} @click=${(e: Event) => e.stopPropagation()}>⋯</summary>
              <div class="hy-menu-list" @click=${CLOSE_MENU}>
                ${actionBar(view, actions, { subject: block.id }, true)}
              </div>
            </details>`
          : nothing}
      </header>
      ${p.markdown ? markdown(view, p.markdown) : html`<p class="hy-message-text">${p.text}</p>`}
      ${p.reactions.length
        ? html`<ul class="hy-reactions">
            ${p.reactions.map(
              (x) => html`<li class="hy-reaction ${x.mine ? "hy-reaction--mine" : ""}" aria-label=${x.mine ? t("yours", x.label, x.count) : `${x.label} ${x.count}`}>
                ${x.label} <span>${x.count}</span>
              </li>`,
            )}
          </ul>`
        : nothing}
    </div>
  </article>`;
}

/**
 * `<hyc-composer>`: the thread's composer. It keeps the text across
 * redraws, sends with the button or cmd/ctrl-Enter, and clears only when
 * the outcome is stored; then the thread follows its end again.
 */
export class HycComposer extends LitElement {
  static override properties = {
    view: { attribute: false },
    form: { attribute: false },
    text: { state: true },
    sending: { state: true },
    saving: { state: true },
  };
  declare view: ViewContext | null;
  declare form: PageForm | null;
  declare text: string;
  declare sending: boolean;
  declare saving: boolean;

  constructor() {
    super();
    this.view = null;
    this.form = null;
    this.text = "";
    this.sending = false;
    this.saving = false;
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.style.display = "contents";
  }

  /** Sends the text through the composer's form action. */
  async send(): Promise<void> {
    const view = this.view;
    const f = this.form;
    const input = f?.fields[0];
    if (!view || !f || !input || !this.text.trim() || this.sending) return;
    this.sending = true;
    // "Saving…" only after a while, so quick answers do not flash it.
    const timer = setTimeout(() => {
      if (this.sending) this.saving = true;
    }, SAVING_MS);
    try {
      const out = await submitForm(view, f, { [input.name]: this.text });
      if (out?.outcome === "stored") {
        this.text = "";
        this.closest(".hy-thread")?.querySelector("hyc-follow")?.pin();
      }
    } finally {
      clearTimeout(timer);
      this.sending = false;
      this.saving = false;
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const a = this.form?.submit;
    const input = this.form?.fields[0];
    if (!a || !input) return nothing;
    const id = `composer-${a.id}`;
    // The composer is no input block, so it gives the editor a control of its own; Cmd or Ctrl Enter sends.
    const control: MdControl = {
      id,
      labelId: `${id}-label`,
      part: id,
      value: this.text,
      set: (v) => (this.text = v),
      enter: () => void this.send(),
      suggest: null,
    };
    return html`<form class="hy-composer" data-action=${a.id} @submit=${(e: Event) => (e.preventDefault(), void this.send())}>
      <label class="hy-visually-hidden" id=${`${id}-label`} for=${id}>${input.label}</label>
      <hyc-md-editor .control=${control}></hyc-md-editor>
      <button type="submit" class="hy-act hy-act--main" ?disabled=${!this.text.trim() || this.sending}>
        <span class="hy-act-labels">
          <span class="hy-act-label ${this.saving ? "hy-act-label--hidden" : ""}">${a.label}</span>
          <span class="hy-act-label ${this.saving ? "" : "hy-act-label--hidden"}" aria-hidden="true">${msg("saving")}</span>
        </span>
      </button>
    </form>`;
  }
}

defineOnce("hyc-composer", HycComposer);

declare global {
  interface HTMLElementTagNameMap {
    "hyc-composer": HycComposer;
  }
}
