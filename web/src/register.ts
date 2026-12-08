import { baseline, EDIT_CAP, MANY_CAP, NAV_CAP, UPLOAD_CAP, validPath } from "@sourcehaven/halyard";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, nothing } from "lit";
import { registerBlocks } from "./blocks";
import { registerBoard } from "./board";
import { registerCalendar } from "./calendar-view";
import { registerDashboard } from "./dashboard";
import { registerInputs } from "./inputs";
import { registerItem } from "./item";
import { registerMenu } from "./menu-view";
import { placeGrid, placeSplit, placeStack } from "./place";
import { registerTable } from "./table";
import { registerTabs } from "./tabs-view";
import { registerThread } from "./thread";
import { applyColorVision, type ColorVision } from "./palette";
import { applyTheme, storedTheme } from "./theme";
import { registerTimeline } from "./timeline";
import { blockCard, decorBox, download, downloadFailed, icon, markupHead } from "./ui";
import { viewOf } from "./view";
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
  registerInputs(r);
  return r;
}

/** The card family: entry, card, bar, row, header and text are drawn as cards. */
function registerCards(r: Renderers): void {
  r.block(v.T.entry, baseline.decodeEntryV1, (it) => blockCard(viewOf(it.host), it.block));
  r.block(v.T.card, v.decodeCardV1, (it) => blockCard(viewOf(it.host), it.block));
  r.block(v.T.bar, v.decodeBarV1, (it) => blockCard(viewOf(it.host), it.block));
  r.block(v.T.row, v.decodeRowV1, (it) => blockCard(viewOf(it.host), it.block));
  r.block(v.T.header, v.decodeHeaderV1, (it) => blockCard(viewOf(it.host), it.block));
  r.block(v.T.text, v.decodeTextV1, (it) => blockCard(viewOf(it.host), it.block));
}

/** Markup kinds in the list layout: a heading with count, summary and actions. Lenses draw them their own way. */
function registerMarkup(r: Renderers): void {
  r.markup(v.T.section, baseline.decodeSectionV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.markup(v.T.lane, v.decodeLaneV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.markup(v.T.group, v.decodeGroupV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.markup(v.T.part, v.decodePartV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.markup(v.T.tab, v.decodeTabV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.markup(v.T.tile, v.decodeTileV1, (it) => markupHead(viewOf(it.host), it.markup));
  // Layout kinds (vocabulary 16): a header only when labelled. The core
  // library draws the children in block order; place.ts says where each
  // goes, and the stylesheet picks the size class from the container's
  // width. The raw props pass through, so a plain value such as
  // `"cols": 2` works as well as the object per class.
  r.markup(v.T.stack, v.decodeStackV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.markup(v.T.grid, v.decodeGridV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.markup(v.T.split, v.decodeSplitV1, (it) => markupHead(viewOf(it.host), it.markup));
  r.place(v.T.stack, ok, (it) => placeStack(it.props, it.children));
  r.place(v.T.grid, ok, (it) => placeGrid(it.props, it.children));
  r.place(v.T.split, ok, (it) => placeSplit(it.props, it.children));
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
  r.region(v.T.sidebar, { placement: "leading", rule: "reset" });
  r.region(v.T.flyout, { placement: "overlay", rule: "reset", pages: 2, transient: true });
  r.region(v.T.inspector, { placement: "trailing", rule: "push" });
}

/** Decorations as CSS classes around the item. */
function registerDecorations(r: Renderers): void {
  r.decoration(v.T.surface, (p) => ok(p as never), (content, props) =>
    decorBox([{ name: v.T.surface, props: v.decodeSurfaceV1(props).value as never }], html`${content}`),
  );
  // span@1 and weight@1 draw nothing themselves; place.ts reads them from
  // the children of the layout markup that holds them.
  r.decoration(v.T.span, (p) => ok(p as never), (content) => html`${content}`);
  r.decoration(v.T.weight, (p) => ok(p as never), (content) => html`${content}`);
  // choice-colors@1 colours the chosen value of a choice input (core 20.5); it draws no box.
  r.choiceColor(v.T.choiceColors, v.decodeChoiceColorsV1, (p, value) => v.choiceToken(p.colors, value));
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
