import { ref } from "lit/directives/ref.js";
import { validPath, type Block, type Field } from "@sourcehaven/halyard";
import { itemName, labelOf } from "./names";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from "lit";
import { capSeries, categories, colorOf, niceMax, sankey, slicePath, valueAt } from "./chart";
import "./follow";
import "./wizard";
import { renderedDiff, sides } from "./diff";
import { qrCode } from "./qr";
import { changesTable } from "./changes";
import { directedDiagram } from "./diagram";
import { sortingBoard } from "./workshop";
import { flashcard } from "./flashcard";
import { changeRuns, navigateOf } from "./navigate";
import { cleanLine, fieldText, initials } from "./format";
import { slotStrong, toneIcon } from "./palette";
import { actionBar, toneMark, toneMarkSvg } from "./ui";
import { viewOf, type ViewContext } from "./view";
import {
  chartForm,
  decodeChartV1,
  decodeClustersV1,
  decodeMatrixV1,
  decodeDiagramV1,
  decodeQrV1,
  decodeChangesV1,
  type ClustersV1,
  type MatrixV1,
  type DiagramV1,
  decodeDiffV1,
  decodeFlashcardV1,
  decodeFlowV1,
  decodeLogV1,
  decodeMetricV1,
  decodePresenceV1,
  decodeStepsV1,
  decorLooks,
  decorTone,
  lookMap,
  T,
  type ValueLook,
  type PresenceV1,
  type ChartV1,
  type DiffV1,
  type FlowV1,
  type LogV1,
  type MetricV1,
  type StepsV1,
} from "./vocab";
import { t } from "./i18n";

/** The limits of vocabulary 13 these blocks keep. */
export const LIMITS = { hunks: 2000, lines: 1000, people: 50, steps: 50 } as const;

/** How many avatars show before a count of the rest. */
export const AVATARS_SHOWN = 6;

/** Registers the data blocks: metric, chart, diff, log, flow, avatars, steps, changes and flashcards (vocabulary 11). */
export function registerBlocks(r: Renderers): void {
  r.block(T.metric, decodeMetricV1, (it) => metric(viewOf(it.host), it.block, it.props));
  r.block(T.chart, decodeChartV1, (it) => chart(viewOf(it.host), it.block, it.props));
  r.block(T.diff, decodeDiffV1, (it) => diff(viewOf(it.host), it.block, it.props));
  r.block(T.log, decodeLogV1, (it) => log(viewOf(it.host), it.block, it.props));
  r.block(T.flow, decodeFlowV1, (it) => flow(viewOf(it.host), it.block, it.props));
  r.block(T.presence, decodePresenceV1, (it) => avatars(it.block, it.props));
  r.block(T.steps, decodeStepsV1, (it) => steps(viewOf(it.host), it.block, it.props));
  r.block(T.clusters, decodeClustersV1, (it) => workshopBlock(viewOf(it.host), it.block, it.props));
  r.block(T.matrix, decodeMatrixV1, (it) => workshopBlock(viewOf(it.host), it.block, it.props));
  r.block(T.qr, decodeQrV1, ({ host, block, props }) => {
    const view = viewOf(host);
    return html`<section data-hy-block=${block.id} tabindex="0" @focusin=${() => view.select(block.id)}>
      ${qrCode(props.value, block.label)}
      ${actionBar(view, view.resolver.blockActions(block.id), { subject: block.id }, true)}
    </section>`;
  });
  r.block(T.changes, decodeChangesV1, (it) => changesTable(viewOf(it.host), it.block, it.props));
  r.block(T.diagram, decodeDiagramV1, (it) => workshopBlock(viewOf(it.host), it.block, it.props));
  r.block(T.flashcard, decodeFlashcardV1, (it) => flashcard(viewOf(it.host), it.block, it.props));
}

