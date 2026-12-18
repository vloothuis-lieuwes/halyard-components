import { isQuote, linkName, validPath, type Action, type Block, type Decorated, type Link, type Markup, type Performance, type Problem } from "@sourcehaven/halyard";
import { itemName, labelOf } from "./names";
import { html, nothing, svg, type TemplateResult } from "lit";
import { unsafeSVG } from "lit/directives/unsafe-svg.js";
import { decorClass } from "./decor";
import { fieldText, glyph } from "./format";
import { icons } from "./icons";
import { confirmExternal, markdown } from "./markdown";
import { tickOf } from "./tasks";
import { firstNavigation, problemsAbout, type ViewContext } from "./view";
import { knownTone, scaleStyle, slotToken, toneIcon, toneToken, type Tone } from "./palette";
import { blockProps, decodeDownloadV1, decorIcon, decorLooks, labelIcons, lookOf, markupProps, T, thumbPath, typeClass, type FieldLink, type FieldLook } from "./vocab";
import type { TextId } from "./i18n";
import { t } from "./i18n";
import { msg, type MarkItem } from "@sourcehaven/halyard/lit";
import { markdownMarks } from "./marks";

/** Milliseconds before a running action's label reads "Saving…", so quick answers do not flash it. */
export const SAVING_MS = 500;

/**
 * One glyph of the icon set. The body comes from a closed map of vendored
 * markup keyed by name, never from page data, so `unsafeSVG` is safe here.
 * An unknown name draws nothing but keeps the space.
 */
export function icon(name: string, size = 16, label = "", cls = ""): TemplateResult {
  const body = Object.prototype.hasOwnProperty.call(icons, name) ? icons[name]! : "";
  return html`<svg class="hy-icon${cls ? ` ${cls}` : ""}" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden=${label ? nothing : "true"} role=${label ? "img" : nothing} aria-label=${label || nothing}>${svg`${unsafeSVG(body)}`}</svg>`;
}

/** When a running action started, by page and action, for the "Saving…" delay. Old entries are dropped. */
const started = new Map<string, number>();

/** Milliseconds after which a start that was never seen to end is forgotten. */
const STARTED_TTL_MS = 10 * 60_000;

/** Whether an action has run long enough to say "Saving…". Asks for a redraw when it will. */
function saving(view: ViewContext, actionId: string): boolean {
  const now = Date.now();
  for (const [k, t] of started) if (now - t > STARTED_TTL_MS) started.delete(k);
  const key = `${view.page.path}\n${actionId}`;
  if (!view.running(actionId)) {
    started.delete(key);
    return false;
  }
  const t = started.get(key);
  if (t === undefined) {
    started.set(key, now);
    setTimeout(() => view.update(), SAVING_MS);
    return false;
  }
  return now - t >= SAVING_MS;
}

/**
 * Closes the menu that holds a list once an item in it is clicked. It
 * listens in the capture phase, because action buttons stop the click.
 */
const closeOnClick = {
  handleEvent(e: Event): void {
    (e.currentTarget as HTMLElement).closest("details")?.removeAttribute("open");
  },
  capture: true,
};

/** Returns the menu label of an action (vocabulary 15), or "". */
export function menuOf(a: Action): string {
  const m = (a.props as { menu?: unknown } | undefined)?.menu;
  return typeof m === "string" ? m.trim() : "";
}

/**
 * One action. A navigation action is a real link, so cmd-click opens a
 * new tab. While its submit runs for more than half a second the label
 * reads "Saving…"; both labels share one grid cell, so the button keeps
 * its width.
 */
export function actionButton(view: ViewContext, a: Action, perf: Performance = {}, small = false): TemplateResult {
  const running = view.running(a.id);
  const busy = saving(view, a.id);
  const cls = `hy-act hy-act--${a.weight ?? "other"}${small ? " hy-act--small" : ""}${busy ? " hy-act--saving" : ""}`;
  const url = a.kind !== "submit" ? view.actionHref(a, perf.subject ?? view.page.subject ?? "") : null;
  const kbd = a.key ? html`<kbd aria-hidden="true">${a.key}</kbd>` : nothing;
  const click = (e: MouseEvent): void => {
    e.stopPropagation();
    if (url && (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0)) return;
    e.preventDefault();
    view.run(a, perf);
  };
  const symbol = a.props?.["icon"];
  const glyphView = symbol === "plus" || symbol === "unlink"
    ? icon(symbol === "plus" ? "plus" : "x", 15, "", "hy-action-" + symbol) : nothing;
  if (url) {
    return html`<a href=${url} class=${cls} title=${a.help ?? (glyphView !== nothing ? a.label : nothing)} aria-keyshortcuts=${a.key ?? nothing} data-action=${a.id} @click=${click}
      >${glyphView}<span class="hy-act-labels"><span class="hy-act-label">${a.label}</span></span>${kbd}</a>`;
  }
  return html`<button type="button" class=${cls} title=${a.help ?? (glyphView !== nothing ? a.label : nothing)} ?disabled=${(view.busy(perf.subject ?? "") && a.kind === "submit") || running}
    aria-keyshortcuts=${a.key ?? nothing} aria-busy=${running ? "true" : nothing} data-action=${a.id} @click=${click}>
    ${glyphView}<span class="hy-act-labels">
      <span class="hy-act-label ${busy ? "hy-act-label--hidden" : ""}">${a.label}</span>
      <span class="hy-act-label ${busy ? "" : "hy-act-label--hidden"}" aria-hidden="true">${msg("saving")}</span>
    </span>${kbd}
  </button>`;
}

