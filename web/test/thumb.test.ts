import type { Block, Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it } from "vitest";
import { registerBoard } from "../src/board";
import { registerTable } from "../src/table";
import { blockProps, MAX_THUMB, thumbPath } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { FakeServer, mount } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const HOSTILE = [
  "",
  "files/a.png",
  "//evil.example/a.png",
  "/\\evil.example/a.png",
  "http://evil.example/a.png",
  "https://evil.example/a.png",
  "data:image/svg+xml,<svg onload=alert(1)>",
  "javascript:alert(1)",
  "/\t/evil.example/a.png",
  "/a\nb.png",
  "/a b.png",
  "/a‮gnp.exe",
  "/a\u0085.png",
  "/" + "a".repeat(MAX_THUMB),
];

describe("thumbPath", () => {
  it("allows only server paths", () => {
    expect(thumbPath("/files/DOC-8/floor.png")).toBe("/files/DOC-8/floor.png");
    expect(thumbPath("/f?x=1")).toBe("/f?x=1");
    for (const bad of [...HOSTILE, 42, null, undefined, {}]) expect(thumbPath(bad), JSON.stringify(bad)).toBe("");
  });

  it("is read from thumb@1 on a record only", () => {
    const thumb = [{ name: "halyard-components.thumb@1", props: { path: "/files/b.png" } }];
    const of = (type: string, props: Block["props"], decor?: Block["decor"]) => blockProps({ id: "b", type, label: "B", props, decor }).thumb;
    expect(of("halyard-components.record@1", {}, thumb)).toBe("/files/b.png");
    expect(of("halyard-components.record@1", { thumb: "/files/b.png" })).toBe("");
    expect(of("halyard.entry@1", {}, thumb)).toBe("");
  });
});

function withThumbs(name: string, thumbs: string[]): Page {
  const page = fixturePage(name);
  page.blocks.forEach((b, i) => {
    if (thumbs[i]) b.decor = [...(b.decor ?? []), { name: "halyard-components.thumb@1", props: { path: thumbs[i] } }];
  });
  return page;
}

const asset = (p: string): string => `http://localhost/h${p}`;

describe("thumbnails", () => {
  it("draws a table row's thumbnail before the label, and refuses other sources", async () => {
    const page = withThumbs("table.json", ["/files/T-1/floor.png", "https://evil.example/a.png", "//evil.example/a.png"]);
    const { app } = await mount(page, new FakeServer(), { asset, setup: (a) => registerTable(a.renderers) });
    const imgs = [...app.querySelectorAll<HTMLImageElement>("img.hy-thumb")];
    expect(imgs).toHaveLength(1);
    const img = imgs[0]!;
    expect(img.closest("[data-hy-block]")!.getAttribute("data-hy-block")).toBe("T-1");
    expect(img.closest("th")).not.toBeNull();
    expect(img.getAttribute("src")).toBe("http://localhost/h/files/T-1/floor.png");
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("referrerpolicy")).toBe("same-origin");
    expect(img.closest("a")).toBeNull();
    expect(app.innerHTML).not.toContain("evil.example");
  });

  it("hides a thumbnail that fails to load", async () => {
    const page = withThumbs("table.json", ["/files/T-1/missing.png"]);
    const { app } = await mount(page, new FakeServer(), { asset, setup: (a) => registerTable(a.renderers) });
    const img = app.querySelector<HTMLImageElement>("img.hy-thumb")!;
    expect(img.hidden).toBe(false);
    img.dispatchEvent(new Event("error"));
    expect(img.hidden).toBe(true);
    img.dispatchEvent(new Event("load"));
    expect(img.hidden).toBe(false);
  });

  it("draws a card's thumbnail on the board", async () => {
    const page = withThumbs("board.json", ["/files/T-1/a.png", "javascript:alert(1)", "data:image/png;base64,AAAA"]);
    const { app } = await mount(page, new FakeServer(), { asset, setup: (a) => registerBoard(a.renderers) });
    const imgs = [...app.querySelectorAll<HTMLImageElement>("img.hy-thumb")];
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual(["http://localhost/h/files/T-1/a.png"]);
    expect(imgs[0]!.closest('[data-hy-block="T-1"]')).not.toBeNull();
    expect(app.innerHTML).not.toContain("javascript:");
    expect(app.innerHTML).not.toContain("data:image");
  });

  it("draws nothing when the app loads no images", async () => {
    const page = withThumbs("table.json", ["/files/T-1/floor.png"]);
    const { app } = await mount(page, new FakeServer(), { setup: (a) => registerTable(a.renderers) });
    expect(app.querySelector("img")).toBeNull();
  });
});

describe("a page's thumbnail", () => {
  const withPageThumb = (path: string): Page => ({
    ...fixturePage("table.json"),
    decor: [{ name: "halyard-components.thumb@1", props: { path } }],
  });

  it("draws the image before the page title, without text of its own", async () => {
    const { app } = await mount(withPageThumb("/files/clients/liss.png"), new FakeServer(), { asset, setup: (a) => registerTable(a.renderers) });
    const title = app.querySelector(".hy-main-area .hy-title")!;
    const img = title.querySelector<HTMLImageElement>("img.hy-title-image")!;
    expect(img.getAttribute("src")).toBe("http://localhost/h/files/clients/liss.png");
    expect(img.getAttribute("alt")).toBe("");
    expect(img.closest("a")).toBeNull();
    expect(title.textContent!.trim()).toBe(fixturePage("table.json").title);
  });

  it("refuses every source but a server path", async () => {
    for (const bad of HOSTILE) {
      const { app } = await mount(withPageThumb(bad), new FakeServer(), { asset, setup: (a) => registerTable(a.renderers) });
      expect(app.querySelector(".hy-title img"), JSON.stringify(bad)).toBeNull();
      expect(app.querySelector(".hy-title")!.textContent!.trim()).toBe(fixturePage("table.json").title);
      app.remove();
    }
  });
});
