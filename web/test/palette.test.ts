import { readFileSync } from "node:fs";
import { Renderers } from "@sourcehaven/halyard/lit";
import { html, render } from "lit";
import { afterEach, describe, expect, it } from "vitest";
import { colorOf } from "../src/chart";
import { MODES, PALETTES, SLOTS, TONES as TONE_PAIRS, VECTORS } from "../src/palette.gen";
import {
  applyColorVision,
  contrast,
  knownTone,
  listSlot,
  paletteCSS,
  scaleColor,
  scaleStyle,
  slotColor,
  slotOf,
  slotToken,
  stepOf,
  toneColor,
  toneIcon,
  toneToken,
  TONES,
  SLOT_SHAPES,
  VISION_ATTR,
} from "../src/palette";
import { registerComponents } from "../src/register";
import { fieldValue } from "../src/ui";
import { MAX_LOOKS } from "../src/palette";
import { blockProps, lookOf, T, valueLook, type Look } from "../src/vocab";

afterEach(() => {
  document.documentElement.removeAttribute(VISION_ATTR);
  document.body.innerHTML = "";
});

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("scale", () => {
  it("matches every reference vector within 1 per channel", () => {
    expect(VECTORS.length).toBeGreaterThan(0);
    for (const v of VECTORS) {
      const p = scaleColor(v.palette as never, v.mode as never, v.step, v.of, v.from, v.via, v.to);
      const name = JSON.stringify(v);
      expect(p, name).not.toBeNull();
      const got = rgb(p!.bg);
      rgb(v.bg).forEach((c, i) => expect(Math.abs(got[i]! - c), `${name}: ${p!.bg}`).toBeLessThanOrEqual(1));
      expect(p!.fg, name).toBe(v.fg);
    }
  });

  it("has no colour out of range", () => {
    for (const [step, of] of [[0, 5], [6, 5], [1, 1], [1, 10], [-1, 3], [1.5, 3]]) {
      expect(scaleColor("standard", "light", step!, of!, "neutral", "neutral", "info"), `${step}/${of}`).toBeNull();
    }
    expect(stepOf({ step: 3, of: 2 })).toBe(0);
    expect(stepOf({ step: 2, of: 9 })).toBe(2);
    expect(stepOf({ step: 1, of: 10 })).toBe(0);
    expect(stepOf({ step: "2", of: 4 } as never)).toBe(0);
    expect(stepOf(null)).toBe(0);
    expect(scaleStyle({ step: 0, of: 4, from: "neutral", via: "neutral", to: "info" })).toBe("");
  });

  it("changes lightness in one direction along every scale, light and dark", () => {
    const lum = (hex: string): number => contrast(hex, "#000000");
    for (const n of PALETTES) {
      for (const m of ["light", "dark"] as const) {
        for (const from of TONES) {
          for (const to of TONES) {
            const ls = Array.from({ length: 9 }, (_, i) => lum(scaleColor(n, m, i + 1, 9, from, "neutral", to)!.bg));
            const up = ls[8]! > ls[0]!;
            for (let i = 1; i < 9; i++) expect(up ? ls[i]! >= ls[i - 1]! : ls[i]! <= ls[i - 1]!, `${n} ${m} ${from}-${to} step ${i + 1}`).toBe(true);
          }
        }
      }
    }
  });

  it("sets its colours in every palette and mode as custom properties", () => {
    const style = scaleStyle({ step: 2, of: 4, from: "neutral", via: "neutral", to: "info" });
    const props = style.split("; ");
    expect(props).toHaveLength(PALETTES.length * MODES.length * 2);
    expect(style).toContain(`--hyc-sc-standard-light-bg: ${scaleColor("standard", "light", 2, 4, "neutral", "neutral", "info")!.bg}`);
    expect(style).toMatch(/--hyc-sc-safe-dark-more-fg: #(000000|ffffff)/);
    for (const p of props) expect(p).toMatch(/^--hyc-sc-(standard|safe)-(light|dark|light-more|dark-more)-(bg|fg): #[0-9a-f]{6}$/);
  });
});

describe("slots and tones", () => {
  it("read a swatch out of range as slot 0", () => {
    expect(slotOf({ slot: 3, of: 5 })).toBe(3);
    expect(slotOf({ slot: 12, of: 12 })).toBe(12);
    for (const s of [{ slot: 13, of: 12 }, { slot: 3, of: 0 }, { slot: 3, of: 13 }, { slot: -1, of: 4 }, { slot: 2.5, of: 4 }, { slot: "2", of: 4 }, null, undefined]) {
      expect(slotOf(s as never), JSON.stringify(s)).toBe(0);
    }
    // The colour depends on the slot only, never on of.
    expect(slotOf({ slot: 3, of: 4 })).toBe(slotOf({ slot: 3, of: 10 }));
  });

  it("build tokens from integers and closed enums only", () => {
    expect(slotToken(4)).toBe("hyc-s4");
    expect(slotToken(13)).toBe("hyc-s0");
    expect(slotToken(Number.NaN)).toBe("hyc-s0");
    expect(toneToken("warning")).toBe("hyc-t-warning");
    expect(toneToken("attention")).toBe("hyc-t-neutral");
    expect(toneToken('x" onload="')).toBe("hyc-t-neutral");
    expect(knownTone("done")).toBe("neutral");
  });

  it("look up slot and tone colours, out of range as slot 0 and unknown tones as neutral", () => {
    expect(slotColor("standard", "light", 2)).toEqual(SLOTS.standard.light[2]);
    expect(slotColor("safe", "darkMore", 5)).toEqual(SLOTS.safe.darkMore[5]);
    expect(slotColor("standard", "dark", 99)).toEqual(SLOTS.standard.dark[0]);
    expect(toneColor("light", "danger")).toEqual(TONE_PAIRS.light["danger"]);
    expect(toneColor("dark", "attention")).toEqual(TONE_PAIRS.dark["neutral"]);
  });

  it("give text at least 4.5:1 on its background, and 7:1 with more contrast", () => {
    for (const m of MODES) {
      const min = m.endsWith("More") ? 7 : 4.5;
      for (const n of PALETTES) SLOTS[n][m].forEach((p, i) => expect(contrast(p.fg, p.bg), `${n} ${m} slot ${i}`).toBeGreaterThanOrEqual(min));
      for (const t of TONES) {
        const p = toneColor(m, t);
        expect(contrast(p.fg, p.bg), `${m} ${t}`).toBeGreaterThanOrEqual(min);
      }
    }
  });

  it("have an icon for every tone but neutral, and slot shapes are no tone icon", () => {
    expect(toneIcon("neutral")).toBe("");
    expect(toneIcon("attention")).toBe("");
    expect(TONES.filter((t) => t !== "neutral").map(toneIcon)).toEqual(["info", "tone-active", "clock", "check", "warning", "cancelled"]);
    expect(SLOT_SHAPES).toHaveLength(13);
    expect(new Set(SLOT_SHAPES.slice(1)).size).toBe(12);
    for (const s of SLOT_SHAPES) expect(["✓", "✔", "⚠", "ⓘ", "ℹ", "⊗", "✕", "◐"]).not.toContain(s);
  });

  it("colour chart series: neutral by slot i + 1, other tones by tone", () => {
    expect(colorOf("neutral", 0)).toBe("var(--hyc-s1-strong)");
    expect(colorOf("neutral", 11)).toBe("var(--hyc-s12-strong)");
    expect(colorOf("neutral", 12)).toBe("var(--hyc-s1-strong)");
    expect(colorOf("attention", 2)).toBe("var(--hyc-s3-strong)");
    expect(colorOf("danger", 2)).toBe("var(--hyc-t-danger-strong)");
    expect(listSlot(-3)).toBe(1);
  });
});

describe("looks@1", () => {
  const look = (e: Partial<Look>): ReturnType<typeof valueLook> => valueLook({ key: "f", tone: "neutral", ...e } as Look);
  const scale = { step: 2, of: 4, from: "neutral", via: "neutral", to: "info" } as const;

  it("let a tone other than neutral win over a scale, and a scale with a step over a swatch", () => {
    expect(look({ tone: "warning", scale, color: { slot: 2, of: 4 } })).toEqual({ tone: "warning" });
    expect(look({ scale, color: { slot: 2, of: 4 } })).toEqual({ scale });
    expect(look({ scale: { ...scale, step: 0 }, color: { slot: 2, of: 4 } })).toEqual({ slot: 2 });
    expect(look({ tone: "attention" as never, color: { slot: 2, of: 4 } })).toEqual({ slot: 2 });
    expect(look({})).toEqual({});
  });

  it("count the first entry per key among the first 200", () => {
    const filler = Array.from({ length: MAX_LOOKS - 1 }, (_, i) => ({ key: `x${i}`, tone: "info" }));
    const p = blockProps({
      id: "r",
      type: "halyard-components.record@1",
      label: "R",
      decor: [{ name: T.looks, props: { looks: [{ key: "a", tone: "danger" }, ...filler, { key: "late", tone: "danger" }, { key: "a", tone: "success" }] } }],
      props: {
        fieldTags: [{ field: "t", label: "one", color: { slot: 1, of: 2 } }],
        fieldLinks: [{ field: "a", href: "https://acme.example" }],
      },
    });
    expect(lookOf(p, "a")).toEqual({ tone: "danger", link: { href: "https://acme.example", kind: "web" } });
    expect(lookOf(p, "late")).toEqual({ link: undefined });
    expect(lookOf(p, "t")).toEqual({ tags: [{ label: "one", slot: 1 }] });
  });

  it("draw a tone as a tone tag with its icon, a scale in its colours and a slot as a slot tag; a link keeps the look", () => {
    const el = document.createElement("div");
    document.body.append(el);
    render(
      html`${fieldValue("Overdue", { tone: "warning", link: { href: "https://acme.example", kind: "web" } })}${fieldValue("High", { scale })}${fieldValue("Backend", { slot: 2 })}${fieldValue("Plain", {})}`,
      el,
    );
    const link = el.querySelector(".hy-field-link")!;
    const tone = link.querySelector(".hy-tag.hyc-t-warning")!;
    expect(tone.textContent).toContain("Overdue");
    expect(tone.querySelector(".hy-tone-icon")!.getAttribute("aria-label")).toBe("Warning");
    const sc = el.querySelector(".hy-tag.hyc-scale") as HTMLElement;
    expect(sc.getAttribute("data-step")).toBe("2");
    expect(sc.getAttribute("style")).toContain("--hyc-sc-standard-light-bg");
    const slot = el.querySelector(".hy-tag.hyc-s2")!;
    expect(slot.textContent).toBe("Backend");
    expect(slot.querySelector(".hy-tone-icon")).toBeNull();
    expect(el.querySelectorAll(".hy-tag")).toHaveLength(3);
  });
});

describe("palette stylesheet", () => {
  const css = paletteCSS();
  const style = readFileSync(`${import.meta.dirname}/../src/style.css`, "utf8");

  it("defines bg, fg and strong for every slot and tone token", () => {
    for (let s = 0; s <= 12; s++) for (const part of ["bg", "fg", "strong"]) expect(css).toContain(`--hyc-s${s}-${part}: #`);
    for (const t of TONES) for (const part of ["bg", "fg", "strong"]) expect(css).toContain(`--hyc-t-${t}-${part}: #`);
    expect(css).toContain(`--hyc-s2-bg: ${SLOTS.standard.light[2]!.bg};`);
    expect(css).toContain(`--hyc-s2-bg: ${SLOTS.safe.darkMore[2]!.bg};`);
  });

  it("keys modes on the theme class, prefers-color-scheme, prefers-contrast and data-hyc-vision", () => {
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).toContain("@media (prefers-contrast: more)");
    expect(css).toContain(":root:not(.light)");
    expect(css).toContain(`.dark [${VISION_ATTR}="safe"]`);
    expect(css).toContain(`[${VISION_ATTR}="safe"] .hyc-scale { --hyc-bg: var(--hyc-sc-safe-light-bg);`);
  });

  it("draws slot shapes only in the colour vision palette and only on slot tags", () => {
    const shapes = css.split("\n").filter((l) => l.includes("::before"));
    expect(shapes.length).toBeGreaterThan(0);
    for (const l of shapes) {
      expect(l.startsWith(`[${VISION_ATTR}="safe"] .hy-tag.hyc-s`)).toBe(true);
      expect(l).not.toContain("hyc-t-");
    }
  });

  it("is put into style.css, which names no colour and no old tone", () => {
    expect(style).toContain("/* @hyc-palette */");
    expect(style).toMatch(/@media \(prefers-contrast: more\)[^}]*\.hy-tag \{ border: 1px solid var\(--hyc-fg/);
    expect(style).toMatch(/@media \(forced-colors: active\)[^@]*\.hy-tag[^{]*\{ background: Canvas; color: CanvasText; border: 1px solid CanvasText; \}/);
    for (const old of ["hy-color--", "hy-tag--", "--hy-color-", "--hyc-red", "--hyc-gray", "attention", "--hy-tone-done", "--hy-surface-info"]) expect(style, old).not.toContain(old);
  });
});

describe("colour vision host option", () => {
  it("writes data-hyc-vision on the host element", () => {
    const host = document.createElement("div");
    applyColorVision("safe", host);
    expect(host.getAttribute(VISION_ATTR)).toBe("safe");
    applyColorVision("standard", host);
    expect(host.hasAttribute(VISION_ATTR)).toBe(false);
  });

  it("is a registerComponents option, left alone when not given", () => {
    registerComponents(new Renderers(), { colorVision: "safe" });
    expect(document.documentElement.getAttribute(VISION_ATTR)).toBe("safe");
    registerComponents(new Renderers());
    expect(document.documentElement.getAttribute(VISION_ATTR)).toBe("safe");
    registerComponents(new Renderers(), { colorVision: "standard" });
    expect(document.documentElement.hasAttribute(VISION_ATTR)).toBe(false);
  });
});
