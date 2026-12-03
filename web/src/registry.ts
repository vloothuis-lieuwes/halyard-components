import { canonical } from "@sourcehaven/halyard";
import type { Component } from "vue";
import BlockCard from "./components/BlockCard.vue";
import BoardLens from "./components/BoardLens.vue";
import ItemLens from "./components/ItemLens.vue";
import TableLens from "./components/TableLens.vue";
import TimelineLens from "./components/TimelineLens.vue";
import Unsupported from "./components/Unsupported.vue";
import { CATALOG, T } from "./vocab";

/*
 * The renderers are built on first use, not at module load: the lens
 * components import this module through BlockNode, and a cycle of ES
 * modules only resolves once every module has run.
 */
let built: { lenses: Map<string, Component>; blocks: Map<string, Component> } | null = null;

function registry(): NonNullable<typeof built> {
  built ??= {
    lenses: new Map<string, Component>([
      [T.board, BoardLens],
      [T.timeline, TimelineLens],
      [T.item, ItemLens],
      [T.table, TableLens],
    ]),
    blocks: new Map<string, Component>([
      [T.entry, BlockCard],
      [T.card, BlockCard],
      [T.bar, BlockCard],
      [T.row, BlockCard],
      [T.header, BlockCard],
      [T.text, BlockCard],
    ]),
  };
  return built;
}

/** Markup kinds this client draws: each as a heading over its blocks. */
const MARKUP: readonly string[] = [T.section, T.lane, T.group, T.part];
/** Link kinds this client draws: each in a link list, depends also as a timeline arrow. */
const LINKS: readonly string[] = [T.related, T.depends];
/** Decorations this client draws: each as CSS classes, see `decor.ts`. */
const DECORATIONS: readonly string[] = [T.surface, T.shade];

/** Returns the component that draws lens name, or null when this client has none. */
export function lensRenderer(name: string): Component | null {
  return registry().lenses.get(canonical(name)) ?? null;
}

/** Returns the component that draws a block of type name: its renderer, or the unsupported placeholder. */
export function blockRenderer(name: string): Component {
  return registry().blocks.get(canonical(name)) ?? Unsupported;
}

/** Reports whether this client draws the type name. */
export function renders(name: string): boolean {
  const c = canonical(name);
  const r = registry();
  return r.lenses.has(c) || r.blocks.has(c) || MARKUP.includes(c) || LINKS.includes(c) || DECORATIONS.includes(c);
}

/** The caps of this client: every type it draws that is not in the baseline, in catalog order. */
export function caps(): string[] {
  return CATALOG.caps().filter(renders);
}
