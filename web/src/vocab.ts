import { baseline, BASELINE_FORM, BASELINE_INPUT, Catalog, parseTypeName, clone, tree, flatten, InvalidPage, type Action, type Block, type Field, type Markup, type OptimisticKinds, type Page, type Submit, type TreeNode, validPath } from "@sourcehaven/halyard";
import {
  decodeCalendarV1,
  decodeColorV1,
  decodeGroupV1,
  decodeLooksV1,
  decodeRecordV1,
  decodeTabV1,
  decodeTableV1,
  decodeTextV1,
  decodeThumbV1,
  decodeIconV1,
  decodeToneV1,
  manifest,
  names,
  type Column,
  type Drag,
  type Edit,
  type Fieldlink,
  type Fieldtag,
  type Look,
  type Marker,
  type Scale,
  type Span,
} from "./vocab.gen";
import { knownTone, MAX_LOOKS, slotOf, slotToken, stepOf, type Tone } from "./palette";

export * from "./vocab.gen";
export { knownTone, MAX_LOOKS, MAX_SLOTS, MAX_STEPS, slotOf, slotToken, stepOf, toneToken, TONES, type Tone } from "./palette";

/** Returns the name part of a type name, for CSS classes: `record` for `halyard-components.record@1`. */
export function typeClass(name: string): string {
  return parseTypeName(name)?.name ?? "unknown";
}

/** Vocabulary name, as in `spec/manifest/vocabulary.json`. */
export const NAME = manifest.vocabulary;

/** The baseline and this vocabulary. `CATALOG.propTypes` fits `PageSession`. */
export const CATALOG = new Catalog([manifest]);

/** Type names of this vocabulary and the baseline. */
export const T = {
  board: "halyard-components.board@1",
  timeline: "halyard-components.timeline@1",
  item: "halyard-components.item@1",
  table: "halyard-components.table@1",
  nav: "halyard-components.nav@1",
  calendar: "halyard-components.calendar@1",
  dashboard: "halyard-components.dashboard@1",
  thread: "halyard-components.thread@1",
  record: "halyard-components.record@1",
  text: "halyard-components.text@1",
  icon: "halyard-components.icon@1",
  places: "halyard-components.places@1",
  metric: "halyard-components.metric@1",
  chart: "halyard-components.chart@1",
  message: "halyard-components.message@1",
  diff: "halyard-components.diff@1",
  log: "halyard-components.log@1",
  flow: "halyard-components.flow@1",
  presence: "halyard-components.presence@1",
  steps: "halyard-components.steps@1",
  clusters: "halyard-components.clusters@1",
  matrix: "halyard-components.matrix@1",
  qr: "halyard-components.qr@1",
  changes: "halyard-components.changes@1",
  diagram: "halyard-components.diagram@1",
  flashcard: "halyard-components.flashcard@1",
  group: "halyard-components.group@1",
  tab: "halyard-components.tab@1",
  stack: "halyard-components.stack@1",
  grid: "halyard-components.grid@1",
  aside: "halyard-components.aside@1",
  surface: "halyard-components.surface@1",
  shade: "halyard-components.shade@1",
  colspan: "halyard-components.colspan@1",
  grow: "halyard-components.grow@1",
  tone: "halyard-components.tone@1",
  color: "halyard-components.color@1",
  thumb: "halyard-components.thumb@1",
  looks: "halyard-components.looks@1",
  verdict: "halyard-components.verdict@1",
  implied: "halyard-components.implied@1",
  copy: "halyard-components.copy@1",
  depends: "halyard-components.depends@1",
  download: "halyard-components.download@1",
  entry: "halyard.entry@1",
  section: "halyard.section@1",
  related: "halyard.related@1",
  flyout: "halyard-components.flyout@1",
  inspector: "halyard-components.inspector@1",
  area: "halyard-components.area@1",
} as const satisfies Record<string, (typeof names)[number] | (typeof baseline.names)[number]>;

/** Drag modes of the action props key `drag`. */
export type DragMode = Drag["mode"];

/** Lens shape check results. */
export const CHECK_OK = "ok";
/** A lens shape problem code. */
export type ShapeCode =
  | "board_shape"
  | "timeline_shape"
  | "item_shape"
  | "table_shape"
  | "nav_shape"
  | "calendar_shape"
  | "dashboard_shape"
  | "thread_shape";

