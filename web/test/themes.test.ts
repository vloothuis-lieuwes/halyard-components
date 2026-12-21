/*
 * App themes (DESIGN-lit.md section 8): the example themes in demo/themes/
 * set only properties the package reads, have a dark variant and keep AA
 * contrast; the theme properties of the package fall back to today's look.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = `${import.meta.dirname}/../src`;
const themeDir = `${import.meta.dirname}/../demo/themes`;
const read = (p: string): string => readFileSync(p, "utf8");
const packageText = [
  ...readdirSync(src).filter((f) => /\.(css|ts)$/.test(f)).map((f) => read(`${src}/${f}`)),
  ...readdirSync(`${src}/styles`).map((f) => read(`${src}/styles/${f}`)),
].join("\n");
const themes = readdirSync(themeDir).filter((f) => f.endsWith(".css")).map((f) => ({ name: f.slice(0, -4), css: read(`${themeDir}/${f}`) }));

/** The custom properties a stylesheet sets, with their last value. */
function props(css: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)/g)) out.set(m[1]!, m[2]!.trim());
  return out;
}

/** The body of the first rule whose selector is exactly sel. */
function block(css: string, sel: string): string {
  const at = css.indexOf(`${sel} {`);
  if (at < 0) return "";
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** Text on background pairs that must reach 4.5:1 where a theme sets both. */
const pairs: [string, string][] = [
  ["--rl-color-text", "--rl-color-bg"],
  ["--rl-color-text", "--hy-page-bg"],
  ["--rl-color-text-muted", "--rl-color-bg"],
  ["--rl-color-text-muted", "--hy-page-bg"],
  ["--hy-accent-text", "--rl-color-bg"],
  ["--hy-accent-text", "--rl-color-bg-selected"],
  ["--rl-color-text-inverse", "--rl-color-accent"],
  ["--rl-color-text-inverse", "--rl-color-accent-hover"],
  ["--rl-color-text-inverse", "--rl-color-danger"],
  ["--rl-color-danger", "--rl-color-bg"],
  ["--rl-color-danger", "--rl-color-danger-bg"],
  ["--rl-color-success-fg", "--rl-color-success-bg"],
  ["--rl-color-warning-fg", "--rl-color-warning-bg"],
];

describe("theme properties of the package", () => {
  it.each(["--hy-page-bg", "--hy-accent-text", "--hy-card-radius", "--hy-card-padding", "--hy-tag-radius", "--hy-main-weight"])(
    "reads %s only with a fallback, so a page without a theme looks as before",
    (p) => {
      const uses = [...packageText.matchAll(new RegExp(`var\\(${p}([,)])`, "g"))];
      expect(uses.length).toBeGreaterThan(0);
      for (const u of uses) expect(u[1]).toBe(",");
      // Nothing in the package sets it.
      expect(packageText).not.toMatch(new RegExp(`${p}\\s*:`));
    },
  );
});

describe.each(themes)("example theme $name", ({ name, css }) => {
  it("sets only properties the package reads", () => {
    for (const p of props(css).keys()) expect(packageText, p).toContain(`var(${p}`);
  });

  it("scopes every rule to its root class", () => {
    const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(?:^|})\s*([^{}@]+?)\s*\{/g)].map((m) => m[1]!.trim());
    expect(selectors.length).toBeGreaterThan(0);
    for (const s of selectors) for (const part of s.split(",")) expect(part.trim(), s).toMatch(new RegExp(`^(:root)?\\.hy-${name}\\b`));
  });

  it("has a dark variant for the class and for the system setting", () => {
    expect(block(css, `:root.hy-${name}.dark`)).not.toBe("");
    expect(css).toMatch(new RegExp(`@media \\(prefers-color-scheme: dark\\) \\{\\s*:root\\.hy-${name}:not\\(\\.light\\) \\{`));
  });

  it.each([["light", `:root.hy-${name}`], ["dark", `:root.hy-${name}.dark`], ["system dark", `  :root.hy-${name}:not(.light)`]])(
    "keeps 4.5:1 text contrast in %s",
    (_, sel) => {
      const light = props(block(css, `:root.hy-${name}`));
      const own = props(block(css, sel.trim()));
      const value = (p: string): string | undefined => own.get(p) ?? light.get(p);
      let checked = 0;
      for (const [fg, bg] of pairs) {
        const [f, b] = [value(fg), value(bg)];
        if (!f || !b || !/^#[0-9a-f]{6}$/i.test(f) || !/^#[0-9a-f]{6}$/i.test(b)) continue;
        expect(contrast(f, b), `${fg} ${f} on ${bg} ${b}`).toBeGreaterThanOrEqual(4.5);
        checked++;
      }
      expect(checked).toBeGreaterThan(5);
    },
  );
});