function workshopBlock(view: ViewContext, block: Block, p: MatrixV1 | ClustersV1 | DiagramV1): TemplateResult {
  const actions = view.resolver.blockActions(block.id);
  const move = "move" in p ? actions.find((a) => a.id === p.move && a.scope.level === "block" && a.kind === "submit" && !a.form) : undefined;
  const place = move && !view.busy(block.id) && !view.running(move.id)
    ? (item: string, destination: string) => view.run(move, { subject: block.id, values: { item, destination } })
    : undefined;
  return html`<section class="hyc-work" data-hy-block=${block.id} tabindex="0" @focusin=${() => view.select(block.id)}>
    ${"nodes" in p ? html`${block.label ? html`<h2>${block.label}</h2>` : nothing}${directedDiagram(p)}`
      : sortingBoard(block.id, block.label ?? "", p, place)}
    ${actionBar(view, actions.filter((a) => a !== move), { subject: block.id }, true)}
  </section>`;
}

/** On a dashboard, the label of the root group@1 (the card) that holds block id, or "". A block label that repeats it is left out, as in the SPA. */
function tileTitle(view: ViewContext, id: string): string {
  if (view.page.lens !== T.dashboard) return "";
  const m = view.index
    .ancestors(id)
    .map((a) => view.index.markup.get(a))
    .filter((x) => x?.kind === T.group)
    .at(-1);
  return m ? labelOf(m) : "";
}

/** Fields as text for screen readers. */
function hiddenFields(fields: Field[]): TemplateResult | typeof nothing {
  return fields.length
    ? html`<dl class="hy-visually-hidden">${fields.map((f) => html`<dt>${f.label}</dt><dd>${fieldText(f)}</dd>`)}</dl>`
    : nothing;
}

/** A `halyard-components.metric@1`: the value large, the unit after it and the delta beside it, all as the server formatted them. */
function metric(view: ViewContext, block: Block, p: MetricV1): TemplateResult {
  // Never the id: an unlabelled block has no caption (vocabulary 16).
  const label = block.label ?? "";
  const tone = decorTone(block.decor);
  return html`<div class="hy-metric hy-tone--${tone}" tabindex="0" data-hy-block=${block.id} @focus=${() => view.select(block.id)}>
    ${label && label !== tileTitle(view, block.id) ? html`<div class="hy-metric-label">${label}</div>` : nothing}
    <div class="hy-metric-line">
      ${toneMark(tone)}
      <span class="hy-metric-value">${p.value}</span>
      ${p.unit ? html`<span class="hy-metric-unit">${p.unit}</span>` : nothing}
      ${p.delta ? html`<span class="hy-metric-delta">${p.delta}</span>` : nothing}
    </div>
    ${actionBar(view, view.resolver.blockActions(block.id), { subject: block.id }, true)}
  </div>`;
}

const W = 480;
const H = 200;
const L = 36;
const B = 24;
const PLOT_W = W - L - 8;
const PLOT_H = H - B - 8;
const R = 80;

const short = (x: string): string => (x.length > 10 ? x.slice(0, 9) + "…" : x);

/**
 * A `halyard-components.chart@1` drawn as SVG (vocabulary 11.3): grouped bars, stacked bars,
 * lines or a pie of the first series; one series as bars is a bar list.
 * Series and points keep their order; the client never sorts, sums across
 * x or fills gaps. At most 32 series of 1000 points (vocabulary 13). The
 * fields are the same data as text, for screen readers. Colours come from
 * the closed palette of `chart.ts`.
 */
