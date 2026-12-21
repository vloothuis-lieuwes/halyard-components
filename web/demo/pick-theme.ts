/*
 * Picks the demo's theme (DESIGN-lit.md section 8). The themes are `atlas`,
 * which the package carries, and the example app themes in `themes/`, which
 * load here after the package's style.css. Import this module after
 * style.css. The name comes from `?theme=` when the page allows it, else
 * from VITE_HALYARD_THEME. Any name outside that closed list is ignored.
 */
const files = import.meta.glob("./themes/*.css", { eager: true });
const names = new Set(["atlas", ...Object.keys(files).map((f) => f.slice("./themes/".length, -".css".length))]);

/** The theme names the demo knows. */
export const themes: ReadonlySet<string> = names;

/** Sets class `hy-<name>` on the root element for a known theme name. */
export function pickTheme(opts: { fromURL?: boolean } = {}): void {
  const asked = (opts.fromURL ? new URLSearchParams(location.search).get("theme") : null)
    ?? import.meta.env.VITE_HALYARD_THEME;
  if (typeof asked === "string" && names.has(asked)) document.documentElement.classList.add(`hy-${asked}`);
}
