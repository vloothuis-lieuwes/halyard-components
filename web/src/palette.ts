/*
 * The palette module (vocabulary 2.1 to 2.4, design palette-slots): the
 * only place in the web client that turns a slot, a tone or a scale into
 * colours. The colours come from palette.gen.ts, which go/cmd/palettegen
 * writes from spec/palette.json.
 *
 * Slots and tones draw through CSS tokens: `hyc-s<slot>` and
 * `hyc-t-<tone>`. {@link paletteCSS} defines `--<token>-bg`, `--<token>-fg`
 * and `--<token>-strong` for every mode: light and dark (the theme class or
 * prefers-color-scheme), more contrast (prefers-contrast: more) and the
 * colour vision palette (`data-hyc-vision="safe"` on the host element).
 * Scale colours are computed here and set as inline custom properties.
 * Tokens are built from validated integers and closed enums only.
 */
import { ANCHORS, LSTAR, MODES, PALETTES, SLOTS, TONES as TONE_PAIRS } from "./palette.gen.ts";
import type { Mode, PaletteName, PalettePair } from "./palette.gen";
import type { Scale, Swatch } from "./vocab.gen";

export type { Mode, PaletteName, PalettePair };

/** The highest slot of a swatch and the largest set (vocabulary 2.1). */
export const MAX_SLOTS = 12;
/** The most steps on a scale (vocabulary 2.2). */
export const MAX_STEPS = 9;
/** The fieldLooks entries a client reads per block (vocabulary 13). */
export const MAX_LOOKS = 200;

/** The tones (vocabulary 2.2), one list for every tone prop. */
export const TONES = ["neutral", "info", "active", "waiting", "success", "warning", "danger"] as const;
/** A tone. */
export type Tone = (typeof TONES)[number];

/** The colour vision setting of the host (design 5): `safe` draws the colour vision palette. */
export type ColorVision = "standard" | "safe";

/** The attribute on the host element that selects the colour vision palette. */
export const VISION_ATTR = "data-hyc-vision";

/** tone when it is a tone of {@link TONES}, else neutral. */
export function knownTone(tone: unknown): Tone {
  return typeof tone === "string" && (TONES as readonly string[]).includes(tone) ? (tone as Tone) : "neutral";
}

const int = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : 0);

/**
 * The slot a client draws for swatch s (vocabulary 2.1): its slot when it
 * is 1 to 12 and `of` is 1 to 12, else 0, the neutral grey.
 */
export function slotOf(s: Partial<Swatch> | null | undefined): number {
  if (!s || typeof s !== "object") return 0;
  const slot = int(s.slot);
  const of = int(s.of);
  return of >= 1 && of <= MAX_SLOTS && slot >= 1 && slot <= MAX_SLOTS ? slot : 0;
}

/**
 * The step a client draws for scale s (vocabulary 2.2): its step when `of`
 * is 2 to 9 and step is 1 to `of`, else 0, no colour.
 */
export function stepOf(s: Partial<Scale> | null | undefined): number {
  if (!s || typeof s !== "object") return 0;
  const step = int(s.step);
  const of = int(s.of);
  return of >= 2 && of <= MAX_STEPS && step >= 1 && step <= of ? step : 0;
}

/** The token of a slot: `hyc-s<slot>`, with slot 0 for anything out of range. */
export function slotToken(slot: number): string {
  return `hyc-s${Number.isInteger(slot) && slot >= 0 && slot <= MAX_SLOTS ? slot : 0}`;
}

/** The token of a tone: `hyc-t-<tone>`; an unknown tone is neutral. */
export function toneToken(tone: unknown): string {
  return `hyc-t-${knownTone(tone)}`;
}

/** The slot of item i of a list with no slots of its own, such as chart series: slot i + 1, repeating past 12. */
export function listSlot(i: number): number {
  return (Math.max(0, Math.floor(i)) % MAX_SLOTS) + 1;
}

/** The strong colour of a slot as a CSS value, for dots, bars, lines and fills. */
export function slotStrong(slot: number): string {
  return `var(--${slotToken(slot)}-strong)`;
}