function chart(view: ViewContext, block: Block, p: ChartV1): TemplateResult {
  const label = block.label ?? "";
  const series = capSeries(p.series);
  const kind = chartForm(p.shows, series.length);
  // looks@1 keyed by series label: a tone, or a swatch slot (vocabulary 8.1).
  const looks = lookMap(decorLooks(block.decor));
  const lookOfSeries = (s: { label: string }): ValueLook => (Object.prototype.hasOwnProperty.call(looks, s.label) ? looks[s.label]! : {});
  const toneOfSeries = (s: { label: string }): string => lookOfSeries(s).tone ?? "neutral";
  const seriesColor = (s: { label: string }, i: number): string => {
    const l = lookOfSeries(s);
    return l.tone ? colorOf(l.tone, i) : l.slot !== undefined ? slotStrong(l.slot) : colorOf("neutral", i);
  };
  const xs = categories(series);
  let m = 0;
  if (kind === "stacked") {
    for (const x of xs) m = Math.max(m, series.reduce((s, ser) => s + Math.max(0, valueAt(ser, x) ?? 0), 0));
  } else for (const s of series) for (const pt of s.points) if (Number.isFinite(pt.y)) m = Math.max(m, pt.y);
  const yMax = niceMax(m);
  const ticks: number[] = [];
  for (let v = 0; v <= yMax.max + 1e-9; v += yMax.step) ticks.push(v);
  const y = (v: number): number => 8 + PLOT_H - (Math.max(0, v) / yMax.max) * PLOT_H;
  const band = PLOT_W / Math.max(1, xs.length);
  const bx = (i: number): number => L + i * band;

  const barList = kind === "bar" && series.length === 1;
  const pie = (): { d: string; fill: string; label: string; v: number }[] => {
    const s = series[0];
    if (!s) return [];
    const pts = s.points.filter((pt) => pt.y > 0 && Number.isFinite(pt.y));
    const total = pts.reduce((a, pt) => a + pt.y, 0);
    let a = 0;
    return pts.map((pt, i) => {
      const a0 = a;
      a += (pt.y / total) * Math.PI * 2;
      return { d: slicePath(R, a0, a), fill: colorOf("neutral", i), label: pt.x, v: pt.y };
    });
  };
  const slices = kind === "pie" ? pie() : [];
  const legend =
    kind === "pie"
      ? slices.map((s) => ({ label: `${s.label} (${s.v})`, color: s.fill, tone: "neutral" }))
      : series.map((s, i) => ({ label: s.label, color: seriesColor(s, i), tone: toneOfSeries(s) }));

  const bars = (): SVGTemplateResult[] => {
    const out: SVGTemplateResult[] = [];
    const rect = (x: number, top: number, w: number, h: number, fill: string, title: string): SVGTemplateResult =>
      svg`<rect class="hy-chart-bar" x=${x} y=${top} width=${w} height=${Math.max(0, h)} fill=${fill} rx="2"><title>${title}</title></rect>`;
    xs.forEach((x, i) => {
      if (kind === "stacked") {
        let acc = 0;
        series.forEach((s, si) => {
          const v = Math.max(0, valueAt(s, x) ?? 0);
          if (!v) return;
          out.push(rect(bx(i) + band * 0.2, y(acc + v), band * 0.6, y(acc) - y(acc + v), seriesColor(s, si), `${s.label}, ${x}: ${v}`));
          acc += v;
        });
      } else {
        const w = (band * 0.7) / Math.max(1, series.length);
        series.forEach((s, si) => {
          const v = valueAt(s, x);
          if (v === null) return;
          out.push(rect(bx(i) + band * 0.15 + si * w, y(v), Math.max(1, w - 1), y(0) - y(v), seriesColor(s, si), `${s.label}, ${x}: ${v}`));
        });
      }
    });
    return out;
  };

  const lines = (): SVGTemplateResult[] =>
    series.map((s, si) => {
      const color = seriesColor(s, si);
      const pts = s.points
        .map((pt) => ({ i: xs.indexOf(pt.x), v: pt.y, x: pt.x }))
        .filter((q) => q.i >= 0 && Number.isFinite(q.v))
        .map((q) => ({ cx: bx(q.i) + band / 2, cy: y(q.v), v: q.v, x: q.x }));
      const d = pts.map((q, i) => `${i ? "L" : "M"} ${q.cx} ${q.cy}`).join(" ");
      return svg`<g>
        <path d=${d} fill="none" stroke=${color} stroke-width="2"></path>
        ${pts.map((q) => svg`<circle cx=${q.cx} cy=${q.cy} r="3" fill=${color}><title>${s.label}, ${q.x}: ${q.v}</title></circle>`)}
      </g>`;
    });

  const listRows = (): TemplateResult[] => {
    const s = series[0]!;
    const max = Math.max(0, ...s.points.map((pt) => (Number.isFinite(pt.y) ? pt.y : 0)));
    const color = seriesColor(s, 0);
    return s.points.map((pt) => {
      const pct = max > 0 && Number.isFinite(pt.y) ? Math.max(0, (pt.y / max) * 100) : 0;
      return html`<li class="hy-bar-row">
        <span class="hy-bar-label">${pt.x}</span><span class="hy-bar-track" aria-hidden="true"><span class="hy-bar-fill" style=${`width: ${pct}%; background: ${color}`}></span></span><span class="hy-bar-value">${pt.y}</span>
      </li>`;
    });
  };

  let body: TemplateResult;
  if (barList) {
    body = html`<ul class="hy-bar-list" aria-label=${block.label || nothing}>${listRows()}</ul>`;
  } else if (kind === "pie") {
    body = html`<svg class="hy-chart-svg hy-chart-pie" viewBox=${`0 0 ${2 * R} ${2 * R}`} role=${block.label ? "img" : nothing} aria-label=${block.label || nothing} aria-hidden=${block.label ? nothing : "true"}>
      ${slices.map((s) => svg`<path d=${s.d} fill=${s.fill} stroke="var(--rl-color-bg)" stroke-width="1"><title>${s.label}: ${s.v}</title></path>`)}
    </svg>`;
  } else {
    body = html`<svg class="hy-chart-svg" viewBox=${`0 0 ${W} ${H}`} role=${block.label ? "img" : nothing} aria-label=${block.label || nothing} aria-hidden=${block.label ? nothing : "true"}>
      <g class="hy-chart-grid">
        ${ticks.map(
          (t) => svg`<line x1=${L} x2=${W - 8} y1=${y(t)} y2=${y(t)}></line>
            <text x=${L - 4} y=${y(t) + 3} text-anchor="end">${Number(t.toFixed(2))}</text>`,
        )}
        ${p.unit ? svg`<text x="2" y="10" class="hy-chart-unit">${p.unit}</text>` : nothing}
      </g>
      <g class="hy-chart-x">
        ${xs.map((x, i) => svg`<text x=${bx(i) + band / 2} y=${H - 8} text-anchor="middle">${short(x)}</text>`)}
      </g>
      ${kind === "line" ? lines() : bars()}
    </svg>`;
  }
  return html`<figure class="hy-chart" tabindex="0" data-hy-block=${block.id} data-kind=${kind} @focus=${() => view.select(block.id)}>
    ${label && label !== tileTitle(view, block.id) ? html`<figcaption class="hy-chart-label">${label}</figcaption>` : nothing}
    ${body}
    ${!barList && (legend.length > 1 || kind === "pie")
      ? html`<ul class="hy-chart-legend">
          ${legend.map((l) => html`<li><span class="hy-chart-swatch" style=${`background: ${l.color}`}></span>${toneMark(l.tone, 12)}${l.label}</li>`)}
        </ul>`
      : nothing}
    ${hiddenFields(p.fields)}
  </figure>`;
}