/** One menu button for the actions that share a `props.menu` label (vocabulary 15), in page order. */
export function actionMenu(view: ViewContext, label: string, actions: Action[], perf: Performance = {}, small = false): TemplateResult {
  const main = actions.some((a) => a.weight === "main");
  return html`<details class="hy-menu hy-action-menu" data-menu=${label}>
    <summary class="hy-act ${main ? "hy-act--main" : "hy-act--other"}${small ? " hy-act--small" : ""}" aria-haspopup="true">
      ${label}${icon("chevron-down", 14)}
    </summary>
    <div class="hy-menu-list hy-action-menu-list" role="menu" @click=${closeOnClick}>
      <div class="hy-actions">${actions.map((a) => actionButton(view, a, perf, true))}</div>
    </div>
  </details>`;
}

/**
 * The edit action among a block's actions (vocabulary 5.4): the first block
 * action whose `props.icon` is `edit`; or null.
 */
export function editActionOf(actions: readonly Action[]): Action | null {
  return actions.find((a) => a.scope.level === "block" && a.props?.["icon"] === "edit") ?? null;
}

/**
 * The comment action of a section@1 or group@1 among its markup actions
 * (vocabulary 5.5): the first `open` action without a form whose
 * `props.icon` is `comment`; or null.
 */
export function commentActionOf(m: Markup, actions: readonly Action[]): Action | null {
  if (m.kind !== T.group && m.kind !== T.section) return null;
  return actions.find((a) => a.scope.level === "markup" && a.kind === "open" && !a.form && a.props?.["icon"] === "comment") ?? null;
}

/** The drawn count of a comment action (vocabulary 5.5): "" for 0, no count or a bad one. */
export function commentCount(a: Action): string {
  const n = a.props?.["count"];
  return typeof n !== "number" || !Number.isInteger(n) || n < 1 ? "" : n > 99 ? "99+" : String(n);
}

/**
 * A comment action as a speech bubble with its count, in the heading row of
 * markup id (vocabulary 5.5). The label is its accessible name and, with the
 * key hint, its tooltip. It is a real link when the action has a URL.
 */
function commentButton(view: ViewContext, a: Action, id: string): TemplateResult {
  const url = view.actionHref(a, id);
  const tip = a.key ? `${a.label} (${a.key})` : a.label;
  const count = commentCount(a);
  const cls = `hy-icon-button hyc-comments${count ? " hyc-comments--some" : ""}`;
  const body = html`${icon("message", 16)}${count ? html`<span class="hyc-comments-count" aria-hidden="true">${count}</span>` : nothing}`;
  const click = (e: MouseEvent): void => {
    e.stopPropagation();
    if (url && (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0)) return;
    e.preventDefault();
    view.run(a, { subject: id });
  };
  return url
    ? html`<a href=${url} class=${cls} aria-label=${a.label} title=${tip} aria-keyshortcuts=${a.key ?? nothing} data-action=${a.id} @click=${click}>${body}</a>`
    : html`<button type="button" class=${cls} aria-label=${a.label} title=${tip} aria-keyshortcuts=${a.key ?? nothing} data-action=${a.id} @click=${click}>${body}</button>`;
}

/**
 * The edit action of a block as a pen in the block's top-right corner
 * (vocabulary 5.4). The label is its accessible name and, with the key
 * hint, its tooltip. The rail keeps the pen in view while a long block
 * scrolls, as rela's inline edit does.
 */
export function editCorner(view: ViewContext, a: Action, perf: Performance): TemplateResult {
  const running = view.running(a.id);
  const tip = a.key ? `${a.label} (${a.key})` : a.label;
  const click = (e: MouseEvent): void => {
    e.stopPropagation();
    e.preventDefault();
    view.run(a, perf);
  };
  return html`<div class="hy-edit-rail">
    <button type="button" class="hy-icon-button hy-edit-corner" aria-label=${a.label} title=${tip}
      aria-keyshortcuts=${a.key ?? nothing} aria-busy=${running ? "true" : nothing} data-action=${a.id}
      ?disabled=${(view.busy(perf.subject ?? "") && a.kind === "submit") || running} @click=${click}>${icon("edit", 14)}</button>
  </div>`;
}

