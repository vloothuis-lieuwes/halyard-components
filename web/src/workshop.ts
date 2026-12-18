import { html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { keyed } from "lit/directives/keyed.js";
import { defineOnce, StateElement } from "./draw";
import { t } from "./i18n";
import { knownTone, type Card, type ClustersV1, type MatrixV1 } from "./vocab";

type Move = (item: string, destination: string) => void;

class SortingElement extends StateElement {
  selected = "";
  dragging = "";

  // Apply the server placement after Lit has populated the option list.
  protected override updated(): void {
    const input = this.querySelector<HTMLSelectElement>("select[data-destination]");
    if (input) input.value = input.dataset.destination ?? "";
  }

  select(id: string): void {
    this.selected = id;
    this.requestUpdate();
  }
}
defineOnce("hyc-sorting", SortingElement);

/** The caller owns placement. Only the selection and current drag are local. */
export function sortingBoard(id: string, label: string, props: MatrixV1 | ClustersV1, move?: Move): TemplateResult {
  return html`${keyed(id, html`<hyc-sorting .draw=${(el: SortingElement) => board(el, label, props, move)}></hyc-sorting>`)}`;
}

function board(el: SortingElement, label: string, p: MatrixV1 | ClustersV1, move?: Move): TemplateResult {
  const matrix = "cells" in p ? p : null;
  const pool = "pool" in p && p.pool;
  const targets = "cells" in p ? p.cells.slice(0, 81) : p.groups.slice(0, 50);
  const items = p.items.slice(0, 200);
  const names = new Map(targets.map((d) => [d.id, d.label]));
  const valid = names.size === targets.length && !names.has("") && (!matrix ||
    (matrix.rows.length > 0 && matrix.rows.length <= 9 && matrix.columns.length > 0 && matrix.columns.length <= 9 &&
     matrix.cells.length === matrix.rows.length * matrix.columns.length));
  if (!valid || items.some((c) => !c.id) || new Set(items.map((c) => c.id)).size !== items.length) {
    return html`<p role="alert">${t("cannotShowPart")}</p><ul>${items.map((c) => html`<li>${c.label} ${c.detail}</li>`)}</ul>`;
  }
  const waiting = p.waiting || t("unplaced");
  const selected = items.find((c) => c.id === el.selected);
  const votes = selected?.votes.slice(0, 200) ?? [];
  const destination = (c: Card) => names.has(c.destination) ? c.destination : "";
  const place = (id: string, target: string) => {
    const card = items.find((c) => c.id === id);
    if (card && destination(card) !== target && (!target || names.has(target))) move?.(id, target);
  };

  function card(c: Card): TemplateResult {
    const count = Math.min(200, c.votes.length);
    return html`<button type="button" class=${matrix || pool ? "hyc-chip" : "hyc-sticky"}
      aria-pressed=${c === selected} draggable=${move ? "true" : "false"}
      @click=${() => el.select(c === selected ? "" : c.id)}
      @dragstart=${(e: DragEvent) => {
        if (!move) return;
        el.dragging = c.id;
        e.dataTransfer?.setData("application/x-halyard-card", c.id);
      }}
      @dragend=${() => { el.dragging = ""; }}>
      ${c.label}${c.by ? html`<small>${c.by}</small>` : nothing}
      ${matrix && !destination(c) && matrix.total > 0 ? html`<small>${count} / ${matrix.total}</small>
        <progress aria-label=${t("votes", count)} max=${matrix.total} value=${count}></progress>` : nothing}
    </button>`;
  }

  function zone(id: string, caption: string, tone = "neutral"): TemplateResult {
    const here = items.filter((c) => destination(c) === id);
    const count = id && matrix ? votes.filter((v) => v === id).length : 0;
    const over = (e: DragEvent) => {
      if (!el.dragging || !move) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).classList.add("hyc-over");
    };
    const leave = (e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove("hyc-over");
    return html`<section class="hyc-zone hy-tone--${knownTone(tone)}" aria-label=${caption}
      @dragover=${over} @dragleave=${leave} @drop=${(e: DragEvent) => {
        leave(e);
        if (!el.dragging || !move) return;
        e.preventDefault();
        const source = el.dragging;
        el.dragging = "";
        place(source, id);
      }}>
      ${!id || !matrix ? html`<strong>${caption} (${here.length})</strong>` : html`<small>${caption}</small>`}
      <div class="hyc-sort-items">${repeat(here, (c) => c.id, card)}</div>
      ${count ? html`<span class="hyc-votes" role="img" aria-label=${t("votes", count)}>
        ${Array.from({ length: Math.min(count, 12) }, (_, i) => html`<i class=${i === 0 && selected?.mine === id ? "mine" : ""}></i>`)}
        ${count > 12 ? "+" + (count - 12) : nothing}</span>` : nothing}
    </section>`;
  }

  const details = selected ? html`<section class="hyc-selected" aria-live="polite">
    <strong>${selected.label}</strong>
    ${matrix ? html`<div>${t("votes", votes.length)} · ${names.get(selected.destination) ?? waiting}</div>` : nothing}
    ${selected.detail ? html`<p>${selected.detail}</p>` : nothing}
    ${move ? html`<label>${t("moveToZone")}
      <select data-destination=${destination(selected)} @change=${(e: Event) => {
        const input = e.currentTarget as HTMLSelectElement;
        place(selected.id, input.value);
        input.value = destination(selected);
      }}>
        ${[{ id: "", label: waiting }, ...targets].map((d) => html`<option value=${d.id}>${d.label}</option>`)}
      </select></label>` : nothing}
  </section>` : nothing;
  return html`<div class="hyc-sorting">
    ${label ? html`<h2>${label}</h2>` : nothing}
    ${matrix ? html`<div class="hyc-matrix">
      <div class="hyc-axes">
        <div>↑ ${matrix.y} · ${matrix.x} →</div>
        <div class="hyc-cells" style=${"--columns:" + matrix.columns.length}>
          ${matrix.rows.map((row, i) => html`<span class="hyc-y">${row}</span>
            ${matrix.columns.map((_, j) => {
              const d = targets[i * matrix.columns.length + j]!;
              return zone(d.id, d.label, d.tone);
            })}`)}
          <span></span>${matrix.columns.map((col) => html`<span>${col}</span>`)}
        </div>
      </div>
      <div>${zone("", waiting)}${details}</div>
    </div>` : pool ? html`<div class="hyc-pool">
      <div>${targets.map((d) => zone(d.id, d.label, d.tone))}</div>
      <div>${zone("", waiting)}${details}</div>
    </div>` : html`${zone("", waiting)}${details}
      <div class="hyc-clusters">${targets.map((d) => zone(d.id, d.label, d.tone))}</div>`}
  </div>`;
}
