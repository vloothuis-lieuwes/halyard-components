import type { Page } from "@sourcehaven/halyard";
import { afterEach, describe, expect, it, vi } from "vitest";
import { externalTarget } from "../src/paths";
import { downloadable, fileName } from "../src/download";
import { fixturePage, loadFixtures } from "./fixtures";
import { mount } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const BAD_PATHS = ["//evil.test/x", "/\\evil", "/a\u0001b", "evil", ""];

describe("download paths", () => {
  it("does not offer a download action with a path the client may not follow, and never fetches one", async () => {
    const page = fixturePage("item.json");
    const target = page.blocks[0]!.id;
    page.actions = BAD_PATHS.map((path, i) => ({ id: `d${i}`, kind: "halyard-components.download@1", label: `Get ${i}`, scope: { level: "block" as const, target }, props: { path, name: "x" } }));
    const files = { upload: vi.fn(), download: vi.fn(async () => {}) };
    const { app } = await mount(page, undefined, { files });
    for (const i of BAD_PATHS.keys()) expect(app.querySelector(`[data-action="d${i}"]`)).toBeNull();
    for (const path of [...BAD_PATHS, "/f#x"]) expect(downloadable({ path, name: "" })).toBe(false);
    expect(files.download).not.toHaveBeenCalled();
  });

  it("cleans the suggested file name", () => {
    expect(fileName("../../etc/passwd")).toBe("passwd");
    expect(fileName("rapport\u202efdp.exe")).toBe("rapportfdp.exe");
    expect(fileName("a\u2028b\u0000c\u200bd.odt")).toBe("abcd.odt");
    expect(fileName("C:\\x\\y.txt")).toBe("y.txt");
    expect(fileName("..")).toBe("");
    expect([...fileName("é".repeat(300))]).toHaveLength(255);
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
