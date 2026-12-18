import { tabbedBody } from "./tabs-view";
import { validPath, type Block, type TreeNode } from "@sourcehaven/halyard";
import { itemName, labelOf } from "./names";
import { plainClick, type Host, type Renderers } from "@sourcehaven/halyard/lit";
import { html, nothing, type TemplateResult } from "lit";
import { styleMap } from "lit/directives/style-map.js";
import { claimedActions } from "./claims";
import { splitForms } from "./forms";
import { decorations } from "./decor";
import { drawBlock, splitLead } from "./draw";
import { actionBar, commentActionOf, decorBox, fieldControls, fieldOpenLink, fieldValue, icon, lensFrame, toneMark } from "./ui";
import { scaleStyle } from "./palette";
import { firstNavigation, isNavigation, PageIndex, viewOf, type ViewContext } from "./view";
import { spanOf } from "./layout";
import { blockProps, CHECK_OK, checkLens, decodeDashboardV1, lookOf, markupProps, T } from "./vocab";
import { textOf } from "./format";
import { t } from "./i18n";


interface Tile {
  node: TreeNode;
  span: number;
  row: number;
  col: number;
}

/**
 * Fills tiles row by row: a tile spans its colspan@1 columns for the wide
 * class, as the grid has a fixed column count, clamped to the grid; one
 * that does not fit starts a new row.
 */
function layoutTiles(root: TreeNode, cols: number): Tile[] {
  const out: Tile[] = [];
  let row = 1;
  let col = 1;
  for (const n of root.children) {
    if (!n.markup) continue;
    const span = Math.min(cols, spanOf(n.markup.decor, "wide"));
    if (col + span - 1 > cols) {
      row++;
      col = 1;
    }
    out.push({ node: n, span, row, col });
    col += span;
  }
  return out;
}

/** The first block-level navigation action of b and the URL it leads to, or null. */
function blockNav(view: ViewContext, b: Block): { action: ReturnType<typeof firstNavigation>; url: string | null } {
  const action = firstNavigation(view.resolver.blockActions(b.id).filter((a) => a.scope.level === "block"));
  const to = action ? view.resolver.fill(action, b.id) : null;
  return { action, url: to ? view.href(to) : null };
}

/**
 * One cell of a tile table: its field actions, as in a table (vocabulary 5,
 * 11.3). They apply only where the row's class lists the field in `edit`.
 * A first navigation action with a URL is a link on the value, such as a
 * matrix count that opens the filtered list; other first actions are the
 * value as a button. A cell without one, or whose navigation path breaks
 * the core path rules, is its value.
 */
function tileCell(view: ViewContext, b: Block, value: string, look: ReturnType<typeof lookOf>, c: { field: string; label: string }): TemplateResult {
  const actions = view.resolver.fieldActions(b.id, c.field);
  const first = actions[0];
  const perf = { subject: b.id, field: c.field };
  const name = `${itemName(b)}, ${c.label}: ${value || "—"}`;
  const to = first && isNavigation(first) ? view.resolver.fill(first, b.id) : null;
  // A navigation whose path breaks the core path rules (10.1) is not offered.
  if (!first || (isNavigation(first) && !(to && validPath(to)))) return fieldValue(value, look);
  const url = to ? view.href(to) : null;
  const follow = (e: MouseEvent): void => {
    if (!plainClick(e)) return;
    e.preventDefault();
    view.run(first, perf);
  };
  const rest = actionBar(view, actions.slice(1), perf, true, c.label);
  if (url) {
    return html`<a class="hy-tile-cell-link" href=${url} title=${first.label} aria-label=${name} data-action=${first.id} @click=${follow}
      >${fieldValue(value || "—", value ? look : undefined, true)}</a>${fieldOpenLink(look, value)}${rest}`;
  }
  if (isNavigation(first)) {
    return html`<button type="button" class="hy-tile-cell-link" title=${first.label} aria-label=${name} data-action=${first.id} @click=${follow}
      >${fieldValue(value || "—", value ? look : undefined, true)}</button>${fieldOpenLink(look, value)}${rest}`;
  }
  return fieldControls(view, value, look, actions, perf, c.label);
}

/**
 * The blocks of one tile. Rows only are a compact table, as the SPA's table
 * cards: the title column links to the row's navigation action (a button
 * when there is no URL), then one column per field with its field actions
 * (vocabulary 11.3). Other blocks draw with their own views.
 */
