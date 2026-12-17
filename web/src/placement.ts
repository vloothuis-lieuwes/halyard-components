import type { Action } from "@sourcehaven/halyard";
import { msg } from "@sourcehaven/halyard/lit";
import { html, nothing } from "lit";
import { ref } from "lit/directives/ref.js";
import { t } from "./i18n";
import { ordered } from "./lensparts";
import type { ViewContext } from "./view";

/** A wall action explicitly lists the cards it accepts in the middle. */
export function onto(a: Action | null, source: string, card: string): boolean {
  const permitted = a?.props?.onto;
  return card !== source && Array.isArray(permitted) && permitted.includes(card);
}

interface Option {
  title: string;
  values?: Record<string, string>;
}

/** Build only while open. Use the same resolver and action as pointer drops. */
export function movePicker(view: ViewContext, source: string, groups: string[], mode: "board" | "wall" | "table", close: () => void) {
  if (!source || !view.index.blocks.has(source)) return nothing;
  const title = t("move", view.index.title(source));
  const options = groups.flatMap((target) => {
    const action = view.resolver.dropAction(source, target);
    if (!action || (mode === "table" && !ordered(action))) return [];
    const choices: Option[] = [];
    for (const id of view.index.blocks.keys()) {
      if (id === source || !view.index.ancestors(id).includes(target)) continue;
      const name = view.index.title(id);
      if (mode === "wall" && onto(action, source, id)) choices.push({ title: t("groupWith", name), values: { onto: id } });
      if (ordered(action)) choices.push({ title: t("moveBefore", name), values: { before: id } });
    }
    const label = view.index.title(target);
    choices.push(ordered(action) ? { title: t("atEnd"), values: { before: "" } } : { title: label });
    // Off-page destinations are opaque server choices. Do not invent a
    // neighbour from a different page or assume a fixed page size.
    const extra = action.props?.positions;
    if (ordered(action) && Array.isArray(extra)) for (const p of extra) {
      if (p?.target === target && typeof p.label === "string" && p.label && typeof p.value === "string" && p.value) {
        choices.push({ title: p.label, values: { position: p.value } });
      }
    }
    return [{ target, label, action, choices }];
  });
  const finish = (e: Event) => {
    (e.currentTarget as HTMLElement).closest("dialog")?.close?.();
    close();
  };
  const open = (el?: Element) => {
    if (el instanceof HTMLDialogElement) queueMicrotask(() => { if (el.isConnected && !el.open) el.showModal(); });
  };
  return html`<dialog class="hy-dialog hyc-placement" aria-label=${title} ${ref(open)}
      @cancel=${(e: Event) => { e.preventDefault(); finish(e); }}>
    <h2>${title}</h2>
    <button type="button" autofocus @click=${finish}>${msg("cancel")}</button>
    ${options.map(({ target, label, action, choices }) => html`
      <fieldset><legend>${label}</legend>
        ${choices.map(({ title, values }) => html`<button type="button" @click=${(e: Event) => {
          finish(e);
          if (view.host.resolver()?.dropAction(source, target) === action) {
            view.run(action, { subject: source, target, ...(values ? { values } : {}) });
          }
        }}>${title}</button>`)}
      </fieldset>`)}
  </dialog>`;
}
