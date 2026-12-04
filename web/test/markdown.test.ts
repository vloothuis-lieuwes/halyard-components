import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { h } from "vue";
import { appKey, sameOriginPath, standaloneServices } from "../src/app";
import { MarkdownView, MAX_SOURCE, parseMarkdown, safeHref } from "../src/markdown";

describe("markdown", () => {
  it("parses headings, lists, code and inline marks", () => {
    expect(parseMarkdown("# Title\n\nSome **bold** and `code`.\n\n- a\n- b\n\n```\nx < y\n```")).toEqual([
      { t: "h", level: 1, children: [{ t: "text", text: "Title" }] },
      {
        t: "p",
        children: [
          { t: "text", text: "Some " },
          { t: "strong", children: [{ t: "text", text: "bold" }] },
          { t: "text", text: " and " },
          { t: "code", text: "code" },
          { t: "text", text: "." },
        ],
      },
      { t: "ul", items: [[{ t: "text", text: "a" }], [{ t: "text", text: "b" }]] },
      { t: "pre", text: "x < y" },
    ]);
  });

  it("never renders raw HTML or unsafe links", () => {
    const src = '<img src=x onerror="alert(1)"> [click](javascript:alert(1)) [ok](https://example.test) <script>x</script>';
    const w = mount({ render: () => h(MarkdownView, { source: src }) });
    expect(w.find("img").exists()).toBe(false);
    expect(w.find("script").exists()).toBe(false);
    expect(w.text()).toContain("<img src=x");
    const links = w.findAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]!.attributes("href")).toBeUndefined();
    expect(links[0]!.attributes("data-href")).toBe("https://example.test");
  });

  it("opens an external link only after the confirm, also from the keyboard", async () => {
    const asked: string[] = [];
    const opened: string[] = [];
    const orig = window.open;
    window.open = ((u: string) => (opened.push(u), null)) as typeof window.open;
    try {
      const app = { ...standaloneServices(), confirmExternal: (u: string) => (asked.push(u), false) };
      const w = mount({ render: () => h(MarkdownView, { source: "[x](https://a.test/p)" }) }, { global: { provide: { [appKey as symbol]: app } } });
      const a = w.find("a");
      expect(a.attributes("href")).toBeUndefined();
      await a.trigger("click");
      await a.trigger("keydown", { key: "Enter" });
      expect(asked).toEqual(["https://a.test/p", "https://a.test/p"]);
      expect(opened).toEqual([]);
    } finally {
      window.open = orig;
    }
  });

  it("rejects targets with control, format or line-separator characters", () => {
    for (const bad of ["https://a.test/\u0001x", "https://a.test/\u0085x", "https://a.test/\u202Efdp.exe", "https://a.test/\u2028x", "/e/\u202E1", "/\\evil.test", "/a\tb"]) {
      expect(safeHref(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it("draws a path link that leaves the origin as text", () => {
    const app = { ...standaloneServices(), href: (p: string) => sameOriginPath(p, "https://app.test") ?? undefined };
    const w = mount({ render: () => h(MarkdownView, { source: "[x](/%5Cevil.test) [y](/ok)" }) }, { global: { provide: { [appKey as symbol]: app } } });
    expect(w.findAll("a").map((a) => a.text())).toEqual(["y"]);
    expect(w.text()).toContain("x");
  });

  it("parses the worst-case input in bounded time and cuts long sources", () => {
    for (const src of ["[a".repeat(50_000), "**a".repeat(35_000), "`a".repeat(50_000), "![x](" + "a".repeat(100_000)]) {
      const t = performance.now();
      parseMarkdown(src);
      expect(performance.now() - t, src.slice(0, 6)).toBeLessThan(1000);
    }
    const long = parseMarkdown("a".repeat(MAX_SOURCE + 10));
    const text = JSON.stringify(long);
    expect(text.length).toBeLessThan(MAX_SOURCE + 200);
    expect(text).toContain("…");
  });

  it("allows only safe hrefs", () => {
    expect(safeHref("https://a.test")).toBe(true);
    expect(safeHref("/item/1")).toBe(true);
    expect(safeHref("item/a:b")).toBe(false);
    expect(safeHref("//evil.test/x")).toBe(false);
    expect(safeHref("mailto:a@b.test")).toBe(false);
    expect(safeHref("javascript:alert(1)")).toBe(false);
    expect(safeHref(" JAVASCRIPT:alert(1)")).toBe(false);
    expect(safeHref("data:text/html,x")).toBe(false);
  });
});