/** The strong colour of a tone as a CSS value. */
export function toneStrong(tone: unknown): string {
  return `var(--${toneToken(tone)}-strong)`;
}

/** The icon name (icons.ts) of each tone other than neutral (vocabulary 2.2). */
const TONE_ICONS: Record<Tone, string> = {
  neutral: "",
  info: "info",
  active: "tone-active",
  waiting: "clock",
  success: "check",
  warning: "warning",
  danger: "cancelled",
};

/** The icon of tone, or "" for neutral and unknown tones. */
export function toneIcon(tone: unknown): string {
  return TONE_ICONS[knownTone(tone)];
}

/** The colour of slot s in palette n and mode m. A slot out of range is slot 0. */
export function slotColor(n: PaletteName, m: Mode, s: number): PalettePair {
  const slot = Number.isInteger(s) && s >= 0 && s <= MAX_SLOTS ? s : 0;
  return SLOTS[n][m][slot]!;
}

/** The colour of tone t in mode m. An unknown tone is neutral. */
export function toneColor(m: Mode, t: unknown): PalettePair {
  return TONE_PAIRS[m][knownTone(t)]!;
}

/* ---- Scales: a port of Scale in go/palette/palette.go. ---- */

function oklchToLinear(l: number, c: number, h: number): [number, number, number] {
  const r = (h * Math.PI) / 180;
  const a = c * Math.cos(r);
  const b = c * Math.sin(r);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ * l_ * l_;
  const M = m_ * m_ * m_;
  const S = s_ * s_ * s_;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

function channel(x: number): number {
  x = Math.min(1, Math.max(0, x));
  const s = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return roundHalfEven(s * 255);
}

const hex2 = (n: number): string => n.toString(16).padStart(2, "0");

/** The sRGB colour of OKLCH (l, c, h), with chroma lowered in steps of 0.002 until it fits the gamut. */
function fit(l: number, c: number, h: number): string {
  const inGamut = (v: number[]): boolean => v.every((x) => x >= -1e-4 && x <= 1 + 1e-4);
  while (c > 0 && !inGamut(oklchToLinear(l, c, h))) c -= 0.002;
  const v = oklchToLinear(l, Math.max(c, 0), h);
  return `#${hex2(channel(v[0]))}${hex2(channel(v[1]))}${hex2(channel(v[2]))}`;
}

function lstarAt(t: number, segs: readonly (readonly [number, number])[]): number {
  const total = segs.reduce((s, g) => s + Math.abs(g[1] - g[0]), 0);
  let d = t * total;
  for (const g of segs) {
    const l = Math.abs(g[1] - g[0]);
    if (d <= l + 1e-9) return g[0] + (g[1] - g[0]) * (d / l);
    d -= l;
  }
  return segs[segs.length - 1]![1];
}

/** The linear sRGB of "#rrggbb". */
export function linear(hex: string): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    out[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return out;
}

/** The WCAG relative luminance of "#rrggbb". */
export function luminance(hex: string): number {
  const v = linear(hex);
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}

/** The WCAG 2 contrast ratio of two "#rrggbb" colours. */
export function contrast(a: string, b: string): number {
  let la = luminance(a);
  let lb = luminance(b);
  if (la < lb) [la, lb] = [lb, la];
  return (la + 0.05) / (lb + 0.05);
}

/**
 * The colour of step of a scale of `of` steps from tone `from` to tone `to`,
 * through `via` unless it is neutral (vocabulary 2.2), in palette n and
 * mode m. null when step or of is out of range: the value has no colour.
 * Lightness follows the step's place along the mode's L* segments, so it
 * changes in one direction whatever the tones; hue and chroma blend the
 * tones' anchors in OKLab. The text is black or white, whichever
 * contrasts more.
 */
export function scaleColor(n: PaletteName, m: Mode, step: number, of: number, from: unknown, via: unknown, to: unknown): PalettePair | null {
  if (!Number.isInteger(step) || !Number.isInteger(of) || of < 2 || of > MAX_STEPS || step < 1 || step > of) return null;
  const t = (step - 1) / (of - 1);
  const an = ANCHORS[n];
  const ab = (tone: unknown): [number, number] => {
    const a = an[knownTone(tone)] ?? an["neutral"]!;
    const r = (a.hue * Math.PI) / 180;
    return [a.chroma * Math.cos(r), a.chroma * Math.sin(r)];
  };
  let [pa, pb] = ab(from);
  let [qa, qb] = ab(to);
  let u = t;
  const v = knownTone(via);
  if (v !== "neutral") {
    const [va, vb] = ab(v);
    if (t <= 0.5) {
      [qa, qb, u] = [va, vb, t / 0.5];
    } else {
      [pa, pb, u] = [va, vb, (t - 0.5) / 0.5];
    }
  }
  const a = pa + (qa - pa) * u;
  const b = pb + (qb - pb) * u;
  const c = Math.hypot(a, b);
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  const ls = lstarAt(t, LSTAR[m]);
  const y = ls > 8 ? Math.pow((ls + 16) / 116, 3) : ls / 903.3;
  const bg = fit(Math.cbrt(y), c, h);
  const fg = contrast(bg, "#000000") < contrast(bg, "#ffffff") ? "#ffffff" : "#000000";
  return { bg, fg, strong: bg };
}

/* ---- CSS ---- */

const CSS_MODE: Record<Mode, string> = { light: "light", dark: "dark", lightMore: "light-more", darkMore: "dark-more" };

/** The inline custom property of a scale colour: `--hyc-sc-<palette>-<mode>-<part>`. */
const scaleVar = (n: PaletteName, m: Mode, part: "bg" | "fg"): string => `--hyc-sc-${n}-${CSS_MODE[m]}-${part}`;

/**
 * The inline style of a value on scale s (vocabulary 2.2): its colours in
 * every palette and mode as custom properties, which the class
 * `hyc-scale` picks from by the current mode. "" when s has no step.
 */
export function scaleStyle(s: Partial<Scale> | null | undefined): string {
  const step = stepOf(s);
  if (!step || !s) return "";
  const out: string[] = [];
  for (const n of PALETTES) {
    for (const m of MODES) {
      const p = scaleColor(n, m, step, int(s.of), s.from, s.via, s.to)!;
      out.push(`${scaleVar(n, m, "bg")}: ${p.bg}`, `${scaleVar(n, m, "fg")}: ${p.fg}`);
    }
  }
  return out.join("; ");
}

/** The shape drawn before a slot tag in the colour vision palette (design 2.4). None of them is a tone icon. */
export const SLOT_SHAPES: readonly string[] = ["", "●", "■", "▲", "◆", "▼", "★", "⬟", "✚", "○", "□", "△", "◇"];

const SAFE = `[${VISION_ATTR}="safe"]`;

/** The selectors of one mode, standard and safe, in the order that makes the most specific match the right one. */
function modeRules(): { selectors: string[]; dark: boolean; vision: PaletteName; media: boolean }[] {
  return [
    { selectors: [":root"], dark: false, vision: "standard", media: false },
    { selectors: [":root:not(.light)"], dark: true, vision: "standard", media: true },
    { selectors: [".dark"], dark: true, vision: "standard", media: false },
    { selectors: [SAFE], dark: false, vision: "safe", media: false },
    { selectors: [`:root:not(.light)${SAFE}`, `:root:not(.light) ${SAFE}`], dark: true, vision: "safe", media: true },
    { selectors: [`.dark${SAFE}`, `.dark ${SAFE}`], dark: true, vision: "safe", media: false },
  ];
}

function pairVars(token: string, p: PalettePair): string {
  return `--${token}-bg: ${p.bg}; --${token}-fg: ${p.fg}; --${token}-strong: ${p.strong};`;
}

/**
 * The stylesheet of the palette: the token variables of every slot and
 * tone in every mode, the classes that apply a token (`.hyc-s<n>`,
 * `.hyc-t-<tone>`, `.hy-tone--<tone>`, `.hyc-scale`), the tone classes of
 * surface@1 and shade@1, more contrast and forced colours, and the slot
 * shapes of the colour vision palette. vite.palette.ts puts it into
 * style.css at build.
 */
export function paletteCSS(): string {
  const out: string[] = ["/* Generated by paletteCSS() in src/palette.ts from palette.gen.ts. */"];
  for (const more of [false, true]) {
    const body: string[] = [];
    for (const r of modeRules()) {
      const m: Mode = r.dark ? (more ? "darkMore" : "dark") : more ? "lightMore" : "light";
      const vars: string[] = [];
      SLOTS[r.vision][m].forEach((p, i) => vars.push(pairVars(`hyc-s${i}`, p)));
      if (r.vision === "standard") for (const t of TONES) vars.push(pairVars(`hyc-t-${t}`, TONE_PAIRS[m][t]!));
      const scale = `--hyc-bg: var(${scaleVar(r.vision, m, "bg")}); --hyc-fg: var(${scaleVar(r.vision, m, "fg")});`;
      let rule = `${r.selectors.join(", ")} {\n  ${vars.join("\n  ")}\n}\n${r.selectors.map((s) => `${s} .hyc-scale`).join(", ")} { ${scale} }`;
      if (r.media) rule = `@media (prefers-color-scheme: dark) {\n${rule}\n}`;
      body.push(rule);
    }
    out.push(more ? `@media (prefers-contrast: more) {\n${body.join("\n")}\n}` : body.join("\n"));
  }
  for (let s = 0; s <= MAX_SLOTS; s++) out.push(`.hyc-s${s} { --hyc-bg: var(--hyc-s${s}-bg); --hyc-fg: var(--hyc-s${s}-fg); --hyc-strong: var(--hyc-s${s}-strong); }`);
  for (const t of TONES) {
    out.push(`.hyc-t-${t} { --hyc-bg: var(--hyc-t-${t}-bg); --hyc-fg: var(--hyc-t-${t}-fg); --hyc-strong: var(--hyc-t-${t}-strong); }`);
    out.push(`.hy-tone--${t} { --hy-tone: var(--hyc-t-${t}-strong); --hy-tone-bg: var(--hyc-t-${t}-bg); --hy-tone-fg: var(--hyc-t-${t}-fg); }`);
    out.push(`.hy-shade--${t} { --hy-shade-bg: var(--hyc-t-${t}-bg); }`);
    // A neutral surface has nothing to say: the plain page border and sunken background.
    out.push(
      t === "neutral"
        ? `.hy-surface--tone-neutral { --hy-surface-line: var(--hy-border); --hy-surface-tint: var(--rl-color-bg-sunken); }`
        : `.hy-surface--tone-${t} { --hy-surface-line: var(--hyc-t-${t}-strong); --hy-surface-tint: var(--hyc-t-${t}-bg); }`,
    );
  }
  out.push(`.hyc-scale { --hyc-strong: var(--hyc-bg); }`);
  // Slot shapes (design 2.4): only in the colour vision palette, before slot tags.
  const shaped = Array.from({ length: MAX_SLOTS }, (_, i) => `${SAFE} .hy-tag.hyc-s${i + 1}::before`).join(", ");
  out.push(`${shaped} { margin-right: 4px; font-size: 0.85em; line-height: 1; }`);
  for (let s = 1; s <= MAX_SLOTS; s++) out.push(`${SAFE} .hy-tag.hyc-s${s}::before { content: "${SLOT_SHAPES[s]}" / ""; }`);
  return out.join("\n") + "\n";
}

/** Sets the colour vision palette on the host element: `data-hyc-vision="safe"`, or no attribute for standard. */
export function applyColorVision(vision: ColorVision | undefined, host: Element | null = typeof document === "undefined" ? null : document.documentElement): void {
  if (!host) return;
  if (vision === "safe") host.setAttribute(VISION_ATTR, "safe");
  else host.removeAttribute(VISION_ATTR);
}