/** What a client draws of a block of this vocabulary or the baseline. */
export interface BlockProps {
  /** The canonical type name. */
  type: string;
  /** False for a type outside this vocabulary and the baseline, or props that fail to decode. */
  known: boolean;
  key: string;
  tone: Tone;
  fields: Field[];
  text: string;
  markdown: string;
  span: Span | null;
  /** Field key to how its value looks (looks@1, vocabulary 8.1): a slot, a tone or a scale. */
  looks: Record<string, ValueLook>;
  /** color@1: the slot of the whole item, or null when the server sent no swatch. */
  color: number | null;
  /** Field key to its allowed link (`fieldLinks`, vocabulary 2). */
  links: Record<string, FieldLink>;
  /** Field key to the tags drawn in place of its value (`fieldTags`, vocabulary 2). */
  tags: Record<string, FieldTag[]>;
  /** thumb@1 of a record when it is an allowed server path, else "" (vocabulary 2). */
  thumb: string;
}

/** An allowed field link: an http(s) URL with a host, or a mailto URL. */
export interface FieldLink {
  href: string;
  kind: "web" | "mail";
}

/** One tag of a field: its text and its slot (0 for none or out of range). */
export interface FieldTag {
  label: string;
  slot: number;
}

/**
 * How a field value looks by `fieldLooks` (vocabulary 2): at most one of a
 * tone other than neutral, a scale with a step, or a recognition slot.
 */
export interface ValueLook {
  tone?: Tone;
  scale?: Scale;
  slot?: number;
}

/** How a client draws one field value: a tone, scale or slot, a link, or tags (vocabulary 2). */
export interface FieldLook extends ValueLook {
  link?: FieldLink;
  tags?: FieldTag[];
}

/** Limits of field links and tags (vocabulary 2 and 13). */
export const MAX_FIELD_LINKS = 50;
export const MAX_FIELD_TAGS = 200;
export const MAX_HREF = 2048;
/** A field with more tags is drawn as its value text. */
export const MAX_SHOWN_TAGS = 5;
/** The longest `thumb` path a client loads (vocabulary 13). */
export const MAX_THUMB = 2048;

/**
 * thumb when a client may load it as the thumbnail of a card or row
 * (vocabulary 2), else "". Only a server path that passes the core 10.1
 * path rules is allowed, at most MAX_THUMB long, without white space,
 * control or format characters. So an http URL, `//host`, `data:` or
 * `javascript:` is refused.
 */
export function thumbPath(thumb: unknown): string {
  if (typeof thumb !== "string" || !thumb || thumb.length > MAX_THUMB) return "";
  if (/[\s\p{Cc}\p{Cf}\uFFFD]/u.test(thumb)) return "";
  return validPath(thumb) ? thumb : "";
}

/**
 * How href may be a field link (vocabulary 2): "web" for an http(s) URL
 * with a host, "mail" for a mailto URL, null for anything else. White
 * space, control and format characters refuse it, so the address the user
 * sees is the one that opens.
 */
export function fieldLinkKind(href: string): "web" | "mail" | null {
  if (!href || href.length > MAX_HREF) return null;
  if (/[\s\p{Cc}\p{Cf}\uFFFD]/u.test(href)) return null;
  const lower = href.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    try {
      const u = new URL(href);
      return (u.protocol === "http:" || u.protocol === "https:") && u.hostname !== "" && /^https?:\/\/[^/?#]/i.test(href) ? "web" : null;
    } catch {
      return null;
    }
  }
  if (lower.startsWith("mailto:")) return href.length > 7 ? "mail" : null;
  return null;
}

function linkMap(list: readonly Fieldlink[] | undefined): Record<string, FieldLink> {
  const out: Record<string, FieldLink> = Object.create(null) as Record<string, FieldLink>;
  const seen = new Set<string>();
  for (const l of (list ?? []).slice(0, MAX_FIELD_LINKS)) {
    if (!l.field || seen.has(l.field)) continue;
    seen.add(l.field);
    const kind = fieldLinkKind(l.href);
    if (kind) out[l.field] = { href: l.href, kind };
  }
  return out;
}

function tagMap(list: readonly Fieldtag[] | undefined): Record<string, FieldTag[]> {
  const all: Record<string, FieldTag[]> = Object.create(null) as Record<string, FieldTag[]>;
  for (const t of (list ?? []).slice(0, MAX_FIELD_TAGS)) {
    if (!t.field || !t.label) continue;
    (all[t.field] ??= []).push({ label: t.label, slot: slotOf(t.color) });
  }
  for (const k of Object.keys(all)) if (all[k]!.length > MAX_SHOWN_TAGS) delete all[k];
  return all;
}