/**
 * A `halyard-components.diff@1`: the before and after texts rebuilt from the server's hunks
 * and drawn as rela's history page draws them. Markdown renders through the
 * Markdown renderer with changed words and blocks marked; text shows a word
 * diff. Inserts are underlined and deletes struck through. When the rendered
 * diff exceeds its bounds, the hunks show as they came. At most 2000 hunks;
 * a cut diff says it is incomplete (vocabulary 11, 13).
 */
function diff(view: ViewContext, block: Block, p: DiffV1): TemplateResult {
  const hunks = p.hunks.slice(0, LIMITS.hunks);
  const cut = p.hunks.length > LIMITS.hunks;
  const { before, after } = sides(hunks);
  const format = p.format === "markdown" ? "markdown" : "text";
  // With the change stepper, text shows its hunks with one element per
  // change; Markdown keeps its own diff (vocabulary 11.8).
  const stepping = navigateOf(view.page).changes;
  const rendered = stepping && format === "text" ? null : renderedDiff(view, before, after, format);
  return html`<figure class="hy-diff" tabindex="0" data-hy-block=${block.id} @focus=${() => view.select(block.id)}>
    ${block.label ? html`<figcaption class="hy-diff-label">${block.label}</figcaption>` : nothing}
    ${rendered
      ? html`<div class="hy-diff-body hy-diff-body--${format}">${rendered}</div>`
      : html`<div class="hy-diff-body hy-diff-body--hunks ${format === "markdown" ? "hy-diff-body--source" : ""}">${stepping ? changeHunks(hunks) : hunks.map(hunk)}</div>`}
    ${cut ? html`<p class="hy-diff-cut" role="note">${t("diffCut", LIMITS.hunks)}</p>` : nothing}
  </figure>`;
}

