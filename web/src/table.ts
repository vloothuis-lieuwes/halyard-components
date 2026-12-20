import { movePicker } from "./placement";
import { type Action, type Block, type TreeNode } from "@sourcehaven/halyard";
import { itemName, labelOf } from "./names";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { claimedActions, sortInput } from "./claims";
import { isQuickAdd, submitForm, applyQuery, type PageForm } from "./forms";
import { decorClasses, decorations } from "./decor";
import { plainClick } from "@sourcehaven/halyard/lit";
import { defineOnce, StateElement, splitLead } from "./draw";
import { initialValue, ordered, startDrag, upperHalf } from "./lensparts";
import { toolbarForms } from "./filters";
import { tabbedBody } from "./tabs-view";
import { actionBar, chooseBox, fieldControls, fieldOpenLink, icon, lensFrame, markupHead, thumbnail, toneMark } from "./ui";
import type { HycCellEdit } from "./celledit";
import "./celledit";
import { firstNavigation, gestureOf, PageIndex, problemsAbout, viewOf, type ViewContext } from "./view";
import { actionEdit, blockProps, CHECK_OK, checkLens, columns, decodeTableV1, editStart, lookOf, T, type Column } from "./vocab";
import { textOf } from "./format";
import { t } from "./i18n";
import { msg } from "@sourcehaven/halyard/lit";

/** The most rows "select all" chooses. */
const SELECT_ALL_CAP = 500;

/** The state of a table: the quick-add row and the manual-order drag. */
export class TableElement extends StateElement {
  adding = false;
  addText = "";
  addingNow = false;
  addRevision = 0;
  dragId = "";
  moving = "";
  dropAt: { group: string; before: string } | null = null;
  /** The ids of the collapsed group headings. */
  collapsed = new Set<string>();

  private key = "";
  hiddenFields = new Set<string>();
  private widths = new Map<string, number>();

  restore(path: string): void {
    const key = this.closest("[data-table-preferences]") ? "hy-table:" + path.split("?")[0] : "";
    if (key === this.key) return;
    this.key = key;
    this.widths.clear();
    this.hiddenFields.clear();
    this.collapsed.clear();
    if (!key) return;
    try {
      const state = JSON.parse(localStorage.getItem(key) || "{}");
      for (const [field, width] of Object.entries(state.widths ?? {})) {
        if (typeof width === "number" && width >= 80 && width <= 900) this.widths.set(field, width);
      }
      for (const field of state.hidden ?? []) if (typeof field === "string") this.hiddenFields.add(field);
      for (const id of state.groups ?? []) if (typeof id === "string") this.collapsed.add(id);
    } catch { /* Storage is optional. */ }
  }

  private save(): void {
    if (!this.key) return;
    try {
      localStorage.setItem(this.key, JSON.stringify({ hidden: [...this.hiddenFields], widths: Object.fromEntries(this.widths), groups: [...this.collapsed] }));
    } catch { /* Continue with in-memory settings. */ }
  }

  columnChooser(cols: Column[]) {
    if (!this.key || !cols.length) return nothing;
    const commit = () => { this.save(); this.requestUpdate(); };
    return html`<button type="button" class="hy-icon-button" aria-label=${t("columns")} title=${t("columns")}
        @click=${(e: Event) => ((e.currentTarget as HTMLElement).nextElementSibling as HTMLDialogElement).showModal()}>
        ${icon("columns", 16)}</button>
      <dialog closedby="any" class="hy-dialog hy-columns" aria-label=${t("columns")}>
        <strong>${t("columns")}</strong>
        ${cols.map(c => html`<label><input type="checkbox" .checked=${live(!this.hiddenFields.has(c.field))}
          @change=${(e: Event) => {
            if ((e.target as HTMLInputElement).checked) this.hiddenFields.delete(c.field);
            else this.hiddenFields.add(c.field);
            commit();
          }} />${c.label || c.field}</label>`)}
        <form method="dialog" class="hy-buttons">
          <button type="button" @click=${() => { this.hiddenFields.clear(); this.widths.clear(); commit(); }}>${t("resetColumns")}</button>
          <button type="submit">${msg("close")}</button>
        </form>
      </dialog>`;
  }

  size(field: string): string {
    const w = this.widths.get(field);
    return w ? `width:${w}px;min-width:${w}px;max-width:${w}px` : "";
  }