/**
 * The look of field key of a block: its tags (which win, vocabulary 2), or
 * its fieldLooks look and its link. A link keeps the look.
 */
export function lookOf(p: BlockProps, field: string | undefined): FieldLook {
  if (!field) return {};
  const own = (m: object): boolean => Object.prototype.hasOwnProperty.call(m, field);
  if (own(p.tags)) return { tags: p.tags[field] };
  return { ...(own(p.looks) ? p.looks[field] : {}), link: own(p.links) ? p.links[field] : undefined };
}

/** The slot of the `color` swatch of props (bar@1, flow node), or null when it has none. */
export function sentSlot(props: unknown): number | null {
  const c = (props as { color?: unknown } | null | undefined)?.color;
  return isPlainObject(c) ? slotOf(c) : null;
}

/**
 * The look of one fieldLooks entry (vocabulary 2): a tone other than
 * neutral wins over a scale with a step, which wins over a swatch. An entry
 * with none of them draws nothing.
 */
export function valueLook(e: Look): ValueLook {
  const tone = knownTone(e.tone);
  if (tone !== "neutral") return { tone };
  const s = e.scale;
  if (s && stepOf(s) > 0) return { scale: { step: s.step, of: s.of, from: knownTone(s.from), via: knownTone(s.via), to: knownTone(s.to) } };
  if (e.color) return { slot: slotOf(e.color) };
  return {};
}

/** Key to its look: the first entry for each key among the first MAX_LOOKS counts (vocabulary 8.1). */
export function lookMap(list: readonly Look[] | undefined): Record<string, ValueLook> {
  const out: Record<string, ValueLook> = Object.create(null) as Record<string, ValueLook>;
  for (const e of (list ?? []).slice(0, MAX_LOOKS)) {
    if (!e.key || Object.prototype.hasOwnProperty.call(out, e.key)) continue;
    out[e.key] = valueLook(e);
  }
  return out;
}

/** The props of the first decoration named name in decor, or undefined. */
function decorProps(decor: Block["decor"], name: string): unknown {
  return (decor ?? []).find((d) => d.name === name)?.props;
}

/** The tone of the first tone@1 in decor, or neutral. */
export function decorTone(decor: Block["decor"]): Tone {
  const p = decorProps(decor, T.tone);
  return p === undefined ? "neutral" : knownTone(decodeToneV1(p).value.tone);
}

/** The name of the first icon@1 in decor, or "". */
export function decorIcon(decor: Block["decor"]): string {
  const p = decorProps(decor, T.icon);
  return p === undefined ? "" : decodeIconV1(p).value.name;
}

/** Whether decor has implied@1: the label is clear without being drawn (vocabulary 8.4). */
export function isImplied(decor: Block["decor"]): boolean {
  return (decor ?? []).some((d) => d.name === T.implied);
}

/**
 * The icon that stands for each field's label, by field key (vocabulary
 * 8): from the first entry for the key, when known says the client has
 * it. Fields that share an icon get none, as it would not tell them apart.
 */
export function labelIcons(looks: readonly Look[], fields: readonly { field?: string }[], known: (name: string) => boolean): Map<string, string> {
  const read = looks.slice(0, MAX_LOOKS);
  const out = new Map<string, string>();
  const uses = new Map<string, number>();
  for (const { field } of fields) {
    const name = field ? read.find((l) => l.key === field)?.icon : "";
    if (!name || !known(name)) continue;
    out.set(field!, name);
    uses.set(name, (uses.get(name) ?? 0) + 1);
  }
  for (const [field, name] of out) if (uses.get(name)! > 1) out.delete(field);
  return out;
}

/** The looks of the first looks@1 in decor. */
export function decorLooks(decor: Block["decor"]): Look[] {
  const p = decorProps(decor, T.looks);
  return p === undefined ? [] : decodeLooksV1(p).value.looks;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v) as unknown;
  return proto === Object.prototype || proto === null;
}

/**
 * The `choiceColors` action prop for one input: choice value to slot, from
 * a swatch per value (vocabulary 2.1). Returns null unless
 * props.choiceColors is a plain object whose entry for input is a plain
 * object of plain objects. A swatch out of range is slot 0.
 */
