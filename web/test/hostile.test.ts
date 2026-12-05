import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it, vi } from "vitest";
import { externalTarget } from "../src/paths";
import { download } from "../src/ui";
import { fixturePage, loadFixtures } from "./fixtures";
import { mount } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const BAD_PATHS = ["//evil.test/x", "/\\evil", "/a\u0001b", "evil", ""];

describe("download paths", () => {
  it("leaves out download links with a path the client may not follow, and never fetches one", async () => {
    const page = fixturePage("item.json");
    const blocks = page.blocks.map((b) => b.id);
    page.links = BAD_PATHS.map((path, i) => ({ id: `d${i}`, kind: "halyard-components.download@1", from: blocks[0]!, to: blocks[1] ?? blocks[0]!, props: { path, name: "x" } }));
    const files = { upload: vi.fn(), download: vi.fn(async () => {}) };
    const { app } = await mount(page, undefined, { files });
    expect(app.querySelector(".hy-download")).toBeNull();
    // Called directly, the helper refuses too, whatever the transport does.
    for (const [i, path] of BAD_PATHS.entries()) {
      const fake = { page: { path: "/p" }, files, update() {} } as unknown as Parameters<typeof download>[0];
      await download(fake, { id: `d${i}`, kind: "halyard-components.download@1", from: "a", to: "b", props: { path } });
    }
    expect(files.download).not.toHaveBeenCalled();
  });
});

describe("external menu entries", () => {
  it("go nowhere with control, format or line-separator characters", () => {
    const origin = "https://app.test";
    expect(externalTarget("/a/b", origin)).toBe("same");
    expect(externalTarget("https://other.test/x", origin)).toBe("new");
    for (const href of ["/a\u0085b", "https://other.test/‮gpj", "/a b", "https://other.test/a​b", "javascript:alert(1)", "//other.test"]) {
      expect(externalTarget(href, origin), JSON.stringify(href)).toBeNull();
    }
  });
});

/** Values of the wrong type for any prop. */
const WRONG: unknown[] = [null, 42, "text", [1, [2]], { nested: { deep: true } }, " \u0085‮<script>alert(1)</script>"];

describe("wrong types", () => {
  it.each(loadFixtures().map((f) => [f.file] as const))("%s: props of the wrong type never crash the page", async (file) => {
    for (const [n, bad] of WRONG.entries()) {
      const page = fixturePage(file) as Page;
      const set = (x: { props?: Record<string, unknown> }): void => {
        const props = x.props ?? {};
        x.props = Object.fromEntries(Object.keys(props).length ? Object.keys(props).map((k) => [k, bad]) : [["x", bad]]);
      };
      page.blocks.forEach(set);
      (page.markup ?? []).forEach(set);
      (page.links ?? []).forEach(set);
      page.props = Object.fromEntries(Object.keys(page.props ?? { x: 1 }).map((k) => [k, bad]));
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const { app } = await mount(page);
      expect(app.querySelector(".hy-page"), `${file} #${n}`).not.toBeNull();
      expect(app.querySelector("script"), `${file} #${n}`).toBeNull();
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
      app.remove();
    }
  });
});