  grip(field: string, label: string) {
    if (!this.key) return nothing;
    const change = (width?: number) => {
      if (width === undefined) this.widths.delete(field);
      else this.widths.set(field, Math.max(80, Math.min(900, width)));
      this.requestUpdate();
    };
    return html`<span class="hy-column-grip" role="separator" aria-orientation="vertical" tabindex="0"
      aria-label=${label} aria-valuemin="80" aria-valuemax="900" aria-valuenow=${this.widths.get(field) ?? 160}
      @dblclick=${() => { change(); this.save(); }}
      @keydown=${(e: KeyboardEvent) => {
        if (!["ArrowLeft", "ArrowRight", "Home"].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        change(e.key === "Home" ? undefined : (e.currentTarget as HTMLElement).parentElement!.offsetWidth + (e.key === "ArrowLeft" ? -16 : 16));
        this.save();
      }}
      @pointerdown=${(e: PointerEvent) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const grip = e.currentTarget as HTMLElement;
        const start = grip.parentElement!.offsetWidth;
        grip.setPointerCapture(e.pointerId);
        grip.onpointermove = move => change(start + move.clientX - e.clientX);
        grip.onlostpointercapture = () => { grip.onpointermove = null; this.save(); };
      }}></span>`;
  }

  toggleGroup(id: string): void {
    if (!this.collapsed.delete(id)) this.collapsed.add(id);
    this.save();
    this.requestUpdate();
  }

  endDrag(): void {
    this.dragId = "";
    this.dropAt = null;
    this.requestUpdate();
  }
}
defineOnce("hyc-table", TableElement);

type Line = { kind: "group"; node: TreeNode; depth: number; shown: number; within: string[] } | { kind: "row"; block: Block; group: string; within: string[] };

/** The group headings and rows of a subtree, in tree order. */
function linesOf(root: TreeNode): Line[] {
  const out: Line[] = [];
  // within lists the group headings above a line, so a collapsed heading hides it.
  const walk = (n: TreeNode, depth: number, group: string, within: string[]): void => {
    for (const c of n.children) {
      if (c.markup) {
        const at = out.length;
        out.push({ kind: "group", node: c, depth, shown: 0, within });
        walk(c, depth + 1, c.markup.id, [...within, c.markup.id]);
        (out[at] as Extract<Line, { kind: "group" }>).shown = out.slice(at).filter((l) => l.kind === "row").length;
      } else if (c.block) out.push({ kind: "row", block: c.block, group, within });
    }
  };
  walk(root, 0, "", []);
  return out;
}

/**
 * The `halyard-components.table@1` lens: rows (record@1 or entry@1) under the page's `columns`
 * prop, with optional group headings. The title is a real link to the
 * row's first navigation action. With bulk actions on the page, rows have
 * checkboxes. When a drop action with a `before` input applies, rows have
 * a drag handle to order them by hand within or between groups. The
 * page's sort input is the column headers, and a one-text-input submit is
 * the "+ Add" row under the table. The page's query forms are a toolbar
 * above it: search, sort, and "+ Filter" with a popover per input. Group
 * headings collapse and select all of their rows.
 */