export function choiceColors(props: unknown, input: string): Record<string, number> | null {
  if (!isPlainObject(props)) return null;
  const all = Object.prototype.hasOwnProperty.call(props, "choiceColors") ? props.choiceColors : undefined;
  if (!isPlainObject(all) || !Object.prototype.hasOwnProperty.call(all, input)) return null;
  const m = all[input];
  if (!isPlainObject(m)) return null;
  const out: Record<string, number> = Object.create(null) as Record<string, number>;
  for (const [k, v] of Object.entries(m)) {
    if (!isPlainObject(v)) return null;
    out[k] = slotOf(v);
  }
  return out;
}

/**
 * The colour token that looks@1 gives the choice value of an input (core
 * 20.5): `hyc-s<slot>` for the swatch of the first entry for value among
 * the first {@link MAX_LOOKS}, or null when it has none or the entry has no
 * swatch. A tone or a scale does not apply to an input (vocabulary 8.1). A
 * swatch out of range is slot 0, the neutral grey. The palette stylesheet
 * defines `--hyc-s<slot>-bg` and `--hyc-s<slot>-fg` in every mode, which
 * the core hook reads.
 */
export function choiceToken(looks: readonly Look[], value: string): string | null {
  const n = Math.min(looks.length, MAX_LOOKS);
  for (let i = 0; i < n; i++) {
    const c = looks[i]!;
    if (c.key === value) return c.color ? slotToken(slotOf(c.color)) : null;
  }
  return null;
}

/** Decodes the props of b against its type. */
export function blockProps(b: Block): BlockProps {
  const out: BlockProps = {
    type: b.type,
    known: false,
    key: "",
    tone: "neutral",
    fields: [],
    text: "",
    markdown: "",
    span: null,
    looks: {},
    color: null,
    links: {},
    tags: {},
    thumb: "",
  };
  switch (out.type) {
    case T.entry: {
      const r = baseline.decodeEntryV1(b.props);
      return { ...out, known: r.ok, tone: decorTone(b.decor), fields: r.value.fields, text: r.value.text };
    }
    case T.record: {
      const r = decodeRecordV1(b.props);
      const v = r.value;
      const color = decorProps(b.decor, T.color);
      const thumb = decorProps(b.decor, T.thumb);
      return {
        ...out,
        known: r.ok,
        key: v.key,
        tone: decorTone(b.decor),
        fields: v.fields,
        text: v.text,
        span: v.span ?? null,
        looks: lookMap(decorLooks(b.decor)),
        color: color === undefined ? null : sentSlot(decodeColorV1(color).value),
        links: linkMap(v.fieldLinks),
        tags: tagMap(v.fieldTags),
        thumb: thumb === undefined ? "" : thumbPath(decodeThumbV1(thumb).value.path),
      };
    }
    case T.text: {
      const r = decodeTextV1(b.props);
      return { ...out, known: r.ok, tone: decorTone(b.decor), text: r.value.text, markdown: r.value.markdown };
    }
  }
  return out;
}

/** What a client draws of markup of this vocabulary or the baseline. */
export interface MarkupProps {
  /** The canonical kind. */
  type: string;
  /** False for a kind outside this vocabulary and the baseline, or props that fail to decode. */
  known: boolean;
  tone: Tone;
  /** Items the user may see, or -1 when unknown. */
  count: number;
  span: Span | null;
  /** Group: the server's formatted summary, or "". */
  summary: string;
  /** Group: the server suggests it closed until the user opens it. On an item page, see partFolds. */
  collapsed: boolean;
}