function tileBody(view: ViewContext, blocks: Block[]): TemplateResult {
  const rows = blocks.length > 0 && blocks.every((b) => b.type === T.record);
  if (!rows) return html`${blocks.map((b) => drawBlock(view, b))}`;
  const seen = new Map<string, string>();
  for (const b of blocks) for (const f of blockProps(b).fields) if (f.field && !seen.has(f.field) && (!b.label || f.value !== b.label)) seen.set(f.field, f.label || f.field);
  // At most 50 columns (vocabulary 13).
  const columns = [...seen].slice(0, 50).map(([field, label]) => ({ field, label }));
  // The table scrolls inside its tile, so many or wide columns never widen the dashboard.
  return html`<div class="hy-tile-scroll"><table class="hy-tile-table">
    <thead>
      <tr>
        <th scope="col">${t("title")}</th>
        ${columns.map((c) => html`<th scope="col">${c.label}</th>`)}
      </tr>
    </thead>
    <tbody>
      ${blocks.map((b) => {
        const p = blockProps(b);
        const { action, url } = blockNav(view, b);
        const follow = (e: MouseEvent): void => {
          if (!action || !plainClick(e)) return;
          e.preventDefault();
          view.run(action, { subject: b.id });
        };
        return html`<tr data-hy-block=${b.id} tabindex="0" @focus=${() => view.select(b.id)}>
          <th scope="row">${url
            ? html`<a class="hy-tile-link" href=${url} @click=${follow}>${itemName(b)}</a>`
            : action
              ? html`<button type="button" class="hy-tile-link" @click=${follow}>${itemName(b)}</button>`
              : html`<span>${labelOf(b)}</span>`}</th>
          ${columns.map((c) => {
            // A cell on a scale (vocabulary 2.2), such as a risk matrix cell, takes the scale's colours as a whole.
            const look = lookOf(p, c.field);
            const scaled = look.scale ? scaleStyle(look.scale) : "";
            return html`<td data-field=${c.field} class=${scaled ? "hyc-scale hy-cell-scale" : nothing} style=${scaled || nothing} data-step=${scaled ? look.scale!.step : nothing}
              >${tileCell(view, b, textOf(p.fields.find((f) => f.field === c.field)), scaled ? { ...look, scale: undefined } : look, c)}</td>`;
          })}
        </tr>`;
      })}
    </tbody>
  </table></div>`;
}

/**
 * One tile: its heading with actions, the corner arrow for its first
 * navigation action, and its blocks. The arrow is a real link; without a
 * URL (memory routing) it is a button.
 */
function tile(view: ViewContext, t: Tile): TemplateResult {
  const m = t.node.markup!;
  const title = labelOf(m);
  const all = view.resolver.markupActions(m.id);
  // A comment action is never the card's arrow (vocabulary 5.5).
  const comments = commentActionOf(m, all);
  const open = firstNavigation(all.filter((a) => a !== comments));
  const to = open ? view.resolver.fill(open, m.id) : null;
  const url = to ? view.href(to) : null;
  const rest = all.filter((a) => a !== open);
  const follow = (e: MouseEvent): void => {
    if (!open || !plainClick(e)) return;
    e.preventDefault();
    view.run(open, { subject: m.id });
  };
  const grid = { gridColumn: `${t.col} / span ${t.span}`, gridRow: String(t.row) };
  return html`<div class="hy-tile-cell" data-grid=${`${t.row}/${t.col}/${t.span}`} style=${styleMap(grid)}>
    ${decorBox(
      decorations("markup", m.kind, m.decor),
      html`<section class="hy-tile hy-tone--${markupProps(m).tone}" data-hy-markup=${m.id}>
        <header class="hy-tile-head">
          <h2 class="hy-tile-title">${toneMark(markupProps(m).tone)}${title}</h2>
          ${actionBar(view, rest, { subject: m.id }, true, title)}
          ${!open
            ? nothing
            : url
              ? html`<a class="hy-tile-open" href=${url} title=${open.label} aria-label=${`${open.label}: ${title}`} data-action=${open.id} @click=${follow}
                  >${icon("arrow-up-right", 16)}</a>`
              : html`<button type="button" class="hy-tile-open" title=${open.label} aria-label=${`${open.label}: ${title}`} data-action=${open.id} @click=${follow}
                  >${icon("arrow-up-right", 16)}</button>`}
        </header>
        <div class="hy-tile-body">${tileBody(view, PageIndex.blocksIn(t.node))}</div>
      </section>`,
    )}
  </div>`;
}

/**
 * The `halyard-components.dashboard@1` lens: a grid `columns` wide of `halyard-components.group@1` cards, filled
 * row by row in page order (vocabulary 11.3). Blocks outside a tile follow
 * the grid.
 */
function dashboard(host: Host, all: TreeNode): TemplateResult {
  const view = viewOf(host);
  const { root: body, lead } = splitLead(view, all);
  const { root, forms } = splitForms(view, body, () => false);
  const cols = Math.min(4, Math.max(1, decodeDashboardV1(view.page.props ?? {}).value.columns || 3));
  const grid = (node: TreeNode) => {
    const loose = node.children.filter((n) => n.block);
    return html`<div class="hy-dashboard" style=${styleMap({ "--hy-dash-cols": String(cols) })}>
      ${layoutTiles(node, cols).map((t) => tile(view, t))}
      ${loose.length ? html`<div class="hy-tile-loose">${loose.map((n) => drawBlock(view, n.block!))}</div>` : nothing}
    </div>`;
  };
  return lensFrame(view, T.dashboard, html`${tabbedBody(view, root, (node) => html`${lead}${forms}${grid(node)}`)}`);
}

/** Registers the `halyard-components.dashboard@1` lens. */
export function registerDashboard(r: Renderers): void {
  r.lens(T.dashboard, decodeDashboardV1, (it) => dashboard(it.host, it.root), {
    check: (page) => checkLens(page) === CHECK_OK,
    claims: (page) => claimedActions(T.dashboard, page),
  });
}