/**
 * A row of action buttons. perf names the subject the actions apply to.
 * Actions that share a `props.menu` label are one menu button at the place
 * of the first of them (vocabulary 15).
 */
export function actionBar(view: ViewContext, actions: Action[], perf: Performance = {}, small = false, label = msg("actions")): TemplateResult | typeof nothing {
  if (actions.length === 0) return nothing;
  type Item = { action: Action } | { menu: string; actions: Action[] };
  const items: Item[] = [];
  const menus = new Map<string, { menu: string; actions: Action[] }>();
  for (const a of actions) {
    const m = menuOf(a);
    if (!m) {
      items.push({ action: a });
      continue;
    }
    const at = menus.get(m);
    if (at) at.actions.push(a);
    else {
      const it = { menu: m, actions: [a] };
      menus.set(m, it);
      items.push(it);
    }
  }
  return html`<div class="hy-actions" role="group" aria-label=${label}>
    ${items.map((it) => ("menu" in it ? actionMenu(view, it.menu, it.actions, perf, small) : actionButton(view, it.action, perf, small)))}
  </div>`;
}

/**
 * Opens a field link after the user has seen the full address and agreed
 * (vocabulary 2, as for Markdown links in section 12): http(s) in a new
 * tab with no opener and no referrer, mailto in the mail app.
 */
export function openFieldLink(link: FieldLink): void {
  if (!confirmExternal(link.href)) return;
  if (link.kind === "web") window.open(link.href, "_blank", "noopener,noreferrer");
  else window.location.assign(link.href);
}

/**
 * A field link. It has no href, so a middle click, the context menu or a
 * drag cannot open it without the question. The title shows the address.
 */
function fieldLink(link: FieldLink, content: TemplateResult | string, cls = "hy-field-link"): TemplateResult {
  const go = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
    openFieldLink(link);
  };
  return html`<a role="link" tabindex="0" class=${cls} title=${link.href} data-href=${link.href} data-link-kind=${link.kind}
    @click=${go}
    @keydown=${(e: KeyboardEvent) => {
      if (e.key === "Enter") go(e);
    }}>${content}</a>`;
}

const TONE_TEXT: Record<Exclude<Tone, "neutral">, TextId> = {
  info: "toneInfo",
  active: "toneActive",
  waiting: "toneWaiting",
  success: "toneSuccess",
  warning: "toneWarning",
  danger: "toneDanger",
};

/** The name of a tone for assistive technology, or "" for neutral. */
export function toneText(tone: unknown): string {
  const k = knownTone(tone);
  return k === "neutral" ? "" : t(TONE_TEXT[k]);
}

/**
 * The icon of a tone other than neutral (vocabulary 2.2), in the tone's
 * colour, named for assistive technology; nothing for neutral.
 */
export function toneMark(tone: unknown, size = 14): TemplateResult | typeof nothing {
  const name = toneIcon(tone);
  return name ? icon(name, size, toneText(tone), `hy-tone-icon ${toneToken(tone)}`) : nothing;
}

/**
 * The icon of a tone inside an SVG drawing, such as a flow node, at (x, y);
 * nothing for neutral. The SVG title names the tone.
 */
export function toneMarkSvg(tone: unknown, x: number, y: number, size = 12): ReturnType<typeof svg> | typeof nothing {
  const name = toneIcon(tone);
  if (!name) return nothing;
  return svg`<svg class="hy-tone-icon ${toneToken(tone)}" x=${x} y=${y} width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label=${toneText(tone)}>${unsafeSVG(icons[name] ?? "")}</svg>`;
}

/**
 * A field value (vocabulary 2): plain text; with tags one slot tag per tag;
 * with a tone a tone tag with its icon; with a scale a tag in the scale's
 * colours; with a slot a slot tag; with a link a link to it, which keeps
 * the look. noLink leaves the link out, for a value that is itself a
 * control.
 */
export function fieldValue(value: string, look?: FieldLook, noLink = false): TemplateResult {
  const lk = look ?? {};
  if (lk.tags?.length) {
    return html`<span class="hy-field-value hy-field-tags">${lk.tags.map((t) => html`<span class="hy-tag ${slotToken(t.slot)}" data-slot=${t.slot}>${t.label}</span>`)}</span>`;
  }
  let text: TemplateResult;
  if (value && lk.tone && lk.tone !== "neutral") {
    text = html`<span class="hy-field-value hy-tag ${toneToken(lk.tone)}" data-tone=${lk.tone}>${toneMark(lk.tone, 12)}${value}</span>`;
  } else if (value && lk.scale) {
    const style = scaleStyle(lk.scale);
    text = style
      ? html`<span class="hy-field-value hy-tag hyc-scale" data-step=${lk.scale.step} style=${style}>${value}</span>`
      : html`<span class="hy-field-value">${value}</span>`;
  } else if (value && lk.slot !== undefined) {
    text = html`<span class="hy-field-value hy-tag ${slotToken(lk.slot)}" data-slot=${lk.slot}>${value}</span>`;
  } else {
    text = html`<span class="hy-field-value">${value}</span>`;
  }
  return lk.link && value && !noLink ? fieldLink(lk.link, text) : text;
}

