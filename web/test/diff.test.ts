import { render } from "lit";
import { describe, expect, it } from "vitest";
import { renderedDiff, sides } from "../src/diff";
import { MAX_SOURCE, type MarkdownHost } from "../src/markdown";

const app: MarkdownHost = { href: () => null, open: () => {}, asset: () => null } as unknown as MarkdownHost;

function dom(t: ReturnType<typeof renderedDiff>): HTMLElement {
  const el = document.createElement("div");
  render(t, el);
  return el;
}

describe("renderedDiff bounds", () => {
  it("falls back when a side exceeds MAX_SOURCE", () => {
    const big = "a ".repeat(MAX_SOURCE / 2 + 1);
    expect(renderedDiff(app, big, "a", "markdown")).toBeNull();
    expect(renderedDiff(app, "a", big, "text")).toBeNull();
    expect(renderedDiff(app, "a", "b", "text")).not.toBeNull();
  });

  it("falls back over the cell budget", () => {
    const before = Array.from({ length: 300 }, (_, i) => `a${i}`).join(" ");
    const after = Array.from({ length: 300 }, (_, i) => `b${i}`).join(" ");
    expect(renderedDiff(app, before, after, "text")).not.toBeNull();
    expect(renderedDiff(app, before, after, "text", { cells: 1000 })).toBeNull();
    // Over MAX_CELLS (2M) in one table: about 1500 x 1500 tokens.
    const x = Array.from({ length: 800 }, (_, i) => `a${i}`).join(" ");
    const y = Array.from({ length: 800 }, (_, i) => `b${i}`).join(" ");
    expect(renderedDiff(app, x, y, "text")).toBeNull();
  });

  it("falls back past the deadline", () => {
    let t = 0;
    const now = () => (t += 100);
    expect(renderedDiff(app, "a b c", "a x c", "text", { deadlineMs: 50, now })).toBeNull();
    expect(renderedDiff(app, "a\n\nb", "a\n\nc", "markdown", { deadlineMs: 50, now })).toBeNull();
    t = 0;
    expect(renderedDiff(app, "a b c", "a x c", "text", { deadlineMs: 1e9, now })).not.toBeNull();
  });

  it("keeps the worst case within time and output bounds", () => {
    const hunks = Array.from({ length: 2000 }, (_, i) => ({
      op: ["equal", "insert", "delete"][i % 3]!,
      text: i % 4 ? `- item ${i % 5} z${i}\n` : `para ${i} ${"word ".repeat(8)}w${i}\n\n`,
    }));
    const { before, after } = sides(hunks);
    const t0 = performance.now();
    const out = renderedDiff(app, before, after, "markdown");
    const el = dom(out);
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(el.querySelectorAll("*").length).toBeLessThan(20 * hunks.length);
    expect(el.textContent!.length).toBeLessThanOrEqual(before.length + after.length);
  });
});
