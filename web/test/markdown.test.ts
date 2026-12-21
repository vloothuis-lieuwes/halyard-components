import { render } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { markdown, MAX_SOURCE, parseInline, parseMarkdown, safeHref, type MarkdownHost } from "../src/markdown";
import { sameOriginPath } from "../src/paths";
import { fixturePage } from "./fixtures";
import { FakeServer, mount, settle } from "./harness";

const realConfirm = window.confirm;

/** Stubs window.confirm, which happy-dom lacks, with a fixed answer. */
function stubConfirm(answer: boolean) {
  const fn = vi.fn((_msg?: string) => answer);
  window.confirm = fn;
  return fn;
}

afterEach(() => {
  window.confirm = realConfirm;
  document.body.innerHTML = "";
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

/** A Markdown host: hash links, no images, opened paths recorded. */
function host(over: Partial<MarkdownHost> = {}): MarkdownHost & { opened: string[] } {
  const opened: string[] = [];
  return { opened, href: (p) => `#${p}`, open: (p) => opened.push(p), asset: () => null, ...over };
}

function draw(src: string, h: MarkdownHost = host()): HTMLElement {
  const el = document.createElement("div");
  document.body.append(el);
  render(markdown(h, src), el);
  return el;
}

describe("markdown", () => {
  it("draws Milkdown's empty paragraphs as breaks and leaves code and other HTML alone", () => {
    const el = draw("<!-- hint -->\n\n## Criteria\n\n<br />\n\nAfter");
    expect(el.querySelector("p > br")).not.toBeNull();
    expect(el.textContent).not.toContain("<br");
    expect(el.textContent).toContain("After");
    expect(parseInline("<br>")).toEqual([{ t: "br" }]);
    expect(parseInline("<br/>")).toEqual([{ t: "br" }]);
    expect(parseInline("`<br />`")).toEqual([{ t: "code", text: "<br />" }]);
    expect(parseInline("<br class=x>")).toEqual([{ t: "text", text: "<br class=x>" }]);
    expect(parseMarkdown("```\n<br />\n```")).toEqual([{ t: "pre", text: "<br />" }]);
  });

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

  it("draws GFM task lists as read-only checkboxes with a count", () => {
    expect(parseMarkdown("- [x] a\n- [ ] b\n- c")[0]).toMatchObject({ t: "ul", tasks: [true, false, null] });
    const el = draw("- [x] Plan\n- [ ] Do");
    const boxes = [...el.querySelectorAll<HTMLInputElement>("li.hy-md-task input[type=checkbox]")];
    expect(boxes.map((b) => [b.checked, b.disabled])).toEqual([[true, true], [false, true]]);
    expect(el.querySelector(".hy-md-progress")?.textContent).toBe("1/2");
    expect(el.textContent).not.toContain("[ ]");
    expect(draw("- a").querySelector(".hy-md-progress")).toBeNull();
  });

  it("parses tables and strike-through", () => {
    expect(parseMarkdown("| a | b |\n|---|---|\n| 1 | 2 |")[0]).toMatchObject({ t: "table" });
    expect(parseMarkdown("~~x~~")[0]).toMatchObject({ t: "p", children: [{ t: "del" }] });
  });

  it("never renders raw HTML or unsafe links", () => {
    const src = '<img src=x onerror="alert(1)"> [click](javascript:alert(1)) [ok](https://example.test) <script>x</script>';
    const el = draw(src);
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector("script")).toBeNull();
    expect(el.textContent).toContain("<img src=x");
    const links = el.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toBeNull();
    expect(links[0]!.getAttribute("data-href")).toBe("https://example.test");
  });

  it("opens an external link only after the confirm, also from the keyboard", () => {
    const asked = stubConfirm(false);
    const opened = vi.spyOn(window, "open").mockImplementation(() => null);
    const a = draw("[x](https://a.test/p)").querySelector("a")!;
    expect(a.getAttribute("href")).toBeNull();
    a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    a.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(asked).toHaveBeenCalledTimes(2);
    expect(String(asked.mock.calls[0]![0])).toContain("https://a.test/p");
    expect(opened).not.toHaveBeenCalled();
  });

  it("opens a confirmed external link without opener or referrer", () => {
    stubConfirm(true);
    const opened = vi.spyOn(window, "open").mockImplementation(() => null);
    draw("[x](https://a.test/p)").querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(opened).toHaveBeenCalledWith("https://a.test/p", "_blank", "noopener,noreferrer");
  });

  it("rejects targets with control, format or line-separator characters", () => {
    for (const bad of ["https://a.test/\u0001x", "https://a.test/\u0085x", "https://a.test/‮fdp.exe", "https://a.test/ x", "/e/‮1", "/\\evil.test", "/a\tb"]) {
      expect(safeHref(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it("draws a path link that leaves the origin as text", () => {
    const el = draw("[x](/%5Cevil.test) [y](/ok)", host({ href: (p) => sameOriginPath(p, "https://app.test") }));
    expect([...el.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["y"]);
    expect(el.textContent).toContain("x");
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

describe("markdown rules on a page", () => {
  it("navigates server paths, confirms external links and loads only server images", async () => {
    const confirm = stubConfirm(false);
    const win = vi.spyOn(window, "open").mockImplementation(() => null);
    const page = fixturePage("item.json");
    page.blocks.push({ id: "md", type: "halyard-components.text@1", label: "Notes", props: { text: "x", markdown: "[a](/e/1) [b](https://x.test/y) ![p](/f/p.png) ![q](https://t.test/q.png) [c](rel/path)" } });
    const server = new FakeServer();
    server.pages["/e/1"] = { halyard: "2.0", path: "/e/1", title: "E1", position: "p1", blocks: [] };
    const { app } = await mount(page, server, {
      asset: (p) => `/api${p}`,
      setup: (a) => {
        a.routing = "hash";
      },
    });
    const md = app.querySelector('[data-hy-block="md"] .hy-markdown')!;
    const links = [...md.querySelectorAll<HTMLElement>(".hy-md-link")];
    const internal = links.find((l) => l.textContent === "a")!;
    expect(internal.getAttribute("href")).toBe("#/e/1");
    internal.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await settle(app);
    expect(server.fetched).toContain("/e/1");
    const ext = links.find((l) => l.textContent === "b")!;
    ext.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(String(confirm.mock.calls[0]![0])).toContain("https://x.test/y");
    expect(win).not.toHaveBeenCalled();
    expect([...md.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(["/api/f/p.png"]);
    expect(links.find((l) => l.textContent === "q")?.getAttribute("data-href")).toBe("https://t.test/q.png");
    expect(md.textContent).toContain("c");
    expect(links.some((l) => l.textContent === "c")).toBe(false);
  });
});

describe("autolinks", () => {
  it("follow the same target rules as other links", () => {
    expect(parseInline("<https://good.example/path>")).toEqual([{ t: "link", href: "https://good.example/path", children: [{ t: "text", text: "https://good.example/path" }] }]);
    for (const bad of ["<https://good.example/‮gpj.exe>", "<https://a.example/ x>"]) {
      expect(parseInline(bad).some((n) => n.t === "link"), bad).toBe(false);
    }
  });
});

describe("backslash escapes", () => {
  it("make ASCII punctuation plain text", () => {
    expect(parseInline("Niet goed\\. Kies \\*een\\* ander\\!")).toEqual([{ t: "text", text: "Niet goed. Kies *een* ander!" }]);
    expect(parseInline("\\[x\\](/a)")).toEqual([{ t: "text", text: "[x](/a)" }]);
    expect(parseInline("a\\b")).toEqual([{ t: "text", text: "a\\b" }]);
  });
  it("keep a list marker as text", () => {
    expect(parseMarkdown("\\- geen lijst")).toEqual([{ t: "p", children: [{ t: "text", text: "- geen lijst" }] }]);
  });
});

describe("markdown comments", () => {
  it("drops HTML comments, also over several lines, and keeps other raw HTML as text", () => {
    const md = "<!-- Voor een lezer.\nDrie vragen. -->\n# Kop\n\nA <!-- x --> b <b>c</b>";
    expect(parseMarkdown(md)).toEqual([
      { t: "h", level: 1, children: [{ t: "text", text: "Kop" }] },
      { t: "p", children: [{ t: "text", text: "A  b <b>c</b>" }] },
    ]);
  });

  it("keeps comments inside fenced code and an unclosed comment as text", () => {
    expect(parseMarkdown("```\n<!-- kept -->\n```")).toEqual([{ t: "pre", text: "<!-- kept -->" }]);
    expect(parseMarkdown("a <!-- open")).toEqual([{ t: "p", children: [{ t: "text", text: "a <!-- open" }] }]);
  });

  it("stays fast on many unclosed comment openers", () => {
    const t0 = performance.now();
    parseMarkdown("<!--".repeat(20_000));
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
