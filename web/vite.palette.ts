import type { Plugin } from "vite";
import { paletteCSS } from "./src/palette.ts";

/** The marker in src/style.css that the palette stylesheet replaces. */
export const PALETTE_MARKER = "/* @hyc-palette */";

/**
 * Puts the palette stylesheet (paletteCSS in src/palette.ts, from
 * palette.gen.ts) into src/style.css at its marker, so the slot, tone and
 * scale colours have one source.
 */
export function palettePlugin(): Plugin {
  return {
    name: "hyc-palette",
    enforce: "pre",
    transform(code, id) {
      if (!/[\\/]src[\\/]style\.css(\?|$)/.test(id) || !code.includes(PALETTE_MARKER)) return null;
      return { code: code.replace(PALETTE_MARKER, paletteCSS()), map: null };
    },
  };
}