function hunk(h: DiffV1["hunks"][number]): TemplateResult {
  return h.op === "insert" ? html`<ins class="hy-diff-ins">${h.text}</ins>` : h.op === "delete" ? html`<del class="hy-diff-del">${h.text}</del>` : html`<span>${h.text}</span>`;
}

/** The hunks as they come, each change in one element the stepper moves to. */
function changeHunks(hunks: DiffV1["hunks"]): TemplateResult[] {
  const out: TemplateResult[] = [];
  let at = 0;
  changeRuns(hunks).forEach(([first, last], k) => {
    out.push(...hunks.slice(at, first).map(hunk));
    out.push(html`<span class="hyc-change" data-hyc-change=${k}>${hunks.slice(first, last + 1).map(hunk)}</span>`);
    at = last + 1;
  });
  out.push(...hunks.slice(at).map(hunk));
  return out;
}

/**
 * A `halyard-components.log@1`: job output in a fixed-width face, a note for dropped lines, the
 * job's state (a running mark, finished or failed), and the view kept at
 * the end when the user was there. At
 * most 1000 lines, cleaned of control characters (vocabulary 11.6, 13).
 */
function log(view: ViewContext, block: Block, p: LogV1): TemplateResult {
  const lines = p.lines.slice(0, LIMITS.lines).map(cleanLine);
  const content = html`${p.dropped > 0 ? html`<span class="hy-log-dropped">${p.dropped} earlier lines not shown\n</span>` : nothing}${lines.map((l) => `${l}\n`)}`;
  const tone = p.state === "succeeded" ? "success" : p.state === "failed" ? "danger" : "active";
  return html`<figure class="hy-log hy-tone--${tone}" data-hy-block=${block.id} data-state=${p.state} tabindex="0" @focus=${() => view.select(block.id)}>
    <figcaption class="hy-log-head">
      ${toneMark(tone)}<span class="hy-log-label">${block.label ?? ""}</span>
      ${p.state === "succeeded"
        ? html`<span class="hy-log-done">${t("finished")}</span>`
        : p.state === "failed"
          ? html`<span class="hy-log-done">${t("failed")}</span>`
          : html`<span class="hy-log-running" role="status"><span class="hy-spinner" aria-hidden="true"></span>${t("running")}</span>`}
    </figcaption>
    <hyc-follow .kind=${"log"} .content=${content}></hyc-follow>
  </figure>`;
}

const FW = 640;
const FH = 280;
const NW = 12;

/**
 * A `halyard-components.flow@1` drawn as a sankey (vocabulary 11.6). Selecting a node selects
 * the block with that id, when the page has one (vocabulary 14). The
 * fields hold the same data as text.
 */