function table(view: ViewContext, root: TreeNode, forms: readonly PageForm[], el: TableElement): TemplateResult {
  const page = view.page;
  el.restore(page.path);
  const resolver = view.resolver;
  const lines = linesOf(root);
  const rows = PageIndex.blocksIn(root);
  const allCols = columns(page) ?? [];

  // A first column whose cells repeat every row's label is the title column: its heading names the title, and it is not drawn twice.
  const first = allCols[0];
  const titleCol: Column | null =
    first && rows.length > 0 && rows.every((b) => !!b.label && (blockProps(b).fields.find((f) => f.field === first.field)?.value ?? "") === b.label) ? first : null;
  const cols = titleCol ? allCols.slice(1) : allCols;
  const visibleCount = cols.filter(c => !el.hiddenFields.has(c.field)).length;
  const titleField = titleCol?.field ?? "title";
  const titleLabel = titleCol ? titleCol.label || titleCol.field : t("title");

  // Sortable headers: the page's sort query input, by column field; a click cycles ascending, descending, default.
  const sorter = sortInput(forms, [titleField, ...cols.map((c) => c.field)]);
  const sortValue = sorter ? String(initialValue(sorter.input) ?? "") : "";
  const sortDir = (field: string): "asc" | "desc" | "" => (sortValue === field ? "asc" : sortValue === `-${field}` ? "desc" : "");
  const ariaSort = (field: string): string | typeof nothing => {
    const d = sortDir(field);
    return d === "asc" ? "ascending" : d === "desc" ? "descending" : nothing;
  };
  const sortBy = (field: string): void => {
    if (!sorter || !sorter.fields.has(field)) return;
    const has = (v: string): boolean => sorter.input.choices.some((c) => c.value === v);
    const d = sortDir(field);
    const next = d === "" ? (has(field) ? field : `-${field}`) : d === "asc" && has(`-${field}`) ? `-${field}` : "";
    applyQuery(view, sorter.form, { [sorter.input.name]: next });
  };
  const heading = (field: string, label: string): TemplateResult =>
    sorter?.fields.has(field)
      ? html`<button type="button" class="hy-sort" data-sort=${sortDir(field) || nothing} @click=${() => sortBy(field)}>${label}${sortDir(field)
          ? icon(sortDir(field) === "asc" ? "arrow-up" : "arrow-down", 12)
          : nothing}</button>`
      : html`${label}`;

  // Quick add.
  const quickAdd = forms.find(isQuickAdd) ?? null;
  const startAdd = (): void => {
    el.adding = true;
    el.requestUpdate();
    void el.updateComplete.then(() => el.querySelector<HTMLInputElement>(".hy-quick-add input")?.focus());
  };
  const submitAdd = async (e: Event): Promise<void> => {
    e.preventDefault();
    const text = el.addText.trim();
    if (!quickAdd || !text || el.addingNow) return;
    const revision = el.addRevision;
    el.addingNow = true;
    el.requestUpdate();
    try {
      const out = await submitForm(view, quickAdd, { [quickAdd.fields[0]!.name]: text });
      if (out?.outcome === "stored" && revision === el.addRevision) el.addText = "";
    } finally {
      el.addingNow = false;
      el.requestUpdate();
    }
  };
  const stopAdd = (): void => {
    el.adding = false;
    el.requestUpdate();
  };

  // Rows.
  const nav = (b: Block): Action | undefined => firstNavigation(resolver.blockActions(b.id).filter((a) => a.scope.level === "block"));
  const href = (b: Block): string | null => {
    const a = nav(b);
    const to = a ? resolver.fill(a, b.id) : null;
    return to ? view.href(to) : null;
  };
  const follow = (e: MouseEvent, b: Block): void => {
    const a = nav(b);
    if (!a) return;
    e.stopPropagation();
    if (!plainClick(e)) return;
    e.preventDefault();
    view.run(a, { subject: b.id });
  };

  // Bulk choice.
  const selecting = view.manyActions.length > 0;
  const shown = lines.filter((l) => !l.within.some((g) => el.collapsed.has(g)));
  const rowIds = shown.flatMap((l) => (l.kind === "row" ? [l.block.id] : []));
  // Select-all takes the selectable rows of the selection's key, or of the first selectable row's key (spec 6.8).
  const allKey = view.chosenKey ?? rowIds.map((id) => view.selectKey(id)).find((k) => k !== null) ?? null;
  const allRows = allKey === null ? [] : rowIds.filter((id) => view.selectKey(id) === allKey);
  const selectedCount = allRows.filter(id => view.chosen.includes(id)).length;
  const allChosen = selectedCount > 0 && selectedCount === allRows.length;
  // Select-all replaces the choice with those rows of this table, as the SPA does.
  const toggleAll = (on: boolean): void => {
    const rows = new Set(on ? allRows.slice(0, SELECT_ALL_CAP) : []);
    for (const id of [...view.chosen]) if (!rows.has(id)) view.choose(id, false);
    for (const id of rows) if (!view.chosen.includes(id)) view.choose(id, true);
  };
  // A group's select-all adds or removes its rows and keeps the rest of the choice.
  const toggleGroup = (ids: string[], on: boolean): void => {
    for (const id of ids.slice(0, SELECT_ALL_CAP)) if (view.chosen.includes(id) !== on) view.choose(id, on);
  };

  // Manual order.
  const orderAction = (id: string, target: string): Action | null => {
    const a = resolver.dropAction(id, target);
    return a && ordered(a) ? a : null;
  };
  const orderable = (b: Block): boolean =>
    (page.actions ?? []).some((a) => gestureOf(a) === "drop" && ordered(a) && resolver.dropTargets(a.id, b.id).length > 0);
  const groupRows = (group: string): string[] => {
    const n = lines.find((l) => l.kind === "group" && l.node.markup!.id === group);
    return n && n.kind === "group" ? PageIndex.blocksIn(n.node).map((b) => b.id) : [];
  };
  const setDropAt = (at: { group: string; before: string }): void => {
    if (el.dropAt?.group === at.group && el.dropAt.before === at.before) return;
    el.dropAt = at;
    el.requestUpdate();
  };
  const dragStart = (e: DragEvent, b: Block): void => {
    el.dragId = b.id;
    const row = (e.currentTarget as HTMLElement).closest("tr");
    startDrag(e, b.id, row ?? (e.currentTarget as HTMLElement));
    el.requestUpdate();
  };
  const overRow = (e: DragEvent, b: Block, group: string): void => {
    if (!el.dragId || !group || !orderAction(el.dragId, group)) return;
    e.preventDefault();
    const list = groupRows(group);
    setDropAt({ group, before: upperHalf(e, e.currentTarget as HTMLElement) ? b.id : (list[list.indexOf(b.id) + 1] ?? "") });
  };
  const overGroup = (e: DragEvent, group: string): void => {
    if (!el.dragId || !orderAction(el.dragId, group)) return;
    e.preventDefault();
    setDropAt({ group, before: groupRows(group)[0] ?? "" });
  };
  const drop = (e: DragEvent): void => {
    const id = el.dragId;
    const at = el.dropAt;
    el.endDrag();
    if (!id || !at) return;
    e.preventDefault();
    const a = orderAction(id, at.group);
    if (!a) return;
    const list = groupRows(at.group);
    const before = at.before === id ? (list[list.indexOf(id) + 1] ?? "") : at.before;
    view.run(a, { subject: id, target: at.group, values: { before } });
  };

  // A group heading: a collapse control, select-all of its rows, and the heading with its tone and count.
  const groupLine = (l: Extract<Line, { kind: "group" }>): TemplateResult => {
    const m = l.node.markup!;
    const folded = el.collapsed.has(m.id);
    const cls = ["hy-table-group", folded ? "hy-collapsed" : "", ...decorClasses(decorations("markup", m.kind, m.decor))];
    const ids = allKey === null ? [] : PageIndex.blocksIn(l.node).map((b) => b.id).filter((id) => view.selectKey(id) === allKey);
    const all = ids.length > 0 && ids.every((id) => view.chosen.includes(id));
    const name = itemName(m);
    return html`<tr class=${cls.filter(Boolean).join(" ")} data-depth=${l.depth} data-hy-markup=${m.id} @dragover=${(e: DragEvent) => overGroup(e, m.id)}>
      ${selecting
        ? html`<td class="hy-col-check"><input type="checkbox" .checked=${live(all)} ?disabled=${ids.length === 0} aria-label=${t("selectAllIn", name)}
            @change=${(e: Event) => toggleGroup(ids, (e.target as HTMLInputElement).checked)} /></td>`
        : nothing}
      <th colspan=${visibleCount + 2} scope="rowgroup">
        <div class="hy-table-group-head">
          <button type="button" class="hy-icon-button hy-group-toggle" aria-expanded=${folded ? "false" : "true"} aria-label=${folded ? t("expand", name) : t("collapse", name)}
            @click=${() => el.toggleGroup(m.id)}>${icon(folded ? "chevron-right" : "chevron-down", 14)}</button>
          ${markupHead(view, m, { shown: l.shown, level: 3 })}
        </div>
      </th>
    </tr>`;
  };

  // A cell: an inline edit's input (vocabulary 5.2), or the value with its field actions.
  const cell = (b: Block, p: ReturnType<typeof blockProps>, c: Column, row: number, col: number): TemplateResult => {
    const f = p.fields.find((x) => x.field === c.field);
    const actions = resolver.fieldActions(b.id, c.field);
    const edit = actions[0] ? actionEdit(actions[0]) : null;
    const problems = problemsAbout(view.problems, b.id, c.field).map((x) => html`<span class="hy-field-problem" role="alert">${x.detail || x.code}</span>`);
    if (!edit) {
      return html`${fieldControls(view, textOf(f), lookOf(p, c.field), actions, { subject: b.id, field: c.field }, c.label)}${problems}`;
    }
    const look = lookOf(p, c.field);
    return html`<hyc-cell-edit data-row=${row} data-col=${col} .view=${view} .action=${actions[0]} .edit=${edit} .subject=${b.id} .field=${c.field}
        .start=${editStart(edit, f)} .label=${`${itemName(b)} ${c.label || c.field}`}></hyc-cell-edit>${fieldOpenLink(look, textOf(f))}${actionBar(view, actions.slice(1), { subject: b.id, field: c.field }, true, c.label)}${problems}`;
  };

  // A row with an inline edit shows a problem at /values/value at the cell that sent it.
  const editable = (b: Block): boolean => allCols.some((c) => {
    const a = resolver.fieldActions(b.id, c.field)[0];
    return !!a && actionEdit(a) !== null;
  });

  const rowLine = (b: Block, group: string, row: number): TemplateResult => {
    const p = blockProps(b);
    const chosen = view.chosen.includes(b.id);
    const url = href(b);
    const navAction = url ? nav(b) : undefined;
    const titleAction = titleCol && resolver.fieldActions(b.id, titleField)[0];
    const editTitle = titleCol && titleAction && actionEdit(titleAction);
    const cls = [
      "hy-row",
      `hy-tone--${p.tone}`,
      ...decorClasses(decorations("block", b.type, b.decor)),
      el.dropAt && el.dropAt.group === group && el.dropAt.before === b.id && el.dragId !== b.id ? "hy-drop-top" : "",
      view.selected === b.id ? "hy-selected" : "",
      view.busy(b.id) ? "hy-busy" : "",
      chosen ? "hy-chosen" : "",
      el.dragId === b.id ? "hy-drag-source" : "",
    ];
    return html`<tr class=${cls.filter(Boolean).join(" ")} tabindex="0" data-hy-block=${b.id}
      @keydown=${(e: KeyboardEvent) => {
        if (e.target !== e.currentTarget || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === "F2") {
          const first = (e.currentTarget as HTMLElement).querySelector<HycCellEdit>(":is(td,th):not([hidden]) > hyc-cell-edit, .hy-editable-title hyc-cell-edit");
          if (!first) return;
          first.focusInput();
        } else if (e.key === " " && selecting && view.fits(b.id)) {
          view.chooseFrom(b.id, !chosen, e.shiftKey, rowIds);
        } else return;
        e.preventDefault();
        e.stopPropagation();
      }}
      @focus=${() => view.select(b.id)} @click=${(e: Event) => (e.currentTarget as HTMLElement).focus()}
      @dragover=${(e: DragEvent) => overRow(e, b, group)}>
      ${selecting
        ? html`<td class="hy-col-check">${chooseBox(view, b, rowIds)}</td>`
        : nothing}
      <th scope="row" class="hy-col-title">
        ${orderable(b)
          ? html`<button type="button" class="hy-drag-handle" draggable="true" aria-label=${t("move", itemName(b))} aria-haspopup="dialog"
              @click=${(e: Event) => { e.stopPropagation(); el.moving = b.id; el.requestUpdate(); }}
              @dragstart=${(e: DragEvent) => dragStart(e, b)}>${icon("grip-vertical", 14)}</button>`
          : nothing}
        ${thumbnail(view, p.thumb)}
        ${toneMark(p.tone)}
        ${p.key ? html`<span class="hy-key">${p.key}</span>` : nothing}
        ${editTitle ? html`<div class="hy-editable-title">
          ${cell(b, p, titleCol, row, -1)}
          ${url ? html`<a class="hy-title-link" href=${url} aria-label=${itemName(b)}
            @click=${(e: MouseEvent) => follow(e, b)}>${icon("arrow-up-right", 16)}</a>` : nothing}
        </div>` : url ? html`<a class="hy-title-link" href=${url} @click=${(e: MouseEvent) => follow(e, b)}>${itemName(b)}</a>` : html`<span>${labelOf(b)}</span>`}
        ${problemsAbout(view.problems, b.id).filter((x) => !(x.path === "/values/value" && editable(b))).map((x) => html`<span class="hy-block-problem" role="alert">${x.detail || x.code}</span>`)}
      </th>
      ${cols.map((c, i) => html`<td class="hy-align--${c.align}" data-field=${c.field} ?hidden=${el.hiddenFields.has(c.field)}>${cell(b, p, c, row, i)}</td>`)}
      <td class="hy-row-actions">${actionBar(view, resolver.blockActions(b.id).filter((a) => a !== navAction), { subject: b.id }, true)}</td>
    </tr>`;
  };

  // The visible lines, and each visible row's place, for moving between inline edits.
  const rowAt = new Map<string, number>();
  for (const l of shown) if (l.kind === "row") rowAt.set(l.block.id, rowAt.size);
  const addLabel = quickAdd ? quickAdd.fields[0]!.label || quickAdd.submit!.label : "";
  return html`${movePicker(view, el.moving, lines.flatMap((l) => l.kind === "group" ? [l.node.markup!.id] : []), "table",
    () => { el.moving = ""; el.requestUpdate(); })}<div class="hy-table-wrap">
    <table class="hy-table">
      <thead>
        <tr>
          ${selecting
            ? html`<th class="hy-col-check" scope="col"><input type="checkbox" .checked=${live(allChosen)} .indeterminate=${selectedCount > 0 && !allChosen} aria-label=${t("selectAll")} ?disabled=${allRows.length === 0}
                @change=${(e: Event) => toggleAll((e.target as HTMLInputElement).checked)} /></th>`
            : nothing}
          <th scope="col" class="hy-col-title" style=${el.size("@title")} aria-sort=${ariaSort(titleField)}>${heading(titleField, titleLabel)}${el.grip("@title", titleLabel)}</th>
          ${cols.map((c) => html`<th scope="col" ?hidden=${el.hiddenFields.has(c.field)} class="hy-align--${c.align}" style=${el.size(c.field)} aria-sort=${ariaSort(c.field)}>${heading(c.field, c.label || c.field)}${el.grip(c.field, c.label || c.field)}</th>`)}
          <th scope="col" class="hy-col-actions"><span class="hy-visually-hidden">${msg("actions")}</span>${el.columnChooser(cols)}</th>
        </tr>
      </thead>
      <tbody @drop=${drop} @dragend=${() => el.endDrag()}>
        ${repeat(shown, (l) => (l.kind === "group" ? `g:${l.node.markup!.id}` : `r:${l.block.id}`), (l) => (l.kind === "group" ? groupLine(l) : rowLine(l.block, l.group, rowAt.get(l.block.id) ?? 0)))}
      </tbody>
    </table>
    ${quickAdd
      ? html`<div class="hy-quick-add" data-action=${quickAdd.submit!.id}>
          ${el.adding
            ? html`<form aria-busy=${el.addingNow} @submit=${(e: Event) => void submitAdd(e)}>
                <input type="text" .value=${live(el.addText)} aria-label=${addLabel} placeholder=${addLabel}
                  @input=${(e: Event) => { el.addRevision++; el.addText = (e.target as HTMLInputElement).value; }}
                  @keydown=${(e: KeyboardEvent) => {
                    if (e.key !== "Escape" || e.isComposing) return;
                    e.stopPropagation();
                    e.preventDefault();
                    el.addText = "";
                    stopAdd();
                    void el.updateComplete.then(() => el.querySelector<HTMLButtonElement>(".hy-quick-add-button")?.focus());
                  }}
                  @blur=${() => !el.addText && stopAdd()} />
              </form>`
            : html`<button type="button" class="hy-quick-add-button" @click=${startAdd}>${icon("plus", 14)}${quickAdd.submit!.label}</button>`}
        </div>`
      : nothing}
  </div>`;
}

/** Registers the `halyard-components.table@1` lens. */
export function registerTable(r: Renderers): void {
  r.lens(
    T.table,
    decodeTableV1,
    (it) => {
      const view = viewOf(it.host);
      const fields = (columns(view.page) ?? []).map((c) => c.field);
      const { root: body, lead } = splitLead(view, it.root);
      const { root, forms, head } = toolbarForms(view, body, isQuickAdd, ["title", ...fields]);
      return lensFrame(
        view,
        T.table,
        html`${tabbedBody(view, root, (node) => html`${lead}${head}<hyc-table .draw=${(el: TableElement) => table(view, node, forms, el)}></hyc-table>`)}`,
      );
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.table, page) },
  );
}
