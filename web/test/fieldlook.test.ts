import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerItem } from "../src/item";
import { registerTable } from "../src/table";
import { blockProps, fieldLinkKind, lookOf, MAX_SHOWN_TAGS } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { FakeServer, mount } from "./harness";

const realConfirm = window.confirm;

function stubConfirm(answer: boolean) {
  const fn = vi.fn((_msg?: string) => answer);
  window.confirm = fn;
  return fn;
}

afterEach(() => {
  window.confirm = realConfirm;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const click = (el: Element): boolean => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

describe("fieldLinkKind", () => {
  it("allows only http(s) with a host and mailto", () => {
    expect(fieldLinkKind("https://acme.example")).toBe("web");
    expect(fieldLinkKind("HTTP://acme.example/a?b#c")).toBe("web");
    expect(fieldLinkKind("mailto:info@acme.example")).toBe("mail");
    for (const bad of [
      "",
      "mailto:",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:x",
      "file:///etc/passwd",
      "//evil.example",
      "/w/value-url",
      "acme.example",
      "https:acme.example",
      "https://",
      "https:///path",
      " https://acme.example",
      "https://acme.example/a b",
      "https://acme.example/‮gnp.exe",
      "https://acme.example/\u0000",
      "https://acme.example/ ",
      "https://acme.example/​",
      "mailto:a@b.example\nBcc:x@y",
      "https://" + "a".repeat(2048),
    ]) {
      expect(fieldLinkKind(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("field links and tags", () => {
  const card = (props: Record<string, unknown>, looks: unknown[] = []) =>
    blockProps({ id: "c", type: "halyard-components.record@1", label: "C", props, decor: [{ name: "halyard-components.looks@1", props: { looks } }] });

  it("keeps the first link per field and drops refused ones", () => {
    const p = card({
      fields: [{ field: "site", label: "Site", value: "a" }],
      fieldLinks: [
        { field: "site", href: "javascript:alert(1)" },
        { field: "site", href: "https://acme.example" },
        { field: "mail", href: "mailto:a@acme.example" },
      ],
    });
    expect(p.links).toEqual({ mail: { href: "mailto:a@acme.example", kind: "mail" } });
    expect(lookOf(p, "site").link).toBeUndefined();
  });

  it("draws tags in order, without empty labels, and more than five as text", () => {
    const tags = Array.from({ length: MAX_SHOWN_TAGS + 1 }, (_, i) => ({ field: "many", label: `t${i}`, color: { slot: 8, of: 8 } }));
    const p = card({
      fieldTags: [{ field: "l", label: "auth", color: { slot: 1, of: 8 } }, { field: "l", label: "" }, { field: "l", label: "x", color: { slot: 99, of: 8 } }, ...tags],
      fieldLinks: [{ field: "l", href: "https://acme.example" }],
    }, [{ key: "l", tone: "danger" }]);
    // fieldTags win over looks; a swatch out of range is slot 0.
    expect(lookOf(p, "l")).toEqual({ tags: [{ label: "auth", slot: 1 }, { label: "x", slot: 0 }] });
    expect(lookOf(p, "many").tags).toBeUndefined();
    expect(lookOf(p, "__proto__")).toEqual({ link: undefined });
  });

  function itemPage(): Page {
    const page = fixturePage("item.json");
    const h = page.blocks[0]!;
    h.props = {
      ...(h.props as object),
      fields: [
        { field: "site", label: "Website", value: "acme.example" },
        { field: "email", label: "Email", value: "info@acme.example" },
        { field: "bad", label: "Bad", value: "<img src=x onerror=alert(1)>" },
        { field: "labels", label: "Labels", value: "auth, regression" },
      ],
      fieldLinks: [
        { field: "site", href: "https://acme.example" },
        { field: "email", href: "mailto:info@acme.example" },
        { field: "bad", href: "javascript:alert(1)" },
      ],
      fieldTags: [
        { field: "labels", label: "auth", color: { slot: 1, of: 8 } },
        { field: "labels", label: "<b>regression</b>", color: { slot: 8, of: 8 } },
      ],
    };
    page.actions = (page.actions ?? []).filter((a) => a.scope.level !== "field");
    return page;
  }

  it("draws links without href and opens them only after the confirm", async () => {
    const { app } = await mount(itemPage(), new FakeServer(), { setup: (a) => registerItem(a.renderers) });
    const site = app.querySelector<HTMLElement>('[data-field="site"] .hy-field-link')!;
    expect(site.getAttribute("href")).toBeNull();
    expect(site.getAttribute("title")).toBe("https://acme.example");
    expect(app.querySelector('[data-field="bad"] .hy-field-link')).toBeNull();
    expect(app.querySelector('[data-field="bad"] img')).toBeNull();
    expect(app.querySelector('[data-field="bad"]')!.textContent).toContain("<img");

    const asked = stubConfirm(false);
    const opened = vi.spyOn(window, "open").mockImplementation(() => null);
    click(site);
    site.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(asked).toHaveBeenCalledTimes(2);
    expect(String(asked.mock.calls[0]![0])).toContain("https://acme.example");
    expect(opened).not.toHaveBeenCalled();

    stubConfirm(true);
    click(site);
    expect(opened).toHaveBeenCalledWith("https://acme.example", "_blank", "noopener,noreferrer");
  });

  it("opens a mailto link in the mail app after the confirm", async () => {
    const { app } = await mount(itemPage(), new FakeServer(), { setup: (a) => registerItem(a.renderers) });
    const mail = app.querySelector<HTMLElement>('[data-field="email"] .hy-field-link')!;
    expect(mail.dataset.linkKind).toBe("mail");
    const assign = vi.fn();
    const real = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...real, assign } });
    try {
      const asked = stubConfirm(true);
      const opened = vi.spyOn(window, "open").mockImplementation(() => null);
      click(mail);
      expect(String(asked.mock.calls[0]![0])).toContain("mailto:info@acme.example");
      expect(assign).toHaveBeenCalledWith("mailto:info@acme.example");
      expect(opened).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: real });
    }
  });

  it("draws tags as pills in place of the value, as text", async () => {
    const { app } = await mount(itemPage(), new FakeServer(), { setup: (a) => registerItem(a.renderers) });
    const pills = [...app.querySelectorAll('[data-field="labels"] .hy-field-tags .hy-tag')];
    expect(pills.map((p) => p.textContent)).toEqual(["auth", "<b>regression</b>"]);
    expect(pills[0]!.classList).toContain("hyc-s1");
    expect(app.querySelector('[data-field="labels"] b')).toBeNull();
    expect(app.querySelector('[data-field="labels"]')!.textContent).not.toContain("auth, regression");
  });

  it("puts the link next to an edit control, not inside it", async () => {
    const page = fixturePage("item.json");
    page.blocks[0]!.props = { ...(page.blocks[0]!.props as object), fieldLinks: [{ field: "priority", href: "https://acme.example/p" }] };
    const { app } = await mount(page, new FakeServer(), { setup: (a) => registerItem(a.renderers) });
    const field = app.querySelector('[data-hy-block="T-1"] [data-field="priority"]')!;
    expect(field.querySelector("button.hy-field-edit .hy-field-link")).toBeNull();
    expect(field.querySelector(".hy-field-link--open")!.getAttribute("title")).toBe("https://acme.example/p");
  });

  it("draws links and tags in table cells", async () => {
    const page = fixturePage("table.json");
    const row = page.blocks.find((b) => b.type === "halyard-components.record@1")!;
    const cols = (page.props as { columns: { field: string }[] }).columns;
    const [a, b] = [cols[0]!.field, cols[1]!.field];
    row.props = {
      ...(row.props as object),
      fieldLinks: [{ field: a, href: "https://acme.example" }],
      fieldTags: [{ field: b, label: "one", color: { slot: 4, of: 8 } }],
    };
    page.actions = (page.actions ?? []).filter((x) => x.scope.level !== "field");
    const { app } = await mount(page, new FakeServer(), { setup: (x) => registerTable(x.renderers) });
    const tr = app.querySelector(`[data-hy-block="${row.id}"]`)!;
    expect(tr.querySelector(".hy-field-link")?.getAttribute("title")).toBe("https://acme.example");
    expect(tr.querySelector(".hy-field-tags .hy-tag.hyc-s4")?.textContent).toBe("one");
  });
});