/**
 * A field value and its field actions. The first field action is the
 * value itself: clicking it runs the edit, with a pencil on hover
 * (vocabulary 5). A field link is then a separate open control after it.
 * Other field actions stay buttons.
 */
export function fieldControls(view: ViewContext, value: string, look: FieldLook | undefined, actions: Action[], perf: Performance, label = ""): TemplateResult {
  const lk = look ?? {};
  const edit = actions[0];
  const rest = actions.filter((a) => a !== edit);
  return html`${edit
    ? html`<button type="button" class="hy-field-edit" data-action=${edit.id} title=${edit.label} aria-label=${`${edit.label}: ${value || "empty"}`}
        aria-keyshortcuts=${edit.key ?? nothing} ?disabled=${view.running(edit.id)}
        @click=${(e: Event) => (e.stopPropagation(), view.run(edit, perf))}>
        ${fieldValue(value || "—", value ? lk : undefined, true)}${icon("edit", 13)}
      </button>${fieldOpenLink(lk, value)}`
    : fieldValue(value, lk)}${actionBar(view, rest, perf, true, label)}`;
}

/**
 * The separate open control of a field link, after a value that is itself
 * an edit control (vocabulary 2), or nothing.
 */
export function fieldOpenLink(look: FieldLook | undefined, value: string): TemplateResult | typeof nothing {
  const lk = look ?? {};
  return lk.link && value && !lk.tags?.length ? fieldLink(lk.link, icon("external", 13, lk.link.href), "hy-field-link hy-field-link--open") : nothing;
}

/** Lists problems (core section 8) as refusals or warnings. */
export function problemList(problems: Problem[], kind: "refused" | "warning" = "refused", titles?: (id: string) => string): TemplateResult | typeof nothing {
  if (problems.length === 0) return nothing;
  return html`<ul class="hy-problems hy-problems--${kind}" role=${kind === "refused" ? "alert" : "status"}>
    ${problems.map((p) => {
      const subject = p.subject ? (titles?.(p.subject) ?? p.subject) : "";
      const field = p.path?.startsWith("/fields/") ? p.path.slice(8) : "";
      return html`<li data-code=${p.code}>
        <code class="hy-problem-code">${p.code}</code>
        ${subject ? html`<span class="hy-problem-subject">${subject}${field ? ` · ${field}` : ""}</span>` : nothing}
        <span class="hy-problem-detail">${p.detail ?? ""}</span>
      </li>`;
    })}
  </ul>`;
}

/** Wraps content in one box per decoration, outermost first. */
export function decorBox(items: readonly Decorated[], content: TemplateResult): TemplateResult {
  return items.reduceRight(
    (inner, d) => html`<div class=${["hy-decor", "hy-decor-box", ...decorClass(d)].join(" ")} data-hy-decor=${d.name}>${inner}</div>`,
    content,
  );
}

/** Focus selects the block; a click focuses it. */
function selectable(view: ViewContext, id: string): { focus: () => void; click: (e: Event) => void } {
  return { focus: () => view.select(id), click: (e: Event) => (e.currentTarget as HTMLElement).focus() };
}

/**
 * The thumbnail of a card or row (`thumb`, vocabulary 2): a server path
 * loaded through the page's asset URL, as a Markdown image. Nothing when
 * the app loads no images. It is decorative (the label is next to it) and
 * not a link. It hides when it fails to load, so no broken image shows.
 */
export function thumbnail(view: ViewContext, path: string): TemplateResult | typeof nothing {
  const url = path ? view.asset(path) : null;
  if (!url) return nothing;
  return html`<img class="hy-thumb" src=${url} alt="" width="32" height="32" loading="lazy" decoding="async" referrerpolicy="same-origin" draggable="false"
    @load=${(e: Event) => ((e.currentTarget as HTMLElement).hidden = false)}
    @error=${(e: Event) => ((e.currentTarget as HTMLElement).hidden = true)} />`;
}

/**
 * The image of thumb@1 before a page title (vocabulary 8), or nothing when
 * path is not an allowed server path. asset resolves the path, as
 * `Host.asset`. It has no text: the title names the page.
 */
