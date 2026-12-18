import { validPath } from "@sourcehaven/halyard";
import { html, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { live } from "lit/directives/live.js";
import { t } from "./i18n";
import { isTableSep, Marking, markSource, unmark } from "./marks";
import type { Mark } from "@sourcehaven/halyard";

/** An inline Markdown node. */
export type Inline =
  | { t: "text"; text: string }
  | { t: "code"; text: string }
  | { t: "strong" | "em" | "del"; children: Inline[] }
  | { t: "link"; href: string; children: Inline[] }
  | { t: "image"; src: string; alt: string }
  | { t: "br" };

/** A block-level Markdown node. */
export type MdBlock =
  | { t: "p"; children: Inline[] }
  | { t: "h"; level: number; children: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][]; tasks?: (boolean | null)[]; lines?: number[] }
  | { t: "pre"; text: string }
  | { t: "quote"; children: Inline[] }
  | { t: "hr" }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] };

/** How a link or image target may be used (vocabulary 12). */
export type Target = "path" | "external" | "none";

/** Classifies a link target: a server path (one leading `/`, core 10.1 rules), an http(s) URL, or neither. */
export function targetKind(href: string): Target {
  const s = href.trim();
  /* Control and format characters (U+0085, U+202E) could make the shown URL differ from the real one. */
  if (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(s)) return "none";
  if (/^https?:\/\/[^\s]+$/i.test(s)) return "external";
  if (validPath(s)) return "path";
  return "none";
}

/** Reports whether href may be a link at all: a server path or an http(s) URL. */
export function safeHref(href: string): boolean {
  return targetKind(href) !== "none";
}

/* Spans and targets have bounded lengths, so a failed match scans at most a
   few kilobytes and parsing stays linear in the source (vocabulary 12). */
const INLINE =
  /`([^`]{1,1000})`|\*\*(.{1,1000}?)\*\*|__(.{1,1000}?)__|~~(.{1,1000}?)~~|\*([^*\s][^*]{0,999}?)\*|_([^_\s][^_]{0,999}?)_|!\[([^\]]{0,1000})\]\(([^)\s]{1,2048})\)|\[([^\]]{1,1000})\]\(([^)\s]{1,2048})\)|<(https?:\/\/[^>\s]{1,2048})>|\\([!-\/:-@[-`{-~])/g;

/** The longest Markdown source drawn; the rest is cut and marked. */
export const MAX_SOURCE = 100_000;

/** Parses inline Markdown: code, strong, emphasis, strike-through, links, images, autolinks and backslash escapes. Everything else is text. */
export function parseInline(src: string): Inline[] {
  // Milkdown serializes an empty paragraph or table cell as a lone break.
  // Use the ordinary line-break node, never an HTML renderer.
  if (/^<br[ \t]*\/?>$/i.test(src)) return [{ t: "br" }];
  const out: Inline[] = [];
  const text = (s: string): void => {
    if (!s) return;
    const last = out[out.length - 1];
    if (last?.t === "text") last.text += s;
    else out.push({ t: "text", text: s });
  };
  const re = new RegExp(INLINE.source, "g");
  let at = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    text(src.slice(at, m.index));
    at = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: "code", text: m[1] });
    else if (m[2] !== undefined || m[3] !== undefined) out.push({ t: "strong", children: parseInline(m[2] ?? m[3] ?? "") });
    else if (m[4] !== undefined) out.push({ t: "del", children: parseInline(m[4]) });
    else if (m[5] !== undefined || m[6] !== undefined) out.push({ t: "em", children: parseInline(m[5] ?? m[6] ?? "") });
    else if (m[8] !== undefined) {
      // Mark markers in a target move after the node (vocabulary 12.2).
      const [src, moved] = unmark(m[8]);
      const kind = targetKind(src);
      if (kind === "path") out.push({ t: "image", src: src.trim(), alt: m[7] ?? "" });
      else if (kind === "external") out.push({ t: "link", href: src.trim(), children: [{ t: "text", text: m[7] || src }] });
      else text(m[7] ?? "");
      text(moved);
    } else if (m[9] !== undefined && m[10] !== undefined) {
      const [href, moved] = unmark(m[10]);
      if (safeHref(href)) out.push({ t: "link", href: href.trim(), children: parseInline(m[9]) });
      else text(m[9]);
      text(moved);
    } else if (m[11] !== undefined) {
      // An autolink follows the same rules as any other link target.
      const [href] = unmark(m[11]);
      if (safeHref(href)) out.push({ t: "link", href, children: [{ t: "text", text: m[11] }] });
      else text(m[11]);
    } else if (m[12] !== undefined) {
      // A backslash before ASCII punctuation makes it plain text (CommonMark 2.4).
      text(m[12]);
    }
  }
  text(src.slice(at));
  return out;
}

