import { html, svg, nothing, type TemplateResult } from "lit";
import { t } from "./i18n";
import type { DiagramV1, Vertex } from "./vocab";

/** Longest forward path per vertex. A back edge closes a cycle without adding another column. */
export function diagramLayout(p: DiagramV1) {
  const nodes = new Map<string, Vertex>();
  for (const n of p.nodes.slice(0, 100)) if (n.id && !nodes.has(n.id)) nodes.set(n.id, n);
  const edges = p.edges.slice(0, 300).filter((e) => nodes.has(e.from) && nodes.has(e.to));
  const order: string[] = [];
  const seen = new Set<string>();
  function visit(id: string): void {
    if (seen.has(id)) return;
    seen.add(id);
    for (const e of edges) if (e.from === id) visit(e.to);
    order.push(id);
  }
  for (const id of nodes.keys()) visit(id);
  const ranks = new Map<string, number>();
  for (const id of order.reverse()) {
    const parents = edges.filter((e) => e.to === id).map((e) => ranks.get(e.from) ?? -1);
    ranks.set(id, 1 + Math.max(-1, ...parents));
  }
  // Reserve one labelled port per incoming edge, even where paths converge.
  const inbound = new Map<string, number>();
  for (const e of edges) inbound.set(e.to, (inbound.get(e.to) ?? 0) + 1);
  const heights: number[] = [];
  const positions = new Map<string, { x: number; y: number; height: number }>();
  for (const id of nodes.keys()) {
    const col = ranks.get(id)!;
    const y = heights[col] ?? 30;
    const height = Math.max(88, 30 * (inbound.get(id) ?? 0));
    positions.set(id, { x: 42 + col * 226, y, height });
    heights[col] = y + height + 28;
  }
  const port = new Map<string, number>();
  const ends = edges.map((e) => {
    const pos = positions.get(e.to)!;
    const index = port.get(e.to) ?? 0;
    port.set(e.to, index + 1);
    return pos.y + pos.height * (index + 0.5) / inbound.get(e.to)!;
  });
  return { nodes, edges, positions, ends, width: heights.length * 226, height: Math.max(0, ...heights) };
}

/** A text key preserves long labels and gives the same connections without SVG. */
export function directedDiagram(p: DiagramV1): TemplateResult {
  const { nodes, edges, positions, ends, width, height } = diagramLayout(p);
  return html`<div class="hyc-diagram">
    <div class="hyc-graph" style=${"width:" + width + "px;height:" + height + "px"} aria-hidden="true">
      <svg width=${width} height=${height}>
        ${edges.map((e, i) => {
          const a = positions.get(e.from)!;
          const b = positions.get(e.to)!;
          const start = a.x + 160;
          const y = a.y + a.height / 2;
          const end = ends[i]!;
          const mid = start + 17;
          // Route long and return paths in the gutter above the nodes.
          const channel = 14;
          const path = b.x === a.x + 226
            ? `M${start} ${y} H${mid} V${end} H${b.x}`
            : `M${start} ${y} H${Math.min(width - 3, start + 16)} V${channel} H${b.x - 40} V${end} H${b.x}`;
          return svg`<path d=${path} stroke="currentColor" fill="none" />
            <path d=${`M${b.x} ${end} l-7 -4 v8 z`} fill="currentColor" />`;
        })}
        ${edges.map((e, i) => {
          const b = positions.get(e.to)!;
          const x = b.x - 26;
          const y = ends[i]!;
          return svg`<circle cx=${x} cy=${y} r="11"/><text x=${x} y=${y + 4} text-anchor="middle">${i + 1}</text>`;
        })}
      </svg>
      ${[...nodes.values()].map((n) => {
        const pos = positions.get(n.id)!;
        return html`<div class="hyc-vertex" style=${"left:" + pos.x + "px;top:" + pos.y + "px;height:" + pos.height + "px"}>
          ${n.region ? html`<small>${n.region}</small>` : nothing}<strong>${n.label}</strong><span>${n.detail}</span>
        </div>`;
      })}
    </div>
  </div>
  <ul class="hy-visually-hidden">${[...nodes.values()].map((n) => html`<li>${n.label} ${n.detail} ${n.region}</li>`)}</ul>
  <ol class="hyc-connections">${edges.map((e) => html`<li>${nodes.get(e.from)!.label} ${t("arrowTo")} ${nodes.get(e.to)!.label} ${e.label ? html`<b>· ${e.label}</b>` : nothing}</li>`)}</ol>`;
}
