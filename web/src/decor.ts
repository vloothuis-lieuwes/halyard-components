import { canonical, decorFor, type Decorated, type Decoration } from "@sourcehaven/halyard";
import { CATALOG, decodeShadeV1, decodeSurfaceV1, T } from "./vocab";

/** The decorations this client draws. */
export const DECORATIONS: readonly string[] = [T.surface, T.shade];

/**
 * Returns the decorations this client draws on a block or markup of type
 * typ, outermost first. It drops one it does not draw, one that does not
 * apply, and one with bad props. Nothing takes its place.
 */
export function decorations(k: "block" | "markup", typ: string, decor: readonly Decoration[] | undefined): Decorated[] {
  return decorFor(CATALOG, (n) => DECORATIONS.includes(canonical(n)), k, typ, decor);
}

/** Returns the CSS classes that draw decoration d. style.css holds them. */
export function decorClass(d: Decorated): string[] {
  switch (d.name) {
    case T.surface: {
      const v = decodeSurfaceV1(d.props).value;
      return ["hy-decor--surface", `hy-surface--${v.variant}`, `hy-surface--inset-${v.inset}`, `hy-surface--tone-${v.tone}`];
    }
    case T.shade:
      return ["hy-decor--shade", `hy-shade--${decodeShadeV1(d.props).value.tone}`];
  }
  return [];
}

/**
 * Returns the classes of every decoration in ds on one element. A lens
 * uses this where it cannot wrap a region in a box, such as a table row.
 * The element gets the colours of each decoration but no inset.
 */
export function decorClasses(ds: readonly Decorated[]): string[] {
  return ds.length ? ["hy-decor", ...ds.flatMap(decorClass)] : [];
}
