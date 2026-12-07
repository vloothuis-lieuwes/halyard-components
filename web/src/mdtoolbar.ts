/*
 * The formatting toolbar of the Markdown editor (mdeditor.ts), with the
 * buttons of rela's SPA in the same order: marks and link, then blocks,
 * then undo and redo. rela's table and entity reference buttons are left
 * out: the editor has no table tools and no entity picker.
 *
 * It is a toolbar for assistive technology: one tab stop, arrow keys move
 * between the buttons, Home and End go to the ends. Each button has a name
 * and a tooltip with its keyboard shortcut; a formatting button tells
 * whether its formatting is on at the caret with `aria-pressed`. A button
 * that would do nothing is `aria-disabled`, so it keeps its place in the
 * focus order when the caret moves.
 */
import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from "lit";
import { t, type TextId } from "./i18n";

export type ToolId = "strong" | "emphasis" | "strike" | "code" | "link" | "h1" | "h2" | "h3" | "bullet" | "ordered" | "task" | "quote" | "codeBlock" | "hr" | "undo" | "redo";

/** The tools at the selection. */
export interface ToolState {
  /** The tools whose formatting is on. */
  on: Set<ToolId>;
  /** The tools that would do nothing. */
  off: Set<ToolId>;
  /** The target of the link at the selection, or null. */
  href: string | null;
}

/** What an editor with a toolbar offers. */
export interface EditorTools {
  state(): ToolState;
  /** Runs the tool; a formatting tool whose formatting is on removes it. An edit. */
  run(id: Exclude<ToolId, "link">): void;
  /** Sets the link at the selection to href, or removes it for null. An edit. */
  link(href: string | null): void;
}

interface Tool {
  id: ToolId;
  text: TextId;
  /** The ProseMirror key binding, as in Milkdown's keymaps. */
  keys?: string;
  /** Whether the button shows a state with `aria-pressed`. */
  toggle: boolean;
}

/** The buttons, by group. */
export const TOOL_GROUPS: readonly (readonly Tool[])[] = [
  [
    { id: "strong", text: "mdBold", keys: "Mod-b", toggle: true },
    { id: "emphasis", text: "mdItalic", keys: "Mod-i", toggle: true },
    { id: "strike", text: "mdStrike", keys: "Mod-Alt-x", toggle: true },
    { id: "code", text: "mdInlineCode", keys: "Mod-e", toggle: true },
    { id: "link", text: "mdLink", toggle: true },
  ],
  [
    { id: "h1", text: "mdHeading1", keys: "Mod-Alt-1", toggle: true },
    { id: "h2", text: "mdHeading2", keys: "Mod-Alt-2", toggle: true },
    { id: "h3", text: "mdHeading3", keys: "Mod-Alt-3", toggle: true },
    { id: "bullet", text: "mdBulletList", keys: "Mod-Alt-8", toggle: true },
    { id: "ordered", text: "mdNumberedList", keys: "Mod-Alt-7", toggle: true },
    { id: "task", text: "mdTaskList", toggle: true },
    { id: "quote", text: "mdQuote", keys: "Mod-Shift-b", toggle: true },
    { id: "codeBlock", text: "mdCodeBlock", keys: "Mod-Alt-c", toggle: true },
    { id: "hr", text: "mdDivider", toggle: false },
  ],
  [
    { id: "undo", text: "mdUndo", keys: "Mod-z", toggle: false },
    { id: "redo", text: "mdRedo", keys: "Mod-Shift-z", toggle: false },
  ],
];

/** Whether the device is an Apple one, where Mod is Command. */
export function isApple(): boolean {
  const n = globalThis.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined;
  return /mac|iphone|ipad|ipod/i.test(n?.userAgentData?.platform ?? n?.platform ?? n?.userAgent ?? "");
}

const APPLE: Record<string, string> = { Mod: "⌘", Alt: "⌥", Shift: "⇧", Ctrl: "⌃" };

/** A key binding as people read it: `⌥⌘1` on Apple devices, `Ctrl+Alt+1` elsewhere. */
export function shortcutLabel(keys: string, apple: boolean): string {
  const parts = keys.split("-");
  const key = parts.pop()!.toUpperCase();
  if (apple) {
    const order = ["Ctrl", "Alt", "Shift", "Mod"];
    return parts.sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((p) => APPLE[p] ?? p).join("") + key;
  }
  return [...parts.map((p) => (p === "Mod" ? "Ctrl" : p)), key].join("+");
}

/** A key binding in the form of `aria-keyshortcuts`. */
export function ariaShortcut(keys: string, apple: boolean): string {
  const parts = keys.split("-");
  const key = parts.pop()!.toUpperCase();
  return [...parts.map((p) => (p === "Mod" ? (apple ? "Meta" : "Control") : p === "Ctrl" ? "Control" : p)), key].join("+");
}

/** The longest link target the link field takes. */
export const MAX_HREF = 2048;

/**
 * The link target for what the user typed, or null when it is not one.
 * Only http, https and mailto links are made; a bare host name such as
 * `example.com/a` gets `https://`. Text with spaces or control characters
 * is not a link target.
 */
