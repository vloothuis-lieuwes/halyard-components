import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shell = readFileSync(`${import.meta.dirname}/../src/styles/shell.css`, "utf8");

describe("shell stylesheet", () => {
  it("hides the Live badge but keeps the other stream states", () => {
    expect(shell).toContain("halyard-app .hy-badge.hy-live { display: none; }");
    expect(shell).toMatch(/\.hy-badge\.hy-connecting::before/);
  });

  it("keeps the sidebar footer in the scrolling sidebar, not pinned", () => {
    const rules = shell.split("\n").filter((l) => /hy-sidebar-footer|hy-side-footer|hy-menu-footer/.test(l));
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) expect(r).not.toMatch(/sticky|fixed/);
    expect(shell).toMatch(/halyard-app \.hy-sidebar \{[^}]*overflow-y: auto/);
  });

  it("slides a closed overlay and a closed second page back the way they came, and fades them with reduced motion", () => {
    const rule = (sel: string): string => shell.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule("halyard-app .hy-regions-overlay.hy-leaving")).toMatch(/animation: hyc-flyout-back var\(--rl-duration-base\) ease-out forwards/);
    expect(shell).toMatch(/^halyard-app \.hy-regions-overlay > \.hy-region-column\.hy-leaving \{ width: 760px;[^}]*animation: hyc-flyout-back/m);
    // The open animation of the second page inside a leaving overlay does not play again.
    expect(rule("halyard-app .hy-regions-overlay.hy-leaving .hy-region-pages > .hy-region-column:last-child")).toContain("animation: none");
    expect(shell).toMatch(/@keyframes hyc-flyout-back \{\s*from \{ transform: none;[^}]*\}\s*to \{ transform: translateX\(-100%\);/);
    const reduced = shell.match(/@media \(prefers-reduced-motion: reduce\) \{\n  halyard-app \.hy-regions-overlay,[\s\S]*?\n\}/)?.[0] ?? "";
    expect(reduced).toMatch(/\.hy-leaving \{ animation: hyc-flyout-fade-back var\(--rl-duration-fast\)/);
  });
});

const atlas = readFileSync(`${import.meta.dirname}/../src/styles/atlas.css`, "utf8");

describe("danger actions in a button row", () => {
  it("puts them last by visual order only", () => {
    expect(shell).toContain("halyard-app .hy-form > .hy-buttons > button.hy-danger { order: 1; }");
  });

  it("sets them apart at the far end of a form with inputs in the Atlas theme", () => {
    expect(atlas).toContain(".hy-atlas .hy-form:has(.hy-input) > .hy-buttons:has(> button:not(.hy-danger)) > button.hy-danger:not(.hy-danger ~ .hy-danger) { margin-inline-start: auto; }");
  });
});
