import type { Block } from "@sourcehaven/halyard";
import { html, nothing, type TemplateResult } from "lit";
import { defineOnce, StateElement } from "./draw";
import { t } from "./i18n";
import { markdown } from "./markdown";
import { actionBar } from "./ui";
import type { ViewContext } from "./view";
import { thumbPath, type FlashcardV1 } from "./vocab";

/**
 * Holds the side a `flashcard@1` shows (vocabulary 11.10). Flipping is the
 * client's own state: it sends nothing. The side resets to the server's
 * `flipped` when the card's content or `flipped` changes, so the next card
 * starts on its own side.
 */
export class FlashcardElement extends StateElement {
  static override properties = { back: { state: true } };

  /** Whether the back shows. */
  back = false;
  /** The props the side was last set from. */
  seen = "";
}

defineOnce("hyc-flashcard", FlashcardElement);

/** Draws a `halyard-components.flashcard@1` block. */
export function flashcard(view: ViewContext, block: Block, p: FlashcardV1): TemplateResult {
  return html`<hyc-flashcard .draw=${(el: FlashcardElement) => card(view, block, p, el)}></hyc-flashcard>`;
}

/** Whether e started on a link or a control inside the card, which keeps its own click and keys. */
function onControl(e: Event, card: Element): boolean {
  for (const n of e.composedPath()) {
    if (n === card) return false;
    if (n instanceof HTMLElement && n.matches("a, button, input, select, textarea, [contenteditable]")) return true;
  }
  return false;
}

function card(view: ViewContext, block: Block, p: FlashcardV1, el: FlashcardElement): TemplateResult {
  const seen = JSON.stringify([block.id, p.front, p.back, p.image, p.flipped]);
  if (el.seen !== seen) {
    el.seen = seen;
    el.back = p.flipped;
  }
  const back = el.back;
  const flip = (): void => {
    el.back = !el.back;
  };
  const onClick = (e: MouseEvent): void => {
    if (onControl(e, e.currentTarget as Element)) return;
    flip();
  };
  const onKey = (e: KeyboardEvent): void => {
    if ((e.key !== " " && e.key !== "Enter") || e.isComposing || e.target !== e.currentTarget) return;
    e.preventDefault();
    flip();
  };
  const path = thumbPath(p.image);
  const url = path ? view.asset(path) : null;
  const label = block.label ?? "";
  // The faces stack in one grid cell; the hidden one is inert, so its links take no focus.
  return html`<div class="hyc-flashcard ${back ? "hyc-flashcard--back" : ""}" data-hy-block=${block.id} role="group" aria-label=${label || nothing}>
    <div class="hyc-card" role="button" tabindex="0" aria-pressed=${back ? "true" : "false"} aria-roledescription=${t("flip")} @click=${onClick} @keydown=${onKey}>
      <div class="hyc-card-inner">
        <div class="hyc-card-face hyc-card-front" ?inert=${back} aria-hidden=${back ? "true" : nothing}>
          <span class="hy-visually-hidden">${t("cardFront")}: </span>
          ${label ? html`<span class="hyc-card-label" aria-hidden="true">${label}</span>` : nothing}
          <div class="hyc-card-text">${markdown(view, p.front)}</div>
          ${p.hint ? html`<p class="hyc-card-hint">${p.hint}</p>` : nothing}
        </div>
        <div class="hyc-card-face hyc-card-back" ?inert=${!back} aria-hidden=${back ? nothing : "true"}>
          <span class="hy-visually-hidden">${t("cardBack")}: </span>
          ${url
            ? html`<img class="hyc-card-image" src=${url} alt=${p.alt} decoding="async" referrerpolicy="same-origin" draggable="false"
                @error=${(e: Event) => ((e.currentTarget as HTMLElement).hidden = true)} />`
            : nothing}
          <div class="hyc-card-text">${markdown(view, p.back)}</div>
        </div>
      </div>
    </div>
    ${back ? actionBar(view, view.resolver.blockActions(block.id), { subject: block.id }) : nothing}
  </div>`;
}