export function titleThumb(asset: (path: string) => string | null, path: string): TemplateResult | typeof nothing {
  const ok = thumbPath(path);
  const url = ok ? asset(ok) : null;
  if (!url) return nothing;
  return html`<img class="hy-thumb hy-title-image" src=${url} alt="" decoding="async" referrerpolicy="same-origin" draggable="false"
    @error=${(e: Event) => ((e.currentTarget as HTMLElement).hidden = true)} />`;
}

/** Options of {@link blockCard}. */
export interface CardOptions {
  /** Show the type icon, with a generic link for unrecognised types. */
  relation?: boolean;
  /** Put block actions behind a menu button. */
  menu?: boolean;
  /** Show the block's text. Default true. */
  showText?: boolean;
}

/**
 * Draws one block of the card family (entry, record, text)
 * with its tone, fields, text and actions. The first navigation
 * action is the title link, so cmd-click opens a new tab.
 */
export function blockCard(view: ViewContext, block: Block, opts: CardOptions = {}): TemplateResult {
  const p = blockProps(block);
  const label = labelOf(block);
  const fields = p.fields.filter((f) => f.value !== "" || f.field);
  const icons = labelIcons(decorLooks(block.decor), fields, (name) => glyph(name) !== "");
  const all = view.resolver.blockActions(block.id);
  // Behind a menu the edit action keeps its label; else it is the corner pen (vocabulary 5.4).
  const edit = opts.menu ? null : editActionOf(all);
  // An unlabelled block has no title, so its navigation actions stay buttons.
  const titled = !!block.label;
  const nav = titled ? firstNavigation(all.filter((a) => a.scope.level === "block" && a !== edit)) : null;
  const to = nav ? view.resolver.fill(nav, block.id) : null;
  const url = to ? view.href(to) : null;
  // A tick is drawn as the task boxes of the text, not as a button (vocabulary 5.3).
  const tick = block.type === T.text && p.markdown ? tickOf(all) : null;
  const actions = all.filter((a) => (a !== nav || !url) && a !== tick && a !== edit);
  const shown = new Set(fields.map((f) => f.field).filter(Boolean));
  const problems = view.problems.filter((pr) => {
    if (pr.subject !== block.id) return false;
    const field = pr.path?.startsWith("/fields/") ? pr.path.slice(8) : "";
    return !field || !shown.has(field);
  });
  const perf = { subject: block.id };
  const sel = selectable(view, block.id);
  // Marks (core 3.1) on the text, and the quote gesture (core 6.4) over it.
  const marks = view.host.marks(block.id);
  const quotable = marks.length > 0 || all.some(isQuote);
  const follow = (e: MouseEvent): void => {
    if (!nav) return;
    e.stopPropagation();
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    view.run(nav, perf);
  };
  const downloads = downloadsTo(view, block.id);
  // A file entry links to itself. Use the filename once as the download button.
  const file = block.type === T.entry && titled && !nav && !opts.menu && !p.text && !quotable &&
    fields.length === 1 && fields[0]?.field === "size" && !view.resolver.fieldActions(block.id, "size").length &&
    downloads.length === 1 && downloads[0]?.from === block.id;
  const cls = [
    "hy-block",
    file ? "hy-attachment" : "",
    `hy-block--${typeClass(block.type)}`,
    edit ? "hy-has-edit" : "",
    `hy-tone--${p.tone}`,
    view.selected === block.id ? "hy-selected" : "",
    problems.length ? "hy-has-problem" : "",
  ];
  return html`<article class=${cls.filter(Boolean).join(" ")} tabindex="0" data-hy-block=${block.id} aria-label=${block.label || nothing}
    @focus=${sel.focus} @click=${sel.click}>
    ${edit ? editCorner(view, edit, perf) : nothing}
    ${file ? downloadButton(view, downloads[0]!, fields[0]!.value) : html`<header class="hy-block-head" ?hidden=${!titled && !p.key && !p.thumb && !(opts.menu && actions.length)}>
      <span class="hy-tone-dot" aria-hidden="true"></span>
      ${p.key ? html`<span class="hy-key">${p.key}</span>` : nothing}
      ${opts.relation && !p.thumb ? icon(glyph(decorIcon(block.decor)) || "link", 16, "", "hy-relation-icon") : nothing}
      ${thumbnail(view, p.thumb)}
      ${toneMark(p.tone)}
      ${!titled ? nothing : url ? html`<a class="hy-title hy-title-link" href=${url} @click=${follow}>${label}</a>` : html`<span class="hy-title">${label}</span>`}
      ${opts.menu && actions.length
        ? html`<details class="hy-menu">
            <summary class="hy-menu-button" aria-haspopup="true" aria-label=${block.label ? t("actionsFor", block.label) : t("actions")} @click=${(e: Event) => e.stopPropagation()}>⋯</summary>
            <div class="hy-menu-list" @click=${closeOnClick}>
              ${actionBar(view, actions, perf, true)}
            </div>
          </details>`
        : nothing}
    </header>
    ${fields.length
      ? html`<dl class="hy-fields">
          ${fields.map((f) => {
            const fp = f.field ? problemsAbout(view.problems, block.id, f.field) : [];
            return html`<div class="hy-field ${fp.length ? "hy-has-problem" : ""}" data-field=${f.field ?? nothing}>
              ${fieldLabel(f.label, f.field ? icons.get(f.field) : undefined)}
              <dd>
                ${fieldControls(view, fieldText(f), lookOf(p, f.field), f.field ? view.resolver.fieldActions(block.id, f.field) : [], { subject: block.id, field: f.field }, f.label)}
                ${fp.map((x) => html`<span class="hy-field-problem" role="alert">${x.detail || x.code}</span>`)}
              </dd>
            </div>`;
          })}
        </dl>`
      : nothing}
    ${opts.showText === false ? nothing : blockText(view, block, p, tick, marks, quotable, titled ? nothing : textLead(block, p.tone))}
    ${downloads.map((l) => html`<p class="hy-block-download">${downloadButton(view, l)}</p>`)}`}
    ${problems.map((x) => html`<p class="hy-block-problem" role="alert">${x.detail || x.code}</p>`)}
    ${opts.menu ? nothing : actionBar(view, actions, perf, true)}
  </article>`;
}

