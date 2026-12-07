import type { Mark, Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_SOURCE, parseMarkdown } from "../src/markdown";
import { isTableSep, markSource, unmark } from "../src/marks";
import { markdown, type MarkdownHost } from "../src/markdown";
import { render } from "lit";
import { fixturePage } from "./fixtures";
import { mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const page = (): Page => fixturePage("widgets/thread-anchored-comment.json");
const mark = (id: string, start: number, end: number): Mark => ({ id, start, end, label: id });
const strip = (s: string): string => unmark(s)[0];

describe("markSource (vocabulary 12.2)", () => {
  it("keeps the source but for the markers", () => {
    const src = "# Title\n\n- [ ] a task\n> quoted **bold**\n\n| a | b |\n|---|---|\n| c | d |\n\n```\ncode\n```\n---\n1. one";
    const m = markSource(src, [mark("m", 0, src.length)]);
    expect(strip(m.source)).toBe(src);
    expect(m.runs.some((r) => r.length === 1)).toBe(true);
  });

  it("never puts a marker in a block prefix, fenced code, a rule or a table separator", () => {
    const src = "# Title\n- [x] done\n> quote\n```\ninside\n```\n***\n|---|---|";
    const out = markSource(src, [mark("m", 0, src.length)]).source.split("\n");
    expect(out[0]!.startsWith("# ")).toBe(true);
    expect(out[1]!.startsWith("- [x] ")).toBe(true);
    expect(out[2]!.startsWith("> ")).toBe(true);
    expect(out.slice(3, 6)).toEqual(["```", "inside", "```"]);
    expect(out[6]).toBe("***");
    expect(out[7]).toBe("|---|---|");
    // The source parses to the same blocks.
    expect(parseMarkdown(markSource(src, [mark("m", 2, 9)]).source).map((b) => b.t)).toEqual(parseMarkdown(src).map((b) => b.t));
  });

  it("moves markers out of a link target, so the link stays", () => {
    const src = "see [the docs](/w/docs) now";
    const blocks = parseMarkdown(markSource(src, [mark("m", 10, 20)]).source);
    const p = blocks[0]!;
    expect(p.t).toBe("p");
    const link = p.t === "p" ? p.children.find((n) => n.t === "link") : undefined;
    expect(link && link.t === "link" ? link.href : "").toBe("/w/docs");
  });

  it("replaces marker characters already in the source", () => {
    const src = "ab";
    const m = markSource(src, [mark("m", 0, 1)]);
    expect(strip(m.source)).toBe("a���b");
  });

  it("stays linear and bounded on the largest source with the most marks", () => {
    const src = "- [ ] *x* `y` [z](/p)\n".repeat(Math.floor(MAX_SOURCE / 22));
    const marks = Array.from({ length: 256 }, (_, i) => mark(`m${i}`, i * 7, src.length - i * 5));
    const t0 = performance.now();
    const m = markSource(src, marks);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(m.runs.length).toBeLessThanOrEqual(513);
    // One marker per line plus one per run boundary, at most 9 code units each.
    expect(m.source.length).toBeLessThan(src.length + 9 * (src.split("\n").length + 513));
  });

  it("draws no marks when the markers would make the source too long to draw", () => {
    const host: MarkdownHost = { href: () => null, open: () => {}, asset: () => null };
    const draw = (src: string, marks: Mark[]): number => {
      const el = document.createElement("div");
      render(markdown(host, src, undefined, { marks, open: () => {} }), el);
      return el.querySelectorAll("mark.hy-mark").length;
    };
    expect(draw("abc def", [mark("m", 0, 3)])).toBe(1);
    // 256 marks add about 512 markers of 3 or more code units each.
    const long = "x".repeat(MAX_SOURCE - 1000);
    const many = Array.from({ length: 256 }, (_, i) => mark(`m${i}`, i * 4, i * 4 + 2));
    expect(draw(long, many)).toBe(0);
  });

  it("checks a table separator in linear time on a hostile line", () => {
    const line = " ".repeat(MAX_SOURCE - 2) + "x";
    const t0 = performance.now();
    expect(isTableSep(line)).toBe(false);
    const m = markSource(line, [mark("m", 0, line.length)]);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(m.source.length).toBeLessThan(line.length + 20);
    expect(isTableSep("| --- | :--: |")).toBe(true);
    expect(isTableSep("--")).toBe(true);
    expect(isTableSep("|--||--|")).toBe(false);
  });
});

describe("marks on text@1 Markdown", () => {
  it("draws each mark over its passage, keeping bold and the list", async () => {
    const { app } = await mount(page());
    const body = app.querySelector('[data-hy-block="body"]')!;
    const marks = [...body.querySelectorAll("mark.hy-mark")];
    expect(marks.map((m) => m.textContent)).toEqual(["logged out", "Wait 30 minutes"]);
    expect(marks[0]!.closest("strong")).not.toBeNull();
    expect(marks[1]!.closest("li")).not.toBeNull();
    expect(marks[0]!.getAttribute("title")).toBe("Comment by Ann de Vries");
    // No marker characters reach the page.
    expect(/[-]/.test(body.textContent ?? "")).toBe(false);
    // The text is a quote target (core 6.4).
    expect(body.querySelector("[data-hy-text]")).not.toBeNull();
  });

  it("a mark with one action runs it; it sends no submit", async () => {
    const { app, server } = await mount(page());
    const marks = [...app.querySelectorAll<HTMLElement>('[data-hy-block="body"] mark.hy-mark')];
    marks[1]!.click();
    await settle(app);
    expect(server.submits).toHaveLength(0);
    expect(server.fetched).toContain("/w/thread-comments");
  });

  it("draws no marks when text is not the Markdown source", async () => {
    const p = page();
    const body = p.blocks.find((b) => b.id === "body")!;
    body.props = { ...body.props, text: "Users are logged out when the session expires." };
    body.marks = [{ id: "cm:1", start: 10, end: 20, label: "Comment" }];
    const { app } = await mount(p);
    expect(app.querySelectorAll('[data-hy-block="body"] mark.hy-mark')).toHaveLength(0);
  });

  it("marks plain text@1 through the core marked text", async () => {
    const p = page();
    const body = p.blocks.find((b) => b.id === "body")!;
    body.props = { text: "The token expires after one hour." };
    body.marks = [{ id: "cm:1", start: 4, end: 9, label: "Comment" }];
    const { app } = await mount(p);
    expect([...app.querySelectorAll('[data-hy-block="body"] mark')].map((m) => m.textContent)).toEqual(["token"]);
  });
});
