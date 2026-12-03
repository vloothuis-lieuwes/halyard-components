import { defineComponent, h, type PropType, type VNode } from "vue";

/** An inline Markdown node. */
export type Inline =
  | { t: "text"; text: string }
  | { t: "code"; text: string }
  | { t: "strong" | "em"; children: Inline[] }
  | { t: "link"; href: string; children: Inline[] }
  | { t: "br" };

/** A block-level Markdown node. */
export type MdBlock =
  | { t: "p"; children: Inline[] }
  | { t: "h"; level: number; children: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "pre"; text: string }
  | { t: "quote"; children: Inline[] };

/** Reports whether href is safe to link: http(s), mailto, or a relative reference. */
export function safeHref(href: string): boolean {
  const h = href.trim();
  if (/^(https?:|mailto:)/i.test(h)) return true;
  const colon = h.indexOf(":");
  if (colon < 0) return true;
  const cut = h.search(/[/?#]/);
  return cut >= 0 && cut < colon;
}

const INLINE = /`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|\*([^*\s][^*]*?)\*|_([^_\s][^_]*?)_|\[([^\]]+)\]\(([^)\s]+)\)/;

/** Parses inline Markdown: code, strong, emphasis and links. Everything else is text. */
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
    else if (m[4] !== undefined || m[5] !== undefined) out.push({ t: "em", children: parseInline(m[4] ?? m[5] ?? "") });
    else if (m[6] !== undefined && m[7] !== undefined) {
      if (safeHref(m[7])) out.push({ t: "link", href: m[7], children: parseInline(m[6]) });
      else text(m[6]);
    }
  }
  text(rest);
  return out;
}

const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;

/** Parses a small, safe subset of Markdown: paragraphs, headings, lists, quotes and fenced code. Raw HTML stays text. */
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

function renderInline(nodes: Inline[]): (VNode | string)[] {
  return nodes.map((n) => {
    switch (n.t) {
      case "text":
        return n.text;
      case "code":
        return h("code", n.text);
      case "strong":
        return h("strong", renderInline(n.children));
      case "em":
        return h("em", renderInline(n.children));
      case "link":
        return h("a", { href: n.href, rel: "noopener noreferrer nofollow" }, renderInline(n.children));
      case "br":
        return h("br");
    }
  });
}

function renderBlock(b: MdBlock): VNode {
  switch (b.t) {
    case "p":
      return h("p", renderInline(b.children));
    case "h":
      return h(`h${Math.min(6, b.level + 2)}`, renderInline(b.children));
    case "ul":
    case "ol":
      return h(b.t, b.items.map((it) => h("li", renderInline(it))));
    case "pre":
      return h("pre", [h("code", b.text)]);
    case "quote":
      return h("blockquote", renderInline(b.children));
  }
}

/** Renders Markdown source safely as Vue nodes. No HTML is interpreted; unsafe links render as text. */
export const MarkdownView = defineComponent({
  name: "MarkdownView",
  props: { source: { type: String as PropType<string>, required: true } },
  setup(props) {
    return () => h("div", { class: "hy-markdown" }, parseMarkdown(props.source).map(renderBlock));
  },
});