function flow(view: ViewContext, block: Block, p: FlowV1): TemplateResult {
  const layout = sankey(p.nodes, p.edges, FW - 160, FH, NW);
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  // A node without a label is named by the neutral word, never its id (core 3).
  const label = (id: string): string => itemName(byId.get(id));
  const blocks = view.index.blocks;
  const pick = (id: string): void => {
    if (!blocks.has(id)) return;
    view.select(id);
    const esc = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "\\$&");
    document.querySelector<HTMLElement>(`[data-hy-block="${esc}"]`)?.focus();
  };
  // looks@1 keyed by node id (vocabulary 8.1): a tone other than neutral, else a swatch slot, else slot i + 1.
  const looks = lookMap(decorLooks(block.decor));
  const lookOfNode = (id: string): ValueLook => (Object.prototype.hasOwnProperty.call(looks, id) ? looks[id]! : {});
  const toneOf = (id: string): string => lookOfNode(id).tone ?? "neutral";
  const fill = (id: string, i: number): string => {
    const l = lookOfNode(id);
    return l.tone ? colorOf(l.tone, i) : l.slot !== undefined ? slotStrong(l.slot) : colorOf("neutral", i);
  };
  // A node with a tone other than neutral has its icon between the bar and the label.
  const mark = (tone: string): number => (toneIcon(tone) ? 14 : 0);
  const band = (e: { x0: number; y0: number; x1: number; y1: number }): string => {
    const m = (e.x0 + e.x1) / 2;
    return `M ${e.x0} ${e.y0} C ${m} ${e.y0}, ${m} ${e.y1}, ${e.x1} ${e.y1}`;
  };
  return html`<figure class="hy-flow" tabindex="0" data-hy-block=${block.id} @focus=${() => view.select(block.id)}>
    ${block.label ? html`<figcaption class="hy-chart-label">${block.label}</figcaption>` : nothing}
    <svg class="hy-chart-svg" viewBox=${`-4 -4 ${FW + 8} ${FH + 8}`} role=${block.label ? "img" : nothing} aria-label=${block.label || nothing} aria-hidden=${block.label ? nothing : "true"}>
      <g transform="translate(80 0)">
        ${layout.edges.map(
          (e) => svg`<path class="hy-flow-edge" d=${band(e)} stroke-width=${e.w} fill="none"><title>${label(e.from)} → ${label(e.to)}: ${e.value}</title></path>`,
        )}
        ${layout.nodes.map((n, i) => {
          const link = blocks.has(n.id);
          const cls = ["hy-flow-node", link ? "hy-flow-node--link" : "", view.selected === n.id ? "hy-selected" : ""].filter(Boolean).join(" ");
          return svg`<g class=${cls} data-node=${n.id} tabindex=${link ? "0" : nothing} role=${link ? "button" : nothing}
            @click=${() => pick(n.id)} @keydown=${(e: KeyboardEvent) => e.key === "Enter" && pick(n.id)}>
            <rect x=${n.x} y=${n.y} width=${NW} height=${n.h} fill=${fill(n.id, i)} rx="2"><title>${n.label}</title></rect>
            <text x=${n.col === 0 ? n.x - 4 - mark(toneOf(n.id)) : n.x + NW + 4 + mark(toneOf(n.id))} y=${n.y + n.h / 2 + 4} text-anchor=${n.col === 0 ? "end" : "start"} class="hy-flow-label">${n.label}</text>
            ${toneMarkSvg(toneOf(n.id), n.col === 0 ? n.x - 16 : n.x + NW + 4, n.y + n.h / 2 - 6)}
          </g>`;
        })}
      </g>
    </svg>
    ${hiddenFields(p.fields)}
  </figure>`;
}

