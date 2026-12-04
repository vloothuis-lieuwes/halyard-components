import { canonical, EDIT_CAP, MANY_CAP, NAV_CAP, SIDE_CAP, UPLOAD_CAP } from "@sourcehaven/halyard";
import type { Component } from "vue";
import AvatarsBlock from "./components/AvatarsBlock.vue";
import BlockCard from "./components/BlockCard.vue";
import BoardLens from "./components/BoardLens.vue";
import CalendarLens from "./components/CalendarLens.vue";
import ChartBlock from "./components/ChartBlock.vue";
import DashboardLens from "./components/DashboardLens.vue";
import DiffBlock from "./components/DiffBlock.vue";
import FlowBlock from "./components/FlowBlock.vue";
import ItemLens from "./components/ItemLens.vue";
import LogBlock from "./components/LogBlock.vue";
import MenuItemBlock from "./components/MenuItemBlock.vue";
import MenuLens from "./components/MenuLens.vue";
import MessageBlock from "./components/MessageBlock.vue";
import MetricBlock from "./components/MetricBlock.vue";
import SwitchBlock from "./components/SwitchBlock.vue";
import TableLens from "./components/TableLens.vue";
import ThreadLens from "./components/ThreadLens.vue";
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
      [T.menu, MenuLens],
      [T.calendar, CalendarLens],
      [T.dashboard, DashboardLens],
      [T.thread, ThreadLens],
    ]),
    blocks: new Map<string, Component>([
      [T.entry, BlockCard],
      [T.card, BlockCard],
      [T.bar, BlockCard],
      [T.row, BlockCard],
      [T.header, BlockCard],
      [T.text, BlockCard],
      [T.menuitem, MenuItemBlock],
      [T.switch, SwitchBlock],
      [T.metric, MetricBlock],
      [T.chart, ChartBlock],
      [T.message, MessageBlock],
      [T.diff, DiffBlock],
      [T.log, LogBlock],
      [T.flow, FlowBlock],
      [T.avatars, AvatarsBlock],
    ]),
  };
  return built;
}

/** Markup kinds this client draws: headings over their blocks, tabs as a tab bar, tiles as dashboard cards. */
const MARKUP: readonly string[] = [T.section, T.lane, T.group, T.part, T.tab, T.tile];
/** Link kinds this client draws: in a link list, depends also as a timeline arrow, download as a download control. */
const LINKS: readonly string[] = [T.related, T.depends, T.download];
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

/**
 * The caps of the full web client (`HalyardApp`): the vocabulary types it
 * draws and the core features it follows: edit frames, navigation, the
 * side page, bulk actions and, with `uploads`, file uploads.
 */
export function clientCaps(uploads = true): string[] {
  return [...caps(), EDIT_CAP, NAV_CAP, SIDE_CAP, MANY_CAP, ...(uploads ? [UPLOAD_CAP] : [])];
}
