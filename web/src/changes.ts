import type { Block } from "@sourcehaven/halyard";
import { html, nothing, type TemplateResult } from "lit";
import { cleanLine } from "./format";
import { t } from "./i18n";
import { actionBar } from "./ui";
import type { ViewContext } from "./view";
import type { Change, ChangesV1 } from "./vocab";

/** Limits of changes@1 (vocabulary 13). */
export const MAX_CHANGE_ROWS = 100;
export const MAX_CHANGE_LABEL = 200;
export const MAX_CHANGE_VALUE = 2000;

/** A server text cut to max characters, as one line without control or bidi characters. */
function clip(s: string, max: number): string {
  const one = cleanLine(s.replace(/[\r\n\u0085\u2028\u2029]+/g, " "));
  const chars = [...one];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : one;
}

/** One value: plain text in bidi isolation, "empty" when there is none, struck or marked as added. */
function value(s: string, mark: "del" | "ins"): TemplateResult {
  const text = clip(s, MAX_CHANGE_VALUE);
  if (!text) return html`<span class="hyc-change-empty">${t("changeEmpty")}</span>`;
  const hint = html`<span class="hy-visually-hidden">${t(mark === "del" ? "changeRemoved" : "changeAdded")}</span>`;
  return mark === "del" ? html`${hint}<del><bdi>${text}</bdi></del>` : html`${hint}<ins><bdi>${text}</bdi></ins>`;
}

/**
 * changes@1 (vocabulary 11.13): a table of fields with the value now and
 * the value they would get, captioned by the block's label. The input that
 * chooses the rows is a separate block, drawn after it.
 */
export function changesTable(view: ViewContext, block: Block, p: ChangesV1): TemplateResult {
  const rows: Change[] = p.rows.slice(0, MAX_CHANGE_ROWS);
  return html`<section class="hyc-changes" data-hy-block=${block.id} tabindex="-1" @focusin=${() => view.select(block.id)}>
    <table>
      ${block.label ? html`<caption>${block.label}</caption>` : nothing}
      <thead><tr><th scope="col">${t("changeField")}</th><th scope="col">${t("changeNow")}</th><th scope="col">${t("changeNew")}</th></tr></thead>
      <tbody>
        ${rows.map(
          (r) => html`<tr data-change=${r.key}>
            <th scope="row"><bdi>${clip(r.label, MAX_CHANGE_LABEL)}</bdi></th>
            <td data-label=${t("changeNow")}>${value(r.from, "del")}</td>
            <td data-label=${t("changeNew")}>${value(r.to, "ins")}</td>
          </tr>`,
        )}
      </tbody>
    </table>
    ${p.rows.length > MAX_CHANGE_ROWS ? html`<p class="hyc-change-cut">${t("nOfM", String(MAX_CHANGE_ROWS), String(p.rows.length))}</p>` : nothing}
    ${actionBar(view, view.resolver.blockActions(block.id), { subject: block.id }, true)}
  </section>`;
}
