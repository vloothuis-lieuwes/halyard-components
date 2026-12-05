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
});