/** The label of a field: its text, or the icon that stands for it, named and titled by the label (vocabulary 8). */
function fieldLabel(label: string, name: string | undefined): TemplateResult {
  return name && label ? html`<dt class="hyc-label-icon" title=${label}>${icon(glyph(name), 16, label)}</dt>` : html`<dt>${label}</dt>`;
}

/**
 * What goes before the plain text of a block without a title: its icon@1
 * on a text@1, and its tone, which the hidden title row would carry.
 */
function textLead(block: Block, tone: unknown): TemplateResult | typeof nothing {
  const sym = block.type === T.text ? decorIcon(block.decor) : "";
  const mark = toneMark(tone);
  if (!sym && mark === nothing) return nothing;
  return html`${sym ? icon(sym, 14, "", "hy-text-icon") : nothing}${mark}`;
}

/**
 * The text of a card: Markdown with its task boxes and marks (vocabulary
 * 5.3, 12.2), else the plain text with its marks. With marks or a quote
 * action, the user can select text in it to quote (core 6.4).
 */
function blockText(view: ViewContext, block: Block, p: ReturnType<typeof blockProps>, tick: Action | null, items: MarkItem[], quotable: boolean, lead: TemplateResult | typeof nothing = nothing): TemplateResult | typeof nothing {
  const text = block.props?.["text"];
  if (!p.markdown) {
    if (quotable && typeof text === "string") return view.host.markedText(block) as TemplateResult | typeof nothing;
    return p.text ? html`<p class="hy-text">${lead}${p.text}</p>` : nothing;
  }
  const kept = markdownMarks(text, p.markdown, items.map((m) => m.mark));
  const marks = kept.length ? { marks: kept, open: (ids: string[]) => view.host.openMarks(ids) } : undefined;
  const body = tick
    ? html`<hyc-tick-text .view=${view} .action=${tick} .subject=${block.id} .source=${p.markdown} .marks=${marks}></hyc-tick-text>`
    : markdown(view, p.markdown, undefined, marks);
  return quotable ? html`<div class="hyc-quotable" data-hy-text ${view.host.quoteTarget(block.id)}>${body}</div>` : body;
}

/** Stands in for a block of a type this client does not draw: its label, its type and its actions. */
export function unsupportedBlock(view: ViewContext, block: Block): TemplateResult {
  const sel = selectable(view, block.id);
  return html`<article class="hy-block hy-unsupported ${view.selected === block.id ? "hy-selected" : ""}" tabindex="0"
    data-hy-block=${block.id} aria-label=${block.label || nothing} @focus=${sel.focus}>
    <header class="hy-block-head">
      ${block.label ? html`<span class="hy-title">${block.label}</span>` : nothing}
      <span class="hy-unsupported-type">unsupported ${block.type}</span>
    </header>
    ${actionBar(view, view.resolver.blockActions(block.id), { subject: block.id }, true)}
  </article>`;
}

/**
 * A markup heading: label, count, how many items are not on the page, and
 * markup actions. supported is false for a kind this client does not draw.
 * Layout markup (no label) has no heading.
 */
/** A heading that opens and closes its markup: whether it is open, and what a click does. */
export interface Fold {
  open: boolean;
  toggle: () => void;
}