/** Decodes the props of m against its kind. */
export function markupProps(m: Markup): MarkupProps {
  const out: MarkupProps = { type: m.kind, known: false, tone: decorTone(m.decor), count: -1, span: null, summary: "", collapsed: false };
  switch (out.type) {
    case T.section:
      return { ...out, known: baseline.decodeSectionV1(m.props).ok };
    case T.tab: {
      const r = decodeTabV1(m.props);
      return { ...out, known: r.ok, count: r.value.count };
    }
    case T.group: {
      const r = decodeGroupV1(m.props);
      const v = r.value;
      return { ...out, known: r.ok, count: v.count, span: v.span ?? null, summary: v.summary, collapsed: v.collapsed };
    }
  }
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/** Parses an ISO 8601 date or date-time to epoch milliseconds (dates at UTC midnight), or null. */
export function parseTime(s: string): number | null {
  if (DATE.test(s)) {
    const t = Date.parse(s + "T00:00:00Z");
    return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? null : t;
  }
  // Date.parse rolls impossible days into the next month. Check the local date before applying the offset.
  if (!DATETIME.test(s) || parseTime(s.slice(0, 10)) === null) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

/** A span read for drawing. `end` is inclusive for dates. */
export interface Period {
  start: string;
  end: string;
  /** From 0 to 1, or null when unknown. */
  progress: number | null;
  /** Both ends are plain dates (`YYYY-MM-DD`). */
  dateOnly: boolean;
}

/** Reads a span, or null when an end is not a date or date-time, the end is before the start, or progress is neither -1 nor within 0 to 1. */
export function period(s: Span | null | undefined): Period | null {
  if (!s) return null;
  const a = parseTime(s.start);
  const b = parseTime(s.end);
  if (a === null || b === null || b < a) return null;
  const p = s.progress;
  if (p !== -1 && !(p >= 0 && p <= 1)) return null;
  return { start: s.start, end: s.end, progress: p === -1 ? null : p, dateOnly: DATE.test(s.start) && DATE.test(s.end) };
}

/** Returns the period of a bar, or null. */
export function blockPeriod(b: Block): Period | null {
  return period(blockProps(b).span);
}

/** The number of markers a client draws per bar (vocabulary 13). */
export const MAX_MARKERS = 20;

/**
 * Returns the plan of a bar (vocabulary 2), or null when the bar has no
 * valid span, the plan is not a valid span, or one has dates and the other
 * date-times. The plan's progress is ignored.
 */
export function barPlan(b: Block): Period | null {
  if (b.type !== T.record) return null;
  const r = decodeRecordV1(b.props);
  const span = r.ok && r.value.span ? period(r.value.span) : null;
  const plan = span && r.value.plan ? period({ ...r.value.plan, progress: -1 }) : null;
  return plan && span && plan.dateOnly === span.dateOnly ? plan : null;
}

/** A marker read for drawing. */
export interface PlacedMarker extends Marker {
  /** Epoch milliseconds of where it stands: the end of the day for a date, else the moment. */
  ms: number;
}

/** Returns the markers of a bar a client draws: of the first MAX_MARKERS, those whose `at` is an ISO date or date-time (vocabulary 2). */
export function barMarkers(b: Block): PlacedMarker[] {
  if (b.type !== T.record) return [];
  const r = decodeRecordV1(b.props);
  if (!r.ok) return [];
  const out: PlacedMarker[] = [];
  for (const m of r.value.markers.slice(0, MAX_MARKERS)) {
    const t = typeof m.at === "string" ? parseTime(m.at) : null;
    if (t === null) continue;
    out.push({ ...m, ms: DATE.test(m.at) ? t + 864e5 : t });
  }
  return out;
}

/** Returns the summary period of a group, or null. */
export function markupPeriod(m: Markup): Period | null {
  return period(markupProps(m).span);
}

/** The optimistic kind this vocabulary adds for drag actions. */
export const OPTIMISTIC_SPAN = "span";

/** Returns the page with `props.span` of the subject moved to `values.start` and `values.end`, or null when the change does not apply. */
export function optimisticSpan(page: Page, s: Submit): Page | null {
  const i = page.blocks.findIndex((b) => b.id === s.subject);
  const old = i < 0 ? null : blockProps(page.blocks[i]!).span;
  if (!old) return null;
  const span: Span = { ...old };
  let changed = false;
  for (const k of ["start", "end"] as const) {
    const v = s.values?.[k];
    if (typeof v === "string") {
      span[k] = v;
      changed = true;
    }
  }
  if (!changed || !period(span)) return null;
  const out = clone(page);
  out.blocks[i]!.props = { ...out.blocks[i]!.props, span };
  return out;
}

/** The optimistic kinds of this vocabulary, for `PageSession`. */
export const OPTIMISTIC_KINDS: OptimisticKinds = { [OPTIMISTIC_SPAN]: optimisticSpan };

/** Returns the columns of a table page, or null when there are none. */
export function columns(page: Page): Column[] | null {
  const r = decodeTableV1(page.props ?? {});
  return r.value.columns.length > 0 && r.value.columns.every((c) => c.field) ? r.value.columns : null;
}

const dragMode = manifest.structs!["drag"]!.members!["mode"]!;
const dragModes = new Set(dragMode.values);

function isDragMode(value: unknown): value is DragMode {
  return typeof value === "string" && dragModes.has(value);
}

/** Returns `Action.props.drag` with defaults, or null when absent or the mode is unknown. */
export function actionDrag(a: Action): Drag | null {
  const v = a.props?.["drag"];
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const axis = typeof o["axis"] === "string" ? o["axis"] : "time";
  const mode = o["mode"] === undefined ? dragMode.default : o["mode"];
  if (!isDragMode(mode)) return null;
  return { axis, mode };
}

/** The most choices an inline edit keeps (vocabulary 13). */
export const MAX_EDIT_CHOICES = 200;

const EDIT_INPUTS: ReadonlySet<string> = new Set(["text", "number", "date", "choice", "boolean"]);

/**
 * Returns the inline edit of field action a, from `Action.props.edit`
 * (vocabulary 5.2), or null when the client draws the plain field action:
 * a is not a field action of kind submit, props.edit is not an object, the
 * input is unknown, a choice has no choices, or a has a confirm question.
 * A missing input reads as text; choices past the limit are dropped.
 */
export function actionEdit(a: Action): Edit | null {
  if (a.kind !== "submit" || a.scope.level !== "field" || a.confirm) return null;
  const v = a.props?.["edit"];
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const input = o["input"] === undefined ? "text" : o["input"];
  if (typeof input !== "string" || !EDIT_INPUTS.has(input)) return null;
  const str = (k: string): string => (typeof o[k] === "string" ? (o[k] as string) : "");
  const choices = (Array.isArray(o["choices"]) ? o["choices"] : [])
    .filter((c): c is Record<string, unknown> => typeof c === "object" && c !== null && !Array.isArray(c))
    .slice(0, MAX_EDIT_CHOICES)
    .map((c) => ({ value: typeof c["value"] === "string" ? c["value"] : "", label: typeof c["label"] === "string" ? c["label"] : "" }));
  if (input === "choice" && choices.length === 0) return null;
  return { input: input as Edit["input"], choices, min: str("min"), max: str("max"), step: str("step") };
}

/**
 * The value an inline edit starts from for field f (vocabulary 5.2): its
 * raw value, else its display value. For a choice or boolean, the value of
 * the first choice whose value equals raw, else whose label equals the
 * field value, else whose value equals it.
 */
export function editStart(e: Edit, f: Field | undefined): string {
  // A raw value counts only with its kind (core 17).
  const raw = f?.kind ? (f.raw ?? "") : "";
  const value = f?.value ?? "";
  const v = raw || value;
  if (e.input !== "choice" && e.input !== "boolean") return v;
  const c =
    (raw ? e.choices.find((c) => c.value === raw) : undefined) ?? e.choices.find((c) => c.label === value) ?? e.choices.find((c) => c.value === value);
  return c ? c.value : v;
}

/** Reports whether name is a lens this vocabulary defines. */
export function knownLens(name: string | undefined): boolean {
  return !!name && CATALOG.kind(name) === "lens";
}

const isKind = (n: TreeNode, kind: string): boolean => !!n.markup && n.markup.kind === kind;
const laneOK = (n: TreeNode): boolean => n.children.every((c) => !c.markup);

/** Whether a board's root groups are swimlanes: some root group@1 holds a group@1 (vocabulary 1). */
export function swimlanes(root: TreeNode): boolean {
  return root.children.some((c) => isKind(c, T.group) && c.children.some((l) => isKind(l, T.group)));
}

/** The lanes of a board in order: the root groups, or on a board with swimlanes the groups inside them. */
export function boardLanes(root: TreeNode): TreeNode[] {
  const roots = root.children.filter((c) => isKind(c, T.group));
  return swimlanes(root) ? roots.flatMap((s) => s.children.filter((l) => isKind(l, T.group))) : roots;
}

/**
 * Every root child is a group@1. When one holds a group the board has
 * swimlanes, and then every root group holds only groups that hold blocks
 * only. Otherwise every root group holds blocks only.
 */
function checkBoard(root: TreeNode): ShapeCode | null {
  const swim = swimlanes(root);
  for (const c of root.children) {
    if (!isKind(c, T.group)) return "board_shape";
    if (swim ? !c.children.every((l) => isKind(l, T.group) && laneOK(l)) : !laneOK(c)) return "board_shape";
  }
  return null;
}

function checkTimeline(page: Page): ShapeCode | null {
  const ok = page.blocks.every((b) => b.type === T.entry || (b.type === T.record && blockPeriod(b)));
  return ok ? null : "timeline_shape";
}

/** An item page needs only a subject: no block is special by its position (vocabulary 1, Item pages). */
function checkItem(page: Page): ShapeCode | null {
  return page.subject ? null : "item_shape";
}

function checkTable(page: Page): ShapeCode | null {
  const ok = columns(page) && page.blocks.every((b) => b.type === T.record || b.type === T.entry);
  return ok ? null : "table_shape";
}

const isBlock = (n: TreeNode, ...types: string[]): boolean => !!n.block && types.some((t) => n.block!.type === t);
const holds = (n: TreeNode, ...types: string[]): boolean => n.children.every((c) => isBlock(c, ...types));

/** How deep group@1 markup may nest inside a section of a nav@1 page: entries indent at most this many levels. */
export const MAX_NAV_DEPTH = 3;

/** Whether every child of n is a record@1 or entry@1, or a group@1 at most MAX_NAV_DEPTH deep that holds entries. */
function navEntries(n: TreeNode, depth: number): boolean {
  return n.children.every((c) => isBlock(c, T.record, T.entry) || (isKind(c, T.group) && depth < MAX_NAV_DEPTH && navEntries(c, depth + 1)));
}

/** Every root child after the lead is a group@1 or section@1 holding entries. */
function checkNav(root: TreeNode): ShapeCode | null {
  const ok = root.children.every((c) => (isKind(c, T.group) || isKind(c, T.section)) && navEntries(c, 0));
  return ok ? null : "nav_shape";
}

function checkCalendar(page: Page): ShapeCode | null {
  if ((page.markup ?? []).length > 0) return "calendar_shape";
  const anchor = decodeCalendarV1(page.props ?? {}).value.anchor;
  if (anchor && (!DATE.test(anchor) || parseTime(anchor) === null)) return "calendar_shape";
  return checkTimeline(page) ? "calendar_shape" : null;
}

function checkDashboard(root: TreeNode): ShapeCode | null {
  const ok = root.children.every((c) => isKind(c, T.group) && holds(c, T.metric, T.chart, T.record, T.entry));
  return ok ? null : "dashboard_shape";
}

function checkThread(root: TreeNode): ShapeCode | null {
  const ok = root.children.every(
    (c) => isBlock(c, T.message, T.entry) || ((isKind(c, T.group) || isKind(c, T.section)) && holds(c, T.message, T.entry)),
  );
  return ok ? null : "thread_shape";
}

/** The block types a page may lead with, at the root before the body, in every lens (vocabulary 15). */
export const LEAD_TYPES: readonly string[] = [T.text, T.steps, T.presence, T.places];

/**
 * The lead of root: its first children that are blocks of a lead type,
 * skipping page forms. They come before the body in every lens and are not
 * part of its shape.
 */
export function leadOf(root: TreeNode): TreeNode[] {
  const out: TreeNode[] = [];
  for (const c of root.children) {
    if (isPageForm(c)) continue;
    if (!c.block || !LEAD_TYPES.includes(c.block.type)) break;
    out.push(c);
  }
  return out;
}

/** root without its lead. */
export function withoutLead(root: TreeNode, nodes = leadOf(root)): TreeNode {
  const lead = new Set(nodes);
  return lead.size ? { ...root, children: root.children.filter((c) => !lead.has(c)) } : root;
}

/** How the item lens draws a group (vocabulary 2, `collapsed`). */
export interface Fold {
  /** The part has a twisty. */
  foldable: boolean;
  /** Its `collapsed` prop: closed until the user opens it. */
  collapsed: boolean;
}

/**
 * Returns the fold of each of nodes, the children of one node. A labelled
 * `halyard-components.group@1` whose subtree holds no input block can fold. It has a
 * twisty when it, or another group among nodes that can fold, has
 * `collapsed` set. A group that holds an input never folds and its
 * `collapsed` is ignored, because core 6.5 lets no prop hide an input whose
 * value is sent. A group without a label is layout (core 4.6).
 */
export function partFolds(nodes: TreeNode[]): Fold[] {
  const out = nodes.map((n): Fold & { can: boolean } => {
    if (!n.markup || n.markup.kind !== T.group || !n.markup.label || holdsInput(n)) return { can: false, foldable: false, collapsed: false };
    const { collapsed, relationList } = decodeGroupV1(n.markup.props).value;
    // A collapsed sibling (such as history) should not add controls to open relation lists.
    const relation = relationList === "inline" || relationList === "list";
    return { can: !relation || collapsed, foldable: false, collapsed };
  });
  const someClosed = out.some((f) => f.can && f.collapsed);
  return out.map((f) => ({ foldable: f.can && someClosed, collapsed: f.collapsed }));
}

const holdsInput = (n: TreeNode): boolean => n.block?.type === BASELINE_INPUT || n.children.some(holdsInput);

/** Reports whether n is form markup (`halyard.form@1`). As a root child it is a page form (section 1). */
export function isPageForm(n: TreeNode): boolean {
  return n.markup?.kind === BASELINE_FORM;
}

/** Remove only page-level forms. Nested forms still count for the lens shape. */
export function withoutPageForms(root: TreeNode): TreeNode {
  return root.children.some(isPageForm) ? { ...root, children: root.children.filter((c) => !isPageForm(c)) } : root;
}

export function isTabbed(root: TreeNode): boolean {
  return root.children.length > 0 && root.children.every((c) => isKind(c, T.tab));
}

/** The flat checks read the projected page. Tree checks can reuse the validated subtree directly. */
function checkSubtree(page: Page, root: TreeNode): string {
  if (page.lens === T.calendar || page.lens === T.timeline || page.lens === T.table) {
    page = { ...page, ...flatten(root) };
  }
  return checkShape(page, root);
}

/**
 * Checks that the page has the shape its lens needs. Returns `"ok"` or the
 * first problem code. A page without a lens, or with a lens this vocabulary
 * does not define, passes. An invalid page returns the core validation code.
 */
export function checkLens(page: Page): string {
  let root: TreeNode;
  try {
    root = tree(page);
  } catch (e) {
    if (e instanceof InvalidPage) return e.code;
    throw e;
  }
  const body = withoutLead(withoutPageForms(root));
  if (isTabbed(body) && knownLens(page.lens)) {
    const filled = body.children.filter((t) => t.children.length > 0);
    if (!filled.length) return checkSubtree(page, { children: [] });
    for (const tab of filled) {
      const code = checkSubtree(page, { children: tab.children });
      if (code !== CHECK_OK) return code;
    }
    return CHECK_OK;
  }
  return body === root ? checkShape(page, root) : checkSubtree(page, body);
}

function checkShape(page: Page, root: TreeNode): string {
  const problems: Record<string, () => ShapeCode | null> = {
    [T.board]: () => checkBoard(root),
    [T.timeline]: () => checkTimeline(page),
    [T.item]: () => checkItem(page),
    [T.table]: () => checkTable(page),
    [T.nav]: () => checkNav(root),
    [T.calendar]: () => checkCalendar(page),
    [T.dashboard]: () => checkDashboard(root),
    [T.thread]: () => checkThread(root),
  };
  return problems[page.lens ?? ""]?.() ?? CHECK_OK;
}

/** The lens a client draws ("" for the outline) and, when it fell back, the shape problem. */
export interface EffectiveLens {
  lens: string;
  problem: string;
}

/**
 * Returns the canonical lens to draw: the page's lens when this vocabulary
 * defines it, `renders` reports it (default: every lens) and it passes
 * {@link checkLens}. Otherwise "" for the outline.
 */
export function effectiveLens(page: Page, renders: (name: string) => boolean = () => true): EffectiveLens {
  const lens = page.lens ?? "";
  if (!page.lens || !knownLens(lens) || !renders(lens)) return { lens: "", problem: "" };
  const code = checkLens(page);
  return code === CHECK_OK ? { lens, problem: "" } : { lens: "", problem: code };
}

/** The form a client draws a chart@1 in (vocabulary 11.3). */
export type ChartForm = "bar" | "stacked" | "pie" | "line";

/**
 * The form for a chart's `shows` and its number of series: bars to
 * compare, a line for a trend, and for parts a pie of one series or
 * stacked bars of more. An unknown value compares.
 */
export function chartForm(shows: string, series: number): ChartForm {
  if (shows === "trend") return "line";
  if (shows === "parts") return series <= 1 ? "pie" : "stacked";
  return "bar";
}
