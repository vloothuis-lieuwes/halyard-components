import type { Action } from "@sourcehaven/halyard";
import { html, LitElement, type TemplateResult } from "lit";
import { defineOnce } from "./draw";
import { markdown, type MarkdownMarks, type Ticks } from "./markdown";
import type { ViewContext } from "./view";

/** One task item of a Markdown source (vocabulary 12.1). */
export interface Task {
  /** The 0-based number of the source line. */
  line: number;
  /** Whether the box holds x or X. */
  done: boolean;
  /** The rest of the line after the box, without leading and trailing spaces and tabs. */
  text: string;
}

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= "0" && c <= "9";
const isBlank = (c: string | undefined): boolean => c === " " || c === "\t";

/** The rest of a line: without leading spaces and tabs, then any number of `>` each followed by spaces and tabs. */
function rest(line: string): string {
  let i = 0;
  for (;;) {
    while (isBlank(line[i])) i++;
    if (line[i] !== ">") return line.slice(i);
    i++;
  }
}

/** The task item of the rest of a line, or null (vocabulary 12.1, rule 4). */
function taskOf(r: string): { done: boolean; text: string } | null {
  let i = 0;
  if (r[0] === "-" || r[0] === "*" || r[0] === "+") i = 1;
  else {
    while (i < 10 && isDigit(r[i])) i++;
    if (i === 0 || i > 9 || (r[i] !== "." && r[i] !== ")")) return null;
    i++;
  }
  const ws = i;
  while (isBlank(r[i])) i++;
  if (i === ws || r[i] !== "[" || r[i + 2] !== "]") return null;
  const s = r[i + 1];
  if (s !== " " && s !== "x" && s !== "X") return null;
  if (!isBlank(r[i + 3])) return null;
  return { done: s !== " ", text: r.slice(i + 4).replace(/^[ \t]+|[ \t]+$/g, "") };
}

/**
 * Returns the task items of a Markdown source in line order, as
 * vocabulary 12.1 counts them: item i has index i. Lines end at `\r\n`,
 * `\r` or `\n`. Linear in the length of source.
 */
export function tasks(source: string): Task[] {
  const out: Task[] = [];
  let fenced = false;
  source.split(/\r\n|\r|\n/).forEach((line, n) => {
    const r = rest(line);
    if (r.startsWith("```") || r.startsWith("~~~")) fenced = !fenced;
    else if (!fenced) {
      const t = taskOf(r);
      if (t) out.push({ line: n, ...t });
    }
  });
  return out;
}

/**
 * Returns the tick of a block among its applicable block actions
 * (vocabulary 5.3): the first action of kind submit at block level whose
 * `props.tick` is true and that has no confirm question; or null.
 */
export function tickOf(actions: readonly Action[]): Action | null {
  return actions.find((a) => a.kind === "submit" && a.scope.level === "block" && a.props?.["tick"] === true && !a.confirm) ?? null;
}

/**
 * `<hyc-tick-text>`: the Markdown of a `text@1` block whose task boxes are
 * controls (vocabulary 5.3). A click sends the tick with `values.task`,
 * `values.done` and `values.text`. The box shows its new state at once and
 * keeps it until the outcome; on `stored` until the source changes, on any
 * other outcome it shows the source's state again.
 */
export class HycTickText extends LitElement {
  static override properties = {
    view: { attribute: false },
    action: { attribute: false },
    subject: { attribute: false },
    source: { attribute: false },
    marks: { attribute: false },
  };
  declare view: ViewContext | null;
  declare action: Action | null;
  /** The block id. */
  declare subject: string;
  declare source: string;
  /** The marks to draw on the source (vocabulary 12.2), if any. */
  declare marks: MarkdownMarks | undefined;
  /** The state shown per task index, with the source it was ticked against. */
  private shown = new Map<number, { done: boolean; source: string }>();
  private memo: { source: string; byLine: Map<number, { index: number; text: string; done: boolean }> } | null = null;

  constructor() {
    super();
    this.view = null;
    this.action = null;
    this.subject = "";
    this.source = "";
    this.marks = undefined;
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.style.display = "contents";
  }

  /** The task items by source line, worked out once per source. */
  private byLine(): Map<number, { index: number; text: string; done: boolean }> {
    if (this.memo?.source !== this.source) {
      const m = new Map<number, { index: number; text: string; done: boolean }>();
      tasks(this.source).forEach((t, index) => m.set(t.line, { index, text: t.text, done: t.done }));
      this.memo = { source: this.source, byLine: m };
    }
    return this.memo.byLine;
  }

  /** Sends the tick of task index with its new state. */
  async tick(index: number, done: boolean, text: string): Promise<void> {
    const view = this.view;
    const a = this.action;
    if (!view || !a) return;
    const source = this.source;
    this.shown.set(index, { done, source });
    this.requestUpdate();
    const out = await view.submit(a, { subject: this.subject, values: { task: String(index), done: String(done), text } });
    const now = this.shown.get(index);
    // A later click on the same box owns the state now.
    if (now?.done !== done || now.source !== source) return;
    if (out?.outcome !== "stored") {
      this.shown.delete(index);
      this.requestUpdate();
    }
  }

  protected override render(): TemplateResult {
    const view = this.view;
    if (!view) return html``;
    const byLine = this.byLine();
    // A state ticked against another source no longer applies.
    for (const [i, s] of this.shown) if (s.source !== this.source) this.shown.delete(i);
    const ticks: Ticks = {
      box: (line) => {
        const t = byLine.get(line);
        if (!t) return null;
        const s = this.shown.get(t.index);
        return s ? { ...t, done: s.done } : t;
      },
      tick: (index, done, text) => void this.tick(index, done, text),
    };
    return markdown(view, this.source, ticks, this.marks);
  }
}
defineOnce("hyc-tick-text", HycTickText);
