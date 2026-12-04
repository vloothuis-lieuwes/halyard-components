import type { Edge, Node, Series } from "./vocab";

/** Series colours for a neutral tone, in order: the SPA's status palette. */
export const PALETTE = [
  "var(--rl-color-accent)",
  "var(--rl-tag-purple-fg)",
  "var(--rl-color-status-teal)",
  "var(--rl-color-status-amber)",
  "var(--rl-color-status-green)",
  "var(--rl-color-status-red)",
  "var(--rl-color-status-yellow)",
  "var(--rl-color-status-grey)",
];

const TONE_COLOR: Record<string, string> = {
  attention: "var(--rl-color-status-red)",
  active: "var(--rl-color-status-amber)",
  waiting: "var(--rl-color-status-blue)",
  done: "var(--rl-color-status-green)",
};

/** Returns the colour of series or slice i with tone. */
export function colorOf(tone: string, i: number): string {
  return (Object.prototype.hasOwnProperty.call(TONE_COLOR, tone) ? TONE_COLOR[tone] : undefined) ?? PALETTE[i % PALETTE.length]!;
}

/** Caps series and points at the vocabulary limits (13). */
export function capSeries(s: Series[]): Series[] {
  return s.slice(0, 32).map((x) => ({ ...x, points: x.points.slice(0, 1000) }));
}

/** Returns the x values in order of first appearance across the series. Never sorted. */
export function categories(series: Series[]): string[] {
  const seen = new Set<string>();
  for (const s of series) for (const p of s.points) seen.add(p.x);
  return [...seen];
}

/** Returns the y of series s at x, or null when it has no point there. */
export function valueAt(s: Series, x: string): number | null {
  const p = s.points.find((q) => q.x === x);
  return p && Number.isFinite(p.y) ? p.y : null;
}

/** Returns a round axis maximum at or above max, and the tick step. */
export function niceMax(max: number): { max: number; step: number } {
  if (!(max > 0)) return { max: 1, step: 0.25 };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  return { max: step * Math.ceil(max / step), step };
}

/** One slice of a pie, as an SVG path on a circle of radius r around (r, r). */
export function slicePath(r: number, a0: number, a1: number): string {
  const p = (a: number): string => `${r + r * Math.sin(a)} ${r - r * Math.cos(a)}`;
  if (a1 - a0 >= Math.PI * 2 - 1e-9) return `M ${r} 0 A ${r} ${r} 0 1 1 ${r - 0.01} 0 Z`;
  return `M ${r} ${r} L ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z`;
}

/** A node placed in a sankey layout. */
export interface PlacedNode extends Node {
  col: number;
  x: number;
  y: number;
  h: number;
}

/** An edge placed in a sankey layout: a band from (x0, y0) to (x1, y1) with width w. */
export interface PlacedEdge extends Edge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
}

/**
 * Lays out a flow (vocabulary 11.6): nodes in columns by their longest path
 * from a node without incoming edges; edges whose end is not a node, whose
 * value is not positive, or that close a cycle are dropped. Node height
 * follows the larger of its in and out flow.
 */
export function sankey(nodesIn: Node[], edgesIn: Edge[], width: number, height: number, nodeW = 12, gap = 10): { nodes: PlacedNode[]; edges: PlacedEdge[] } {
  const nodes = nodesIn.slice(0, 500);
  const ids = new Set(nodes.map((n) => n.id));
  const cand = edgesIn.slice(0, 2000).filter((e) => ids.has(e.from) && ids.has(e.to) && e.value > 0 && e.from !== e.to);
  // Keep edges in order unless one closes a cycle with those kept so far.
  const out = new Map<string, string[]>();
  const reaches = (a: string, b: string): boolean => {
    const stack = [a];
    const seen = new Set<string>();
    while (stack.length) {
      const x = stack.pop()!;
      if (x === b) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      stack.push(...(out.get(x) ?? []));
    }
    return false;
  };
  const edges: Edge[] = [];
  for (const e of cand) {
    if (reaches(e.to, e.from)) continue;
    edges.push(e);
    out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  }
  const col = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < nodes.length; pass++) {
    let moved = false;
    for (const e of edges) {
      const c = col.get(e.from)! + 1;
      if (c > col.get(e.to)!) {
        col.set(e.to, c);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const inSum = new Map<string, number>();
  const outSum = new Map<string, number>();
  for (const e of edges) {
    outSum.set(e.from, (outSum.get(e.from) ?? 0) + e.value);
    inSum.set(e.to, (inSum.get(e.to) ?? 0) + e.value);
  }
  const size = (id: string): number => Math.max(inSum.get(id) ?? 0, outSum.get(id) ?? 0);
  const cols = Math.max(0, ...col.values()) + 1;
  const byCol: Node[][] = Array.from({ length: cols }, () => []);
  for (const n of nodes) byCol[col.get(n.id)!]!.push(n);
  const scale = Math.min(
    ...byCol.map((c) => {
      const total = c.reduce((s, n) => s + size(n.id), 0);
      return total > 0 ? (height - gap * (c.length - 1)) / total : Infinity;
    }),
  );
  const k = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const placed = new Map<string, PlacedNode>();
  byCol.forEach((c, ci) => {
    let y = 0;
    const x = cols === 1 ? 0 : (ci * (width - nodeW)) / (cols - 1);
    for (const n of c) {
      const h = Math.max(2, size(n.id) * k);
      placed.set(n.id, { ...n, col: ci, x, y, h });
      y += h + gap;
    }
  });
  const outY = new Map<string, number>();
  const inY = new Map<string, number>();
  const placedEdges = edges.map((e) => {
    const a = placed.get(e.from)!;
    const b = placed.get(e.to)!;
    const w = Math.max(1, e.value * k);
    const y0 = a.y + (outY.get(a.id) ?? 0) + w / 2;
    const y1 = b.y + (inY.get(b.id) ?? 0) + w / 2;
    outY.set(a.id, (outY.get(a.id) ?? 0) + w);
    inY.set(b.id, (inY.get(b.id) ?? 0) + w);
    return { ...e, x0: a.x + nodeW, y0, x1: b.x, y1, w };
  });
  return { nodes: [...placed.values()], edges: placedEdges };
}