/** A hue from a name, so a person keeps one colour. */
export function hue(s: string): number {
  return [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
}

/**
 * A `halyard-components.presence@1`: initials of the people present; name and detail on hover
 * or focus; agents marked. At most 50 people count (vocabulary 13); the
 * first six show, then a count of the rest.
 */
function avatars(block: Block, p: PresenceV1, max = AVATARS_SHOWN): TemplateResult {
  const people = p.people.slice(0, LIMITS.people);
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return html`<div class="hy-avatars" role="group" aria-label=${block.label || nothing} data-hy-block=${block.id}>
    ${block.label ? html`<span class="hy-visually-hidden">${block.label}</span>` : nothing}
    ${shown.map((x) => {
      const parts = [x.name, x.detail, x.agent ? t("automated") : ""].filter(Boolean);
      return html`<span class="hy-avatar ${x.agent ? "hy-avatar--agent" : ""}" style=${`--hy-avatar-hue: ${hue(x.name)}`} tabindex="0"
        title=${parts.join(" · ")} aria-label=${parts.join(", ")}>${initials(x.name)}</span>`;
    })}
    ${rest > 0 ? html`<span class="hy-avatar hy-avatar--more" aria-label=${t("othersCount", rest)}>+${rest}</span>` : nothing}
  </div>`;
}

/**
 * A `halyard-components.steps@1`: the steps in order as a bar. A done step
 * has a tick, the current one is emphasised and has `aria-current`, a next
 * step has a dashed marker. With `numbered`, other markers hold the step's
 * number. A step with a valid `path` is a real link (a button in memory
 * routing) that opens it as Halyard navigation; any other path draws the
 * step as text. At most 50
 * steps count (vocabulary 11.7, 13).
 */
function steps(view: ViewContext, block: Block, p: StepsV1): TemplateResult {
  if (p.sections.length && p.sections.length === p.steps.length && p.steps.length <= LIMITS.steps && !p.steps.some((step) => step.path)) {
    return html`<hyc-section-wizard .config=${p} .label=${block.label ?? ""}></hyc-section-wizard>`;
  }
  if (p.phases.length) {
    return html`<div class="hyc-phases" role="group" aria-label=${block.label || nothing} data-hy-block=${block.id}>
      ${block.label ? html`<span class="hy-steps-label" aria-hidden="true">${block.label}</span>` : nothing}
      ${phaseNavigation(p, (path, content) => view.link(path, content))}</div>`;
  }
  const list = p.steps.slice(0, LIMITS.steps);
  const hidden: Record<string, string> = { done: t("stepDone"), next: t("stepNext") };
  return html`<div class="hy-steps ${p.numbered ? "hy-steps--numbered" : ""}" role="group" aria-label=${block.label || nothing} data-hy-block=${block.id}>
    ${block.label ? html`<span class="hy-steps-label" aria-hidden="true">${block.label}</span>` : nothing}
    <ol class="hy-steps-list">
      ${list.map((s, i) => {
        const mark = s.state === "done" ? "✓" : p.numbered ? String(i + 1) : "";
        const content = html`<span class="hy-step-mark" aria-hidden="true">${mark}</span><span class="hy-step-label">${s.label}</span>${
          hidden[s.state] ? html`<span class="hy-visually-hidden"> ${hidden[s.state]}</span>` : nothing
        }`;
        const link = s.path && validPath(s.path) ? view.link(s.path, content, undefined, "hy-step-link") : null;
        return html`<li class="hy-step hy-step--${s.state}" aria-current=${s.state === "current" ? "step" : nothing}>${link ?? content}</li>`;
      })}
    </ol>
  </div>`;
}

/**
 * Two named rows: the phases, then the steps of the current phase. The
 * lower row starts with the current phase's number and label and ends with
 * a link to the phase after it, when that phase has a valid path
 * (vocabulary 11.11). Labels are in `.hyc-label`, so a skin can hide them
 * visually on narrow screens.
 */
export function phaseNavigation(p: StepsV1, link: (path: string, content: TemplateResult) => unknown): TemplateResult {
  const upper = p.phases.slice(0, LIMITS.steps);
  const phase = upper.findIndex((s) => s.state === "current");
  const current = upper[phase];
  const after = phase >= 0 ? upper[phase + 1] : undefined;
  const centre = (node?: Element) => {
    if (!node) return;
    const current = node.querySelector<HTMLElement>('[aria-current="step"]');
    if (current && node.scrollWidth > node.clientWidth) {
      node.scrollLeft = current.offsetLeft - (node.clientWidth - current.offsetWidth) / 2;
    }
  };
  const row = (steps: StepsV1["steps"], prefix: string, name: string) => html`<ol ${ref(centre)} aria-label=${name}>
    ${steps.slice(0, LIMITS.steps).map((s, i) => {
      const content = html`<b>${s.state === "done" ? "✓" : prefix + (i + 1)}</b> <span class="hyc-label">${s.label}</span>
        ${s.state === "done" || s.state === "next" ? html`<span class="hy-visually-hidden">${t(s.state === "done" ? "stepDone" : "stepNext")}</span>` : nothing}`;
      return html`<li aria-current=${s.state === "current" ? "step" : nothing} data-state=${s.state}>
        ${s.path && validPath(s.path) ? link(s.path, content) : html`<span>${content}</span>`}
      </li>`;
    })}
  </ol>`;
  const lower = current
    ? row(p.steps, phase + 1 + ".", t("phaseStepsOf", phase + 1, current.label))
    : row(p.steps, "", t("phaseSteps"));
  return html`${row(upper, "", t("phases"))}<div class="hyc-phase-steps">
    ${current ? html`<span class="hyc-phase-lead" aria-hidden="true">${t("phaseLead", phase + 1, current.label)}</span>` : nothing}
    ${lower}
    ${after?.path && validPath(after.path)
      ? html`<span class="hyc-phase-after">${link(after.path, html`${t("phaseAfter", after.label)}<span aria-hidden="true"> →</span>`)}</span>`
      : nothing}
  </div>`;
}