export function linkTarget(input: string): string | null {
  const s = input.trim();
  if (!s || s.length > MAX_HREF || /[\s\p{Cc}\p{Cf}\u2028\u2029]/u.test(s)) return null;
  // A host name with a dot, and maybe a port, gets https.
  if (/^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?::\d+)?(?:[/?#]|$)/u.test(s)) return `https://${s}`;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s)?.[1]?.toLowerCase();
  if (scheme === "http" || scheme === "https") return /^https?:\/\/[^/?#\\]/i.test(s) ? s : null;
  if (scheme === "mailto") return s.length > 7 ? s : null;
  return null;
}

const filled = { fill: "currentColor", stroke: "none" };

/** The glyphs of rela's editor toolbar, drawn on a 24 by 24 grid in currentColor. */
const GLYPHS: Record<ToolId, SVGTemplateResult> = {
  strong: svg`<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7z"/><path d="M7 12h7a3.5 3.5 0 0 1 0 7H7z"/>`,
  emphasis: svg`<path d="M15 5h-5M14 19H9M14 5l-4 14"/>`,
  strike: svg`<path d="M4 12h16"/><path d="M16 7a4 4 0 0 0-4-2c-2.2 0-4 1.2-4 3 0 1.3.8 2.2 2 2.8"/><path d="M8 17a4 4 0 0 0 4 2c2.2 0 4-1.2 4-3 0-.6-.2-1.2-.6-1.6"/>`,
  code: svg`<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>`,
  link: svg`<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>`,
  h1: heading("1"),
  h2: heading("2"),
  h3: heading("3"),
  bullet: svg`<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.4" fill=${filled.fill} stroke=${filled.stroke}/><circle cx="4.5" cy="12" r="1.4" fill=${filled.fill} stroke=${filled.stroke}/><circle cx="4.5" cy="18" r="1.4" fill=${filled.fill} stroke=${filled.stroke}/>`,
  ordered: svg`<path d="M10 6h10M10 12h10M10 18h10"/>${numeral(8, "1")}${numeral(14, "2")}${numeral(20, "3")}`,
  task: svg`<path d="M10 6h10M10 12h10M10 18h10"/><rect x="2" y="3.6" width="5" height="5" rx="1"/><path d="M3 6.1l1.3 1.3L6.2 5"/><rect x="2" y="9.6" width="5" height="5" rx="1"/><rect x="2" y="15.6" width="5" height="5" rx="1"/>`,
  quote: svg`<path d="M5 5v14" stroke-width="2.5"/><path d="M10 8h9M10 12h9M10 16h6"/>`,
  codeBlock: svg`<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 10-2 2 2 2M14 10l2 2-2 2"/>`,
  hr: svg`<path d="M3 12h18" stroke-width="2.5"/><path d="M6 6h12M6 18h12" opacity="0.45"/>`,
  undo: svg`<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>`,
  redo: svg`<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>`,
};

function heading(level: string): SVGTemplateResult {
  return svg`<path d="M5 6v12M13 6v12M5 12h8"/><text x="16.5" y="18" font-size="10" font-family="inherit" font-weight="700" fill=${filled.fill} stroke=${filled.stroke}>${level}</text>`;
}

function numeral(y: number, n: string): SVGTemplateResult {
  return svg`<text x="2" y=${y} font-size="7" font-family="inherit" fill=${filled.fill} stroke=${filled.stroke}>${n}</text>`;
}

const glyph = (id: ToolId): TemplateResult =>
  html`<svg class="hy-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[id]}</svg>`;

/** The button's name, with its shortcut for the tooltip. */
export function toolTip(tool: Tool, apple: boolean): string {
  return tool.keys ? `${t(tool.text)} (${shortcutLabel(tool.keys, apple)})` : t(tool.text);
}

/** What the toolbar view needs of its element. */
export interface ToolbarHost {
  state: ToolState;
  /** The id of the button that holds the tab stop. */
  stop: ToolId;
  press(id: ToolId): void;
  /** Moves the tab stop, and focus, to id. */
  move(id: ToolId): void;
}

const ORDER: ToolId[] = TOOL_GROUPS.flat().map((x) => x.id);

/** The id a key press on the toolbar moves to from id, or null for another key. */
export function stepOf(key: string, id: ToolId): ToolId | null {
  const i = ORDER.indexOf(id);
  const n = ORDER.length;
  if (key === "ArrowRight" || key === "ArrowDown") return ORDER[(i + 1) % n]!;
  if (key === "ArrowLeft" || key === "ArrowUp") return ORDER[(i - 1 + n) % n]!;
  if (key === "Home") return ORDER[0]!;
  if (key === "End") return ORDER[n - 1]!;
  return null;
}

/** The toolbar. Buttons keep the editor's focus and selection on a mouse press. */
export function toolbarView(h: ToolbarHost): TemplateResult {
  const apple = isApple();
  const button = (tool: Tool): TemplateResult => {
    const off = h.state.off.has(tool.id);
    return html`<button type="button" class="hyc-md-tool" data-tool=${tool.id} tabindex=${h.stop === tool.id ? 0 : -1}
      aria-label=${t(tool.text)} title=${off ? t("mdNotAvailable", toolTip(tool, apple)) : toolTip(tool, apple)}
      aria-keyshortcuts=${tool.keys ? ariaShortcut(tool.keys, apple) : nothing}
      aria-pressed=${tool.toggle ? (h.state.on.has(tool.id) ? "true" : "false") : nothing}
      aria-disabled=${off ? "true" : nothing}
      @mousedown=${(e: Event) => e.preventDefault()}
      @focus=${() => h.stop !== tool.id && h.move(tool.id)}
      @click=${() => off || h.press(tool.id)}>${glyph(tool.id)}</button>`;
  };
  return html`<div class="hyc-md-toolbar" role="toolbar" aria-label=${t("mdFormatting")}
    @keydown=${(e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const to = stepOf(e.key, h.stop);
      if (!to) return;
      e.preventDefault();
      h.move(to);
    }}>${TOOL_GROUPS.map((g, i) => html`${i ? html`<span class="hyc-md-tool-sep" role="separator" aria-orientation="vertical"></span>` : nothing}${g.map(button)}`)}</div>`;
}
