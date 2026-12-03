import { validPath } from "@sourcehaven/halyard";
import { defineComponent, h, type PropType, type VNode } from "vue";
import { plainClick, useApp, type AppServices } from "./app";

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
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "pre"; text: string }
  | { t: "quote"; children: Inline[] }
  | { t: "hr" }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] };

/** How a link or image target may be used (vocabulary 12). */
export type Target = "path" | "external" | "none";

/** Classifies a link target: a server path (one leading `/`, core 10.1 rules), an http(s) URL, or neither. */
export function targetKind(href: string): Target {
  const s = href.trim();
  if (/^https?:\/\/[^\s]+$/i.test(s)) return "external";
  if (validPath(s)) return "path";
  return "none";
}

/** Reports whether href may be a link at all: a server path or an http(s) URL. */
export function safeHref(href: string): boolean {
  return targetKind(href) !== "none";
}

const INLINE =
  /`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*([^*\s][^*]*?)\*|_([^_\s][^_]*?)_|!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|<(https?:\/\/[^>\s]+)>/;

/** Parses inline Markdown: code, strong, emphasis, strike-through, links, images and autolinks. Everything else is text. */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let rest = src;
  const text = (s: string): void => {
    if (!s) return;
    const last = out[out.length - 1];
    if (last?.t === "text") last.text += s;
    else out.push({ t: "text", text: s });
  };
  for (let m = INLINE.exec(rest); m; m = INLINE.exec(rest)) {
    text(rest.slice(0, m.index));
    rest = rest.slice(m.index + m[0].length);
    if (m[1] !== undefined) out.push({ t: "code", text: m[1] });
    else if (m[2] !== undefined || m[3] !== undefined) out.push({ t: "strong", children: parseInline(m[2] ?? m[3] ?? "") });
    else if (m[4] !== undefined) out.push({ t: "del", children: parseInline(m[4]) });
    else if (m[5] !== undefined || m[6] !== undefined) out.push({ t: "em", children: parseInline(m[5] ?? m[6] ?? "") });
    else if (m[8] !== undefined) {
      const kind = targetKind(m[8]);
      if (kind === "path") out.push({ t: "image", src: m[8].trim(), alt: m[7] ?? "" });
      else if (kind === "external") out.push({ t: "link", href: m[8].trim(), children: [{ t: "text", text: m[7] || m[8] }] });
      else text(m[7] ?? "");
    } else if (m[9] !== undefined && m[10] !== undefined) {
      if (safeHref(m[10])) out.push({ t: "link", href: m[10].trim(), children: parseInline(m[9]) });
      else text(m[9]);
    } else if (m[11] !== undefined) out.push({ t: "link", href: m[11], children: [{ t: "text", text: m[11] }] });
  }
  text(rest);
  return out;
}

const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/** Parses a safe subset of Markdown: paragraphs, headings, lists, quotes, rules, tables and fenced code. Raw HTML stays text. */
export function parseMarkdown(src: string): MdBlock[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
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
    if (line.includes("|") && TABLE_SEP.test(lines[i + 1] ?? "")) {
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
      for (; i < lines.length; i++) {
        const it = LIST_ITEM.exec(lines[i] ?? "");
        if (!it || (/\d/.test(it[1]!) ? "ol" : "ul") !== kind) break;
        items.push(parseInline(it[2]!));
      }
      i--;
      out.push({ t: kind, items });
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

function link(app: AppServices, href: string, children: (VNode | string)[]): VNode {
  if (targetKind(href) === "path") {
    return h(
      "a",
      {
        href: app.href(href) ?? href,
        class: "hy-md-link",
        onClick: (e: MouseEvent) => {
          if (!plainClick(e)) return;
          e.preventDefault();
          app.open(href, "drill");
        },
      },
      children,
    );
  }
  return h(
    "a",
    {
      href,
      class: "hy-md-link hy-md-link--external",
      rel: "noopener noreferrer nofollow",
      target: "_blank",
      title: href,
      onClick: (e: MouseEvent) => {
        e.preventDefault();
        if (app.confirmExternal(href)) window.open(href, "_blank", "noopener,noreferrer");
      },
    },
    children,
  );
}

function renderInline(app: AppServices, nodes: Inline[]): (VNode | string)[] {
  return nodes.map((n) => {
    switch (n.t) {
      case "text":
        return n.text;
      case "code":
        return h("code", n.text);
      case "strong":
        return h("strong", renderInline(app, n.children));
      case "em":
        return h("em", renderInline(app, n.children));
      case "del":
        return h("del", renderInline(app, n.children));
      case "link":
        return link(app, n.href, renderInline(app, n.children));
      case "image": {
        const url = app.asset(n.src);
        return url ? h("img", { src: url, alt: n.alt, loading: "lazy", referrerpolicy: "same-origin" }) : link(app, n.src, [n.alt || n.src]);
      }
      case "br":
        return h("br");
    }
  });
}

function renderBlock(app: AppServices, b: MdBlock): VNode {
  switch (b.t) {
    case "p":
      return h("p", renderInline(app, b.children));
    case "h":
      return h(`h${Math.min(6, b.level + 2)}`, renderInline(app, b.children));
    case "ul":
    case "ol":
      return h(b.t, b.items.map((it) => h("li", renderInline(app, it))));
    case "pre":
      return h("pre", [h("code", b.text)]);
    case "quote":
      return h("blockquote", renderInline(app, b.children));
    case "hr":
      return h("hr");
    case "table":
      return h("table", [
        h("thead", [h("tr", b.head.map((c) => h("th", renderInline(app, c))))]),
        h("tbody", b.rows.map((r) => h("tr", r.map((c) => h("td", renderInline(app, c)))))),
      ]);
  }
}

/**
 * Renders Markdown source safely as Vue nodes (vocabulary 12). No HTML is
 * interpreted. Server paths navigate in the app; http(s) links open only
 * after the user confirms the URL; images load only from server paths,
 * others show as a link with the alt text.
 */
export const MarkdownView = defineComponent({
  name: "MarkdownView",
  props: { source: { type: String as PropType<string>, required: true } },
  setup(props) {
    const app = useApp();
    return () => h("div", { class: "hy-markdown" }, parseMarkdown(props.source).map((b) => renderBlock(app, b)));
  },
});
