import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { h } from "vue";
import { MarkdownView, parseMarkdown, safeHref } from "../src/markdown";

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
    expect(links[0]!.attributes("href")).toBe("https://example.test");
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
