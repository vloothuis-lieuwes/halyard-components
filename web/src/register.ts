import { expandOnly } from "./panel";
import { formPresentation } from "./conditions";
import { recurrence } from "./recurrence";
import { commentContent } from "./mark-content";
import { baseline, EDIT_CAP, MANY_CAP, NAV_CAP, UPLOAD_CAP, validPath } from "@sourcehaven/halyard";
import type { Markup, Page } from "@sourcehaven/halyard";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, nothing, type TemplateResult } from "lit";
import { registerBlocks } from "./blocks";
import { registerBoard } from "./board";
import { registerCalendar } from "./calendar-view";
import { registerCopy } from "./copy";
import { registerDashboard } from "./dashboard";
import { registerInputs } from "./inputs";
import { registerItem } from "./item";
import { registerMenu } from "./menu-view";
import { classOf, resolveClass } from "./layout";
import { placeGrid, placeStack } from "./place";
import { registerTable } from "./table";
import { registerTabs } from "./tabs-view";
import { registerThread } from "./thread";
import { applyColorVision, type ColorVision } from "./palette";
import { applyTheme, storedTheme } from "./theme";
import { registerTimeline } from "./timeline";
import { blockCard, decorBox, download, downloadFailed, icon, markupHead, titleThumb } from "./ui";
import { viewOf, type ViewContext } from "./view";
import * as v from "./vocab";
import { t } from "./i18n";

const ok = <P>(p: P): { value: P; problems: []; ok: true } => ({ value: p, problems: [], ok: true });

/** Host options of {@link registerComponents}. */
export interface ComponentOptions {
  /**
   * The colour vision palette (design palette-slots 5): `safe` draws slots
   * and scales in colours that stay apart under protanopia and
   * deuteranopia, with a shape before each slot tag. Browsers do not
   * report it, so the app sets it. It is written as `data-hyc-vision` on
   * the root element; an app with its own host element can call
   * `applyColorVision` on it instead. Left out, the attribute is not
   * touched.
   */
  colorVision?: ColorVision;
  /**
   * The fewest choices a multi-choice input draws as a list that opens;
   * fewer stay checkboxes. Default 5. A short toggle set, such as the days
   * of the week (at most 7 choices of at most 4 characters), stays
   * checkboxes. `Infinity` keeps checkboxes always.
   */
  multiChoiceListFrom?: number;
}

/**
 * Registers the renderers of the halyard-components vocabulary in r: the
 * manifest, every lens, block, markup kind, link kind and decoration this
 * package draws, and the `span` optimistic kind. Each module adds its own
 * types through the steps below.
 */
export function registerComponents(r: Renderers, opts: ComponentOptions = {}): Renderers {
  // The stored theme applies before the first page draws, with or without a theme switch.
  if (typeof document !== "undefined") applyTheme(storedTheme());
  if (opts.colorVision !== undefined) applyColorVision(opts.colorVision);
  r.vocabulary(v.manifest);
  r.formPresentation("halyard-components.conditions", formPresentation);
  r.input("longtext", recurrence, { format: "x-rrule" });
  r.markContent = commentContent;
  r.optimistic(v.OPTIMISTIC_SPAN, v.optimisticSpan);
  registerCards(r);
  registerMarkup(r);
  registerLinks(r);
  registerDecorations(r);
  registerRegions(r);
  registerBlocks(r);
  registerMenu(r);
  registerThread(r);
  registerBoard(r);
  registerTable(r);
  registerItem(r);
  registerTimeline(r);
  registerCalendar(r);
  registerDashboard(r);
  registerTabs(r);
  registerCopy(r);
  registerInputs(r, { multiChoiceListFrom: opts.multiChoiceListFrom });
  return r;
}

/** The card family: entry, record and text are drawn as cards outside a lens that places them. */
function registerCards(r: Renderers): void {
  r.block(v.T.entry, baseline.decodeEntryV1, (it) => blockCard(viewOf(it.host), it.block));
  r.block(v.T.record, v.decodeRecordV1, (it) => blockCard(viewOf(it.host), it.block));
  r.block(v.T.text, v.decodeTextV1, (it) => blockCard(viewOf(it.host), it.block));
}

const itemPages = new WeakMap<Page, boolean>();

/** Whether the item lens draws page: a page that fails its shape check is drawn as the outline. Kept per page, as each heading asks. */
function onItemPage(page: Page): boolean {
  let ok = itemPages.get(page);
  if (ok === undefined) itemPages.set(page, (ok = page.lens === v.T.item && v.checkLens(page) === v.CHECK_OK));
  return ok;
}

