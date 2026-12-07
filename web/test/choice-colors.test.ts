import { readFileSync } from "node:fs";
import { Renderers } from "@sourcehaven/halyard/lit";
import { afterEach, describe, expect, it } from "vitest";
import { tagOf } from "../src/format";
import { registerComponents } from "../src/register";
import { choiceToken, FIELD_COLORS, T } from "../src/vocab";
import { fixturePage } from "./fixtures";
import { mount, settle } from "./harness";

afterEach(() => {
  document.body.innerHTML = "";
});

const style = readFileSync(`${import.meta.dirname}/../src/style.css`, "utf8");
const tokens = readFileSync(`${import.meta.dirname}/../src/styles/tokens.css`, "utf8");

/** The `--rl-tag-*` values of the first block of css that starts at marker. */
function tagValues(marker: string): Record<string, string> {
  const start = tokens.indexOf(marker);
  expect(start, marker).toBeGreaterThanOrEqual(0);
  const end = tokens.indexOf("}", start);
  const out: Record<string, string> = {};
  for (const m of tokens.slice(start, end).matchAll(/--(rl-tag-[a-z]+-(?:bg|fg)):\s*(#[0-9a-f]{6});/g)) out[m[1]!] = m[2]!;
  return out;
}

/** The relative luminance of #rrggbb (WCAG 2). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** The `--rl-tag-*` property that `--hyc-<name>-<part>` takes in style.css. */
function tokenSource(name: string, part: "bg" | "fg"): string {
  const m = new RegExp(`--hyc-${name}-${part}: var\\(--(rl-tag-[a-z]+-${part})\\);`).exec(style);
  expect(m, `--hyc-${name}-${part}`).not.toBeNull();
  return m![1]!;
}

describe("choice colour tokens", () => {
  const themes = {
    light: tagValues(":root {"),
    "dark (system)": tagValues("@media (prefers-color-scheme: dark)"),
    "dark (class)": tagValues(".dark {"),
  };

  it("define both properties for every palette name, as fieldColors draws it", () => {
    for (const name of FIELD_COLORS) {
      expect(tokenSource(name, "bg")).toBe(`rl-tag-${tagOf(name)}-bg`);
      expect(tokenSource(name, "fg")).toBe(`rl-tag-${tagOf(name)}-fg`);
    }
  });

  it.each(Object.entries(themes))("give text at least 4.5:1 on its background, %s", (_, values) => {
    for (const name of FIELD_COLORS) {
      const bg = values[tokenSource(name, "bg")];
      const fg = values[tokenSource(name, "fg")];
      expect(bg, name).toBeDefined();
      expect(fg, name).toBeDefined();
      expect(contrast(fg!, bg!), `${name}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("map a value to the token of its first entry, unknown names to gray, other values to none", () => {
    const colors = [
      { value: "open", color: "blue" },
      { value: "open", color: "red" },
      { value: "odd", color: "chartreuse" },
    ] as never;
    expect(choiceToken(colors, "open")).toBe("hyc-blue");
    expect(choiceToken(colors, "odd")).toBe("hyc-gray");
    expect(choiceToken(colors, "done")).toBeNull();
  });

  it("read at most 200 entries", () => {
    const colors = Array.from({ length: 201 }, (_, i) => ({ value: `v${i}`, color: "green" })) as never;
    expect(choiceToken(colors, "v199")).toBe("hyc-green");
    expect(choiceToken(colors, "v200")).toBeNull();
  });
});

describe("choice-colors@1", () => {
  it("is claimed in caps and draws no box", () => {
    const r = registerComponents(new Renderers());
    expect(r.caps).toContain(T.choiceColors);
  });

  it("colours the chosen value and follows a pick", async () => {
    const { app } = await mount(fixturePage("widgets/input-choice-colors.json"));
    const status = app.querySelector<HTMLSelectElement>('select[data-hy-input="in:status"]')!;
    expect(status.classList.contains("hy-choice-colored")).toBe(true);
    expect(status.style.getPropertyValue("--hy-choice-bg")).toBe("var(--hyc-amber-bg)");
    expect(status.style.getPropertyValue("--hy-choice-fg")).toBe("var(--hyc-amber-fg)");
    expect(app.querySelector(".hy-decor")).toBeNull();
    status.value = "done";
    status.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(app);
    expect(status.style.getPropertyValue("--hy-choice-bg")).toBe("var(--hyc-green-bg)");
  });

  it("keeps the colour on a read-only input", async () => {
    const { app } = await mount(fixturePage("widgets/input-choice-colors.json"));
    const prio = app.querySelector<HTMLSelectElement>('select[data-hy-input="in:prio"]')!;
    expect(prio.disabled).toBe(true);
    expect(prio.style.getPropertyValue("--hy-choice-bg")).toBe("var(--hyc-red-bg)");
  });

  it("ignores an entry for a value the choices do not have", async () => {
    const page = fixturePage("widgets/input-choice-colors.json");
    page.blocks[1]!.props!["value"] = "gone";
    page.blocks[1]!.decor = [{ name: T.choiceColors, props: { colors: [{ value: "gone", color: "red" }] } }];
    const { app } = await mount(page);
    const status = app.querySelector<HTMLSelectElement>('select[data-hy-input="in:status"]')!;
    expect(status.classList.contains("hy-choice-colored")).toBe(false);
    expect([...status.options].map((o) => o.value)).not.toContain("gone");
  });

  it("colours nothing for a value without an entry", async () => {
    const page = fixturePage("widgets/input-choice-colors.json");
    page.blocks[1]!.props!["value"] = "open";
    page.blocks[1]!.decor = [{ name: T.choiceColors, props: { colors: [{ value: "done", color: "green" }] } }];
    const { app } = await mount(page);
    const status = app.querySelector<HTMLSelectElement>('select[data-hy-input="in:status"]')!;
    expect(status.classList.contains("hy-choice-colored")).toBe(false);
  });
});