export function markupHead(
  view: ViewContext,
  m: Markup,
  opts: { shown?: number; level?: number; supported?: boolean; implied?: boolean; fold?: Fold; actions?: boolean; offer?: (actions: Action[]) => Action[] } = {},
): TemplateResult {
  // Markup without a label is layout (core 4): no heading, no group, no actions.
  if (!m.label) return html``;
  const mp = markupProps(m);
  const shown = opts.shown ?? -1;
  const total = mp.count >= 0 ? mp.count : null;
  const more = total !== null && shown >= 0 && total > shown ? total - shown : 0;
  const problems = problemsAbout(view.problems, m.id);
  const level = Math.min(6, Math.max(2, opts.level ?? 3));
  const name = labelOf(m);
  // A fold is a button inside the heading (vocabulary 2, `collapsed`): the twisty turns when it opens.
  const fold = opts.fold;
  const title = fold
    ? html`<button type="button" class="hy-fold" aria-expanded=${fold.open ? "true" : "false"} @click=${fold.toggle}><span class="hy-twisty" aria-hidden="true">${icon("chevron-right")}</span>${name}</button>`
    : name;
  // An implied label is for assistive technology only, unless it is the fold's button (vocabulary 8.4).
  const implied = !!opts.implied && !fold;
  const all = opts.actions === false ? [] : (opts.offer ?? ((as) => as))(view.resolver.markupActions(m.id));
  const comments = commentActionOf(m, all);
  const cls = `hy-mtitle${implied ? " hyc-implied" : ""}`;
  const head =
    level === 2 ? html`<h2 class=${cls}>${title}</h2>` : level === 3 ? html`<h3 class=${cls}>${title}</h3>` : level === 4 ? html`<h4 class=${cls}>${title}</h4>` : html`<h5 class=${cls}>${title}</h5>`;
  return html`<div class="hy-mhead hy-mhead--${typeClass(m.kind)} hy-tone--${mp.tone} ${implied ? "hyc-mhead--implied" : ""} ${fold ? (fold.open ? "hy-mhead--open" : "hy-mhead--closed") : ""}" data-hy-markup=${m.id}>
    ${toneMark(mp.tone)}${head}${comments ? commentButton(view, comments, m.id) : nothing}
    ${opts.supported === false || !mp.known ? html`<span class="hy-unsupported-type">unsupported ${m.kind}</span>` : nothing}
    ${total !== null ? html`<span class="hy-count" aria-label=${t("items", total)}>${total}</span>` : nothing}
    ${more ? html`<span class="hy-more">${t("moreCount", more)}</span>` : nothing}
    ${mp.summary ? html`<span class="hy-lane-summary">${mp.summary}</span>` : nothing}
    ${actionBar(view, all.filter((a) => a !== comments), { subject: m.id }, true, name)}
    ${problems.map((p) => html`<span class="hy-block-problem" role="alert">${p.detail || p.code}</span>`)}
  </div>`;
}

/** Ids of download links whose last download failed. The renderer host is new on every redraw, so this is keyed by link id. */
const failedDownloads = new Set<string>();

/** The key of a download link on the shown page. */
function downloadKey(view: ViewContext, linkId: string): string {
  return `${view.page.path}\n${linkId}`;
}

/** Whether the last download of a link on this page failed. */
export function downloadFailed(view: ViewContext, linkId: string): boolean {
  return failedDownloads.has(downloadKey(view, linkId));
}

/**
 * Lists the page's links whose ends are both on the page; with subject,
 * only links that touch it, or with from only those that come from it. A
 * `halyard-components.download@1` link is a download control
 * named after its `to` block: the client fetches `props.path` with the
 * user's credentials and saves it, never navigating (vocabulary 4). A
 * download with a bad path is left out.
 */
export function linkList(view: ViewContext, subject = "", title = msg("links"), from = false): TemplateResult {
  const idx = view.index;
  const isDownload = (l: Link): boolean => l.kind === T.download;
  const links = (view.page.links ?? []).filter((l) => {
    if (!idx.blocks.has(l.from) || !idx.blocks.has(l.to)) return false;
    if (isDownload(l) && !validPath(decodeDownloadV1(l.props).value.path)) return false;
    return !subject || l.from === subject || (!from && l.to === subject);
  });
  // A download whose file block is drawn as a card shows on that card instead.
  const onCard = (l: Link): boolean => {
    const b = idx.blocks.get(l.to);
    return !!b && CARD_TYPES.has(b.type) && blockProps(b).known;
  };
  const downloads = links.filter((l) => isDownload(l) && !onCard(l));
  const others = links.filter((l) => !isDownload(l));

  return html`${downloads.length
    ? html`<section class="hy-links hy-downloads">
        <h2 class="hy-links-title">${t("files")}</h2>
        <ul>
          ${downloads.map((l) => html`<li class="hy-link hy-link--download">${downloadButton(view, l)}</li>`)}
        </ul>
      </section>`
    : nothing}${others.length
    ? html`<section class="hy-links">
        <h2 class="hy-links-title">${title}</h2>
        <ul>
          ${others.map(
            (l) => html`<li class="hy-link hy-link--${typeClass(l.kind)} ${l.from === view.selected || l.to === view.selected ? "hy-selected" : ""}">
              <span class="hy-link-kind">${linkName(l)}</span> ${idx.title(l.from)} → ${idx.title(l.to)}
            </li>`,
          )}
        </ul>
      </section>`
    : nothing}`;
}