/** Markup kinds in the list layout: a heading with count, summary and actions. Lenses draw them their own way. */
function registerMarkup(r: Renderers): void {
  // The core draws the parts of a form with these, also on an item page (vocabulary 8.4).
  const part = (view: ViewContext, m: Markup): TemplateResult => markupHead(view, m, { implied: v.isImplied(m.decor) && onItemPage(view.page) });
  r.markup(v.T.section, baseline.decodeSectionV1, (it) => part(viewOf(it.host), it.markup));
  r.markup(v.T.group, v.decodeGroupV1, (it) => part(viewOf(it.host), it.markup));
  r.markup(v.T.tab, v.decodeTabV1, (it) => markupHead(viewOf(it.host), it.markup));
  // An aside outside the item lens is drawn in place: a heading with its actions when labelled (vocabulary 11.9).
  r.markup(v.T.aside, v.decodeAsideV1, (it) => markupHead(viewOf(it.host), it.markup));
  // Layout kinds (vocabulary 16): a header only when labelled. The core
  // library draws the children in block order; place.ts says where each
  // goes, and the stylesheet picks the size class from the container's
  // width. The raw props pass through, so a plain value such as
  // `"cols": 2` works as well as the object per class.
  r.markup(v.T.stack, v.decodeStackV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.markup(v.T.grid, v.decodeGridV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.place(v.T.stack, ok, (it) => placeStack(it.props, it.children));
  r.place(v.T.grid, ok, (it) => placeGrid(it.props, it.children));
}

/** Link kinds: depends as a plain link, download as a download control (vocabulary 4). */
function registerLinks(r: Renderers): void {
  r.link(v.T.depends, v.decodeDependsV1);
  r.link(v.T.download, v.decodeDownloadV1, (it) => {
    // A download with a path the client may not follow is left out (vocabulary 4).
    if (!validPath(it.props.path)) return html``;
    const view = viewOf(it.host);
    return html`<button type="button" class="hy-download" data-link=${it.link.id} @click=${() => void download(view, it.link)}>${icon("download", 14)}${it.to}</button>
      ${downloadFailed(view, it.link.id) ? html`<span class="hy-field-problem" role="alert">${t("downloadFailed")}</span>` : nothing}`;
  });
}

/** Region types: where each draws and how navigation from it works. */
function registerRegions(r: Renderers): void {
  r.region(v.T.area, {
    placement: "trailing", rule: "push", transient: true, narrow: "sheet",
    sheetLabel: (props) => v.decodeAreaV1(props).value?.label,
    area: (id, props) => {
      const area = v.decodeAreaV1(props).value;
      return {
        type: v.T.entry, block: id, initialAction: area?.initial || undefined,
        drill: (width) => resolveClass(area?.presentation, classOf(width),
          (p): p is "inline" | "drill" => p === "inline" || p === "drill") === "drill",
      };
    },
  });
  r.region(v.T.flyout, { placement: "overlay", rule: "reset", pages: 2, transient: true, tools: expandOnly });
  // On a phone the inspector is a sheet behind a button named by its label.
  r.region(v.T.inspector, { placement: "trailing", rule: "push", narrow: "sheet", sheetLabel: (p) => v.decodeInspectorV1(p).value?.label });
}

/** Decorations as CSS classes around the item. */
function registerDecorations(r: Renderers): void {
  r.decoration(v.T.surface, (p) => ok(p as never), (content, props) =>
    decorBox([{ name: v.T.surface, props: v.decodeSurfaceV1(props).value as never }], html`${content}`),
  );
  // colspan@1 and grow@1 draw nothing themselves; place.ts reads them from
  // the children of the layout markup that holds them.
  r.decoration(v.T.colspan, (p) => ok(p as never), (content) => html`${content}`);
  r.decoration(v.T.grow, (p) => ok(p as never), (content) => html`${content}`);
  // looks@1 colours the chosen value of a choice input (core 20.5); it draws no box.
  r.choiceColor(v.T.looks, v.decodeLooksV1, (p, value) => v.choiceToken(p.looks, value));
  // verdict@1 draws no box: the radio control reads it from its decor (vocabulary 8.3).
  r.decoration(v.T.verdict, (p) => ok(p as never), (content) => html`${content}`);
  // implied@1 draws nothing itself: the item lens and markupHead leave the label out (vocabulary 8.4).
  r.decoration(v.T.implied, (p) => ok(p as never), (content) => html`${content}`);
  // tone@1, color@1 and thumb@1 draw nothing themselves on a record: the
  // lens reads them through blockProps and draws them in place. looks@1 on
  // a record is read the same way.
  for (const name of [v.T.tone, v.T.color]) r.decoration(name, (p) => ok(p as never), (content) => html`${content}`);
  // On a page, thumb@1 draws its image before the title (vocabulary 8).
  r.decoration(v.T.thumb, v.decodeThumbV1, (content, p, at) =>
    at.on === "page" ? html`<span class="hy-title-thumb">${titleThumb(at.asset, p.path)}${content}</span>` : html`${content}`,
  );
  r.decoration(v.T.shade, (p) => ok(p as never), (content, props) =>
    decorBox([{ name: v.T.shade, props: v.decodeShadeV1(props).value as never }], html`${content}`),
  );
}

/**
 * The caps of the web client with these renderers, for an app that builds
 * its own client: the vocabulary types and the core features. The client
 * in `@sourcehaven/halyard/lit` computes this itself from its registry.
 */
export function clientCaps(r: Renderers, uploads = true): string[] {
  const caps = [...r.caps, MANY_CAP];
  if (uploads) caps.push(UPLOAD_CAP);
  return [...new Set([...caps, EDIT_CAP, NAV_CAP])];
}