const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
/** A GFM task list item: `[ ]` or `[x]` before the text. */
const TASK = /^\[([ xX])\]\s+(.*)$/;

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/**
 * Removes closed HTML comments from text, keeping their line ends so line
 * numbers stay those of the source (vocabulary 12.1). An unclosed `<!--`
 * stays text. Linear: each comment is scanned once.
 */
function stripComments(text: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = text.indexOf("<!--", at);
    if (open < 0) break;
    const close = text.indexOf("-->", open + 4);
    if (close < 0) break;
    out += text.slice(at, open) + "\n".repeat(text.slice(open, close).split("\n").length - 1);
    at = close + 3;
  }
  return out + text.slice(at);
}

/** Drops HTML comments outside fenced code, as rela's SPA does, keeping the number of lines. Other raw HTML is kept, to be shown as text. */
export function dropComments(lines: string[]): string[] {
  const out: string[] = [];
  let run: string[] = [];
  let fenced = false;
  const flush = (): void => {
    if (run.length) out.push(...stripComments(run.join("\n")).split("\n"));
    run = [];
  };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (!fenced) flush();
      fenced = !fenced;
      out.push(line);
    } else if (fenced) out.push(line);
    else run.push(line);
  }
  flush();
  return out;
}

/** Parses a safe subset of Markdown: paragraphs, headings, lists, quotes, rules, tables and fenced code. HTML comments are dropped; other raw HTML stays text. */
export function parseMarkdown(source: string): MdBlock[] {
  const src = source.length > MAX_SOURCE ? `${source.slice(0, MAX_SOURCE)}\n\n…` : source;
  const lines = dropComments(src.replace(/\r\n?/g, "\n").split("\n"));
  const out: MdBlock[] = [];
  let para: string[] = [];
  const flush = (): void => {
    if (para.length) out.push({ t: "p", children: joinLines(para) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^\s*```/.test(line)) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i] ?? ""); i++) body.push(lines[i] ?? "");
      out.push({ t: "pre", text: body.join("\n") });
      continue;
    }
    const head = /^(#{1,6})\s+(.*)$/.exec(line);
    if (head) {
      flush();
      out.push({ t: "h", level: head[1]!.length, children: parseInline(head[2]!.trim()) });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      out.push({ t: "hr" });
      continue;
    }
    if (line.includes("|") && isTableSep(lines[i + 1] ?? "")) {
      flush();
      const head = cells(line).map(parseInline);
      const rows: Inline[][][] = [];
      for (i += 2; i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim(); i++) rows.push(cells(lines[i]!).map(parseInline));
      i--;
      out.push({ t: "table", head, rows });
      continue;
    }
    const item = LIST_ITEM.exec(line);
    if (item) {
      flush();
      const kind = /\d/.test(item[1]!) ? "ol" : "ul";
      const items: Inline[][] = [];
      const tasks: (boolean | null)[] = [];
      const at: number[] = [];
      for (; i < lines.length; i++) {
        const it = LIST_ITEM.exec(lines[i] ?? "");
        if (!it || (/\d/.test(it[1]!) ? "ol" : "ul") !== kind) break;
        const task = TASK.exec(it[2]!);
        tasks.push(task ? task[1] !== " " : null);
        items.push(parseInline(task ? task[2]! : it[2]!));
        at.push(i);
      }
      i--;
      out.push(tasks.some((x) => x !== null) ? { t: kind, items, tasks, lines: at } : { t: kind, items });
      continue;
    }
    if (/^\s*>/.test(line)) {
      flush();
      const body: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i] ?? ""); i++) body.push((lines[i] ?? "").replace(/^\s*>\s?/, ""));
      i--;
      out.push({ t: "quote", children: joinLines(body) });
      continue;
    }
    if (line.trim() === "") flush();
    else para.push(line.trim());
  }
  flush();
  return out;
}

function joinLines(lines: string[]): Inline[] {
  const out: Inline[] = [];
  lines.forEach((l, i) => {
    if (i > 0) out.push(l.endsWith("  ") || lines[i - 1]!.endsWith("  ") ? { t: "br" } : { t: "text", text: " " });
    out.push(...parseInline(l));
  });
  return out;
}

/** What Markdown needs from the page: links to server paths, image URLs and the confirm before an external link. */
export interface MarkdownHost {
  /** The URL of a server path for a real link, or null. */
  href(path: string): string | null;
  /** Opens a server path in the app. */
  open(path: string): void;
  /** The URL of a server path for an image, or null. */
  asset(path: string): string | null;
}

/** Asks the user, with the full URL, whether to open an external link. */
export function confirmExternal(url: string): boolean {
  return typeof window !== "undefined" && window.confirm(`${t("openOutside")}\n\n${url}`);
}

function plainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

function link(app: MarkdownHost, href: string, children: TemplateResult): TemplateResult {
  const kind = targetKind(href);
  // Only a server path or a clean http(s) URL is a link; anything else stays text.
  if (kind === "none") return html`<span>${children}</span>`;
  if (kind === "path") {
    const to = app.href(href);
    if (!to) return html`<span>${children}</span>`;
    return html`<a class="hy-md-link" href=${to}
      @click=${(e: MouseEvent) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        app.open(href);
      }}>${children}</a>`;
  }
  // No href: a middle click, the context menu or a drag cannot open it without the confirm.
  const go = (): void => {
    if (confirmExternal(href)) window.open(href, "_blank", "noopener,noreferrer");
  };
  return html`<a role="link" tabindex="0" class="hy-md-link hy-md-link--external" title=${href} data-href=${href}
    @click=${(e: MouseEvent) => (e.preventDefault(), go())}
    @keydown=${(e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      go();
    }}>${children}</a>`;
}

/** The marks being drawn by {@link markdown}, while it renders a marked source. */
let marking: Marking | null = null;

export function renderInline(app: MarkdownHost, nodes: Inline[]): TemplateResult {
  return html`${nodes.map((n) => {
    switch (n.t) {
      case "text":
        return marking ? marking.text(n.text) : n.text;
      case "code":
        return html`<code>${marking ? marking.text(n.text) : n.text}</code>`;
      case "strong":
        return html`<strong>${renderInline(app, n.children)}</strong>`;
      case "em":
        return html`<em>${renderInline(app, n.children)}</em>`;
      case "del":
        return html`<del>${renderInline(app, n.children)}</del>`;
      case "link": {
        // Children first, then the target, in source order for the marks.
        const children = renderInline(app, n.children);
        return link(app, marking ? marking.strip(n.href) : n.href, children);
      }
      case "image": {
        const alt = marking ? marking.strip(n.alt) : n.alt;
        const src = marking ? marking.strip(n.src) : n.src;
        const url = app.asset(src);
        return url
          ? html`<img src=${url} alt=${alt} loading="lazy" referrerpolicy="same-origin" />`
          : link(app, src, html`${alt || src}`);
      }
      case "br":
        return html`<br />`;
    }
  })}`;
}

/**
 * Ticks for the task boxes of one Markdown source (vocabulary 5.3). box
 * returns the box drawn on a source line as a control: the task item's
 * index, its text and the state to show; or null for a read-only box.
 */
export interface Ticks {
  box(line: number): { index: number; text: string; done: boolean } | null;
  /** Sends the tick of task item index with its new state. */
  tick(index: number, done: boolean, text: string): void;
}

/** A list item, with a checkbox when it is a task: a control when ticks give it one, else read-only. */
export function listItem(app: MarkdownHost, it: Inline[], task: boolean | null | undefined, op?: string, content?: TemplateResult, line?: number, ticks?: Ticks): TemplateResult {
  const body = content ?? renderInline(app, it);
  if (task === null || task === undefined) return html`<li data-op=${ifDefined(op)}>${body}</li>`;
  const box = ticks && line !== undefined ? ticks.box(line) : null;
  if (box)
    return html`<li class="hy-md-task hy-md-task--tick" data-op=${ifDefined(op)} data-task=${box.index}><input type="checkbox" .checked=${live(box.done)}
      aria-label=${box.text || (box.done ? t("done") : t("notDone"))}
      @change=${(e: Event) => ticks!.tick(box.index, (e.currentTarget as HTMLInputElement).checked, box.text)} />${body}</li>`;
  return html`<li class="hy-md-task" data-op=${ifDefined(op)}><input type="checkbox" disabled .checked=${task} aria-label=${task ? t("done") : t("notDone")} />${body}</li>`;
}

/** How many task list items of the parsed source are done, out of how many; with ticks, by the state each box shows. */
export function taskCount(blocks: readonly MdBlock[], ticks?: Ticks): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const b of blocks)
    if ((b.t === "ul" || b.t === "ol") && b.tasks)
      b.tasks.forEach((t, k) => {
        if (t === null) return;
        const line = b.lines?.[k];
        const box = ticks && line !== undefined ? ticks.box(line) : null;
        total++;
        if (box ? box.done : t) done++;
      });
  return { done, total };
}

function heading(level: number, content: TemplateResult): TemplateResult {
  // Headings shift by two, so a Markdown title never outranks the page title.
  switch (Math.min(6, level + 2)) {
    case 3:
      return html`<h3>${content}</h3>`;
    case 4:
      return html`<h4>${content}</h4>`;
    case 5:
      return html`<h5>${content}</h5>`;
    default:
      return html`<h6>${content}</h6>`;
  }
}

export function renderBlock(app: MarkdownHost, b: MdBlock, ticks?: Ticks): TemplateResult {
  switch (b.t) {
    case "p":
      return html`<p>${renderInline(app, b.children)}</p>`;
    case "h":
      return heading(b.level, renderInline(app, b.children));
    case "ul":
      return html`<ul class=${ifDefined(b.tasks ? "hy-md-tasks" : undefined)}>${b.items.map((it, k) => listItem(app, it, b.tasks?.[k], undefined, undefined, b.lines?.[k], ticks))}</ul>`;
    case "ol":
      return html`<ol class=${ifDefined(b.tasks ? "hy-md-tasks" : undefined)}>${b.items.map((it, k) => listItem(app, it, b.tasks?.[k], undefined, undefined, b.lines?.[k], ticks))}</ol>`;
    case "pre":
      return html`<pre><code>${marking ? marking.strip(b.text) : b.text}</code></pre>`;
    case "quote":
      return html`<blockquote>${renderInline(app, b.children)}</blockquote>`;
    case "hr":
      return html`<hr />`;
    case "table":
      return html`<table>
        <thead><tr>${b.head.map((c) => html`<th>${renderInline(app, c)}</th>`)}</tr></thead>
        <tbody>${b.rows.map((r) => html`<tr>${r.map((c) => html`<td>${renderInline(app, c)}</td>`)}</tr>`)}</tbody>
      </table>`;
  }
}

/**
 * Renders Markdown source safely as Lit templates (vocabulary 12). No HTML
 * is interpreted: every value is a text binding. Server paths navigate in
 * the app; http(s) links open only after the user confirms the URL;
 * images load only from server paths, others show as a link with the alt
 * text. With ticks, task boxes on lines that ticks give are controls
 * (vocabulary 5.3).
 */
export function markdown(app: MarkdownHost, source: string, ticks?: Ticks, marks?: MarkdownMarks): TemplateResult {
  // A cut source draws every box read-only (vocabulary 5.3) and no marks (12.2).
  const cut = source.length > MAX_SOURCE;
  let marked = !cut && marks && marks.marks.length > 0 ? markSource(source, marks.marks) : null;
  // Markers make the source longer; one that would be cut draws no marks.
  if (marked && marked.source.length > MAX_SOURCE) marked = null;
  const blocks = parseMarkdown(marked ? marked.source : source);
  const on = cut ? undefined : ticks;
  const { done, total } = taskCount(blocks, on);
  const outer = marking;
  marking = marked && marks ? new Marking(marked.runs, marks.open) : null;
  try {
    return html`<div class="hy-markdown">
      ${total ? html`<p class="hy-md-progress" role="note" aria-label=${t("tasksDone", done, total)}>${done}/${total}</p>` : ""}
      ${blocks.map((b) => renderBlock(app, b, on))}
    </div>`;
  } finally {
    marking = outer;
  }
}

/** The marks to draw on a Markdown source (vocabulary 12.2) and what activating them does. */
export interface MarkdownMarks {
  marks: readonly Mark[];
  open(ids: string[]): void;
}