/** The types a lens draws as cards (blockCard). */
export const CARD_TYPES: ReadonlySet<string> = new Set([T.entry, T.record, T.text]);

/** The control of one download link, named after its `to` block, with a note when the last try failed. */
function downloadButton(view: ViewContext, l: Link, size?: string): TemplateResult {
  const name = view.index.title(l.to);
  const ext = name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toUpperCase();
  const content = size === undefined ? html`${icon("download", 14)}${name}` : html`
    <span class="hy-file-icon" data-ext=${ext ?? ""} aria-hidden="true">${icon("document", 30)}</span>
    <span class="hy-file-info"><span class="hy-file-name">${name}</span>
      <span class="hy-file-meta">${[ext, size, t("download")].filter(Boolean).join(" · ")}</span></span>`;
  return html`<button type="button" class="hy-download" title=${size === undefined ? nothing : name} data-link=${l.id} @click=${(e: Event) => (e.stopPropagation(), void download(view, l))}>${content}</button>
    ${downloadFailed(view, l.id) ? html`<span class="hy-field-problem" role="alert">${t("downloadFailed")}</span>` : nothing}`;
}

/** The download links whose file is block id, with a valid path. */
function downloadsTo(view: ViewContext, id: string): Link[] {
  return (view.page.links ?? []).filter(
    (l) => l.kind === T.download && l.to === id && view.index.blocks.has(l.from) && validPath(decodeDownloadV1(l.props).value.path),
  );
}

/** Downloads the file of a `halyard-components.download@1` link. */
export async function download(view: ViewContext, l: Link): Promise<void> {
  const d = decodeDownloadV1(l.props).value;
  failedDownloads.delete(downloadKey(view, l.id));
  try {
    // Whatever the transport does, a path the client may not follow is never fetched.
    if (!validPath(d.path)) throw new Error("bad download path");
    if (!view.files) throw new Error("no file transport");
    await view.files.download(d.path, d.name);
  } catch {
    failedDownloads.add(downloadKey(view, l.id));
  }
  view.update();
}

/** The lenses whose page has a footer (vocabulary 15). */
const VIEW_TEXT: readonly string[] = [T.board, T.timeline, T.calendar, T.table, T.dashboard];

/**
 * The frame of a lens: the page's refusals and warnings, the bulk bar, and
 * the page's footer (vocabulary 15) as Markdown below.
 * Every lens draws its body inside it.
 */
export function lensFrame(view: ViewContext, lens: string, body: TemplateResult): TemplateResult {
  const p = (view.page.props ?? {}) as { footer?: unknown };
  const footer = VIEW_TEXT.includes(lens) && typeof p.footer === "string" ? p.footer : "";
  return html`<div class="hy-lens hy-lens--${typeClass(lens)}">
    ${view.host.notices()}
    ${view.host.bulkBar()}
    ${body}
    ${footer ? html`<div class="hy-view-text hy-view-text--footer">${markdown(view, footer)}</div>` : nothing}
  </div>`;
}

/**
 * The bulk checkbox of block b, or nothing when b is not selectable (spec
 * 6.8). When b has another group key than the selection, the checkbox stays
 * focusable but is aria-disabled and described by the reason. Shift-click
 * chooses the range from the last chosen block in order.
 */
export function chooseBox(view: ViewContext, b: Block, order: readonly string[]): TemplateResult | typeof nothing {
  if (view.selectKey(b.id) === null) return nothing;
  const chosen = view.chosen.includes(b.id);
  const off = !chosen && !view.fits(b.id);
  const why = `hy-why-${b.id}`;
  return html`<input type="checkbox" class="hy-check" .checked=${chosen} aria-label=${t("select", itemName(b))}
      aria-disabled=${off ? "true" : nothing} aria-describedby=${off ? why : nothing}
      @click=${(e: MouseEvent) => {
        e.stopPropagation();
        if (off) {
          e.preventDefault();
          return;
        }
        view.chooseFrom(b.id, (e.target as HTMLInputElement).checked, e.shiftKey, order);
      }} />${off ? html`<span id=${why} class="hy-visually-hidden">${t("otherKind")}</span>` : nothing}`;
}
