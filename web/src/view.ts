import { selectKey, tree, type Action, type Block, type Markup, type Outcome, type Page, type Performance, type Problem, type Resolver, type TreeNode } from "@sourcehaven/halyard";
import { itemName } from "./names";
import type { FileTransport, Host, OpenMode, View } from "@sourcehaven/halyard/lit";
import type { TemplateResult } from "lit";
import type { MarkdownHost } from "./markdown";

/** Lookups over one resolved page. */
export class PageIndex {
  readonly blocks = new Map<string, Block>();
  readonly markup = new Map<string, Markup>();
  readonly parent = new Map<string, string>();

  constructor(readonly root: TreeNode) {
    const stack: { node: TreeNode; parent: string }[] = [{ node: root, parent: "" }];
    while (stack.length) {
      const { node, parent } = stack.pop()!;
      for (const c of node.children) {
        const id = c.block?.id ?? c.markup?.id ?? "";
        this.parent.set(id, parent);
        if (c.block) this.blocks.set(id, c.block);
        if (c.markup) {
          this.markup.set(id, c.markup);
          stack.push({ node: c, parent: id });
        }
      }
    }
  }

  /** Returns the label of a block or markup entry, or the neutral word; never its id (core 3). */
  title(id: string): string {
    return itemName(this.blocks.get(id) ?? this.markup.get(id));
  }

  /** Returns the markup ids enclosing id, innermost first. */
  ancestors(id: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (let p = this.parent.get(id) ?? ""; p && !seen.has(p); p = this.parent.get(p) ?? "") {
      seen.add(p);
      out.push(p);
    }
    return out;
  }

  /** Returns the blocks in a node's subtree, in order. */
  static blocksIn(n: TreeNode): Block[] {
    const out: Block[] = [];
    const stack = [...n.children].reverse();
    while (stack.length) {
      const c = stack.pop()!;
      if (c.block) out.push(c.block);
      else for (let i = c.children.length - 1; i >= 0; i--) stack.push(c.children[i]!);
    }
    return out;
  }
}

const indexes = new WeakMap<Page, PageIndex>();

/**
 * What the renderers of one page share: the page, its resolver and index,
 * problems, the selection, pending state, the bulk choice, and the ways to
 * run actions and follow links. It wraps the renderer host of the web
 * client, so renderers never see the client, the session or the token.
 */
export class ViewContext implements MarkdownHost {
  constructor(readonly host: Host) {}

  /** The resolver of the shown page. Renderers only run for valid pages, so it is always there. */
  get resolver(): Resolver {
    const r = this.host.resolver();
    if (!r) throw new Error("halyard-components: renderer used without a valid page");
    return r;
  }

  get page(): Page {
    return this.resolver.page;
  }

  /** Lookups over the page, built once per page. */
  get index(): PageIndex {
    const page = this.page;
    let idx = indexes.get(page);
    if (!idx) {
      idx = new PageIndex(this.resolver.root ?? tree(page));
      indexes.set(page, idx);
    }
    return idx;
  }

  get problems(): Problem[] {
    return this.host.problems();
  }

  get selected(): string {
    return this.host.selection();
  }

  select(id: string): void {
    if (this.host.selection() !== id) this.host.select(id);
  }

  /** Whether a submit for subject ("" is the page) waits for its outcome. */
  busy(subject = ""): boolean {
    return this.host.busy(subject);
  }

  /** Whether a submit of the action waits for its outcome. */
  running(actionId: string): boolean {
    return this.host.running(actionId);
  }

  get chosen(): readonly string[] {
    return this.host.chosen();
  }

  choose(id: string, on: boolean): void {
    this.host.choose(id, on);
  }

  get manyActions(): Action[] {
    return this.host.manyActions();
  }

  /** The group key of block id, or null when it is not selectable: no bulk action applies (spec 6.8). */
  selectKey(id: string): string | null {
    return selectKey(this.resolver, id);
  }

  /** The group key the selection holds, or null when nothing is chosen. */
  get chosenKey(): string | null {
    const first = this.chosen[0];
    return first === undefined ? null : this.selectKey(first);
  }

  /** Whether block id may join the selection: it is selectable and has the selection's key. */
  fits(id: string): boolean {
    const k = this.selectKey(id);
    if (k === null) return false;
    const held = this.chosenKey;
    return held === null || held === k;
  }

  /** The block a plain click on a checkbox last chose, where a shift-click range starts. */
  anchor = "";

  /**
   * Chooses or unchooses id from a checkbox. With shift and an anchor in
   * order, it chooses the blocks between them too, but only those that fit
   * the selection's key (spec 6.8).
   */
  chooseFrom(id: string, on: boolean, shift: boolean, order: readonly string[]): void {
    const a = order.indexOf(this.anchor);
    const b = order.indexOf(id);
    if (on && shift && a >= 0 && b >= 0) {
      const key = this.chosenKey ?? this.selectKey(this.anchor) ?? this.selectKey(id);
      for (const x of order.slice(Math.min(a, b), Math.max(a, b) + 1))
        if (!this.chosen.includes(x) && this.selectKey(x) === key) this.choose(x, true);
    } else {
      this.choose(id, on);
    }
    this.anchor = id;
  }

  /**
   * Runs an action: with values already known (a drag that computed its
   * span), it submits them; otherwise the client opens it, asks for its
   * form or target, or submits it.
   */
  run(action: Action, perf: Performance = {}): void {
    if (action.kind === "submit" && perf.values) {
      void this.host.submit(action, perf);
      return;
    }
    this.host.perform(action, perf.subject, {
      ...(perf.field ? { field: perf.field } : {}),
      ...(perf.target ? { target: perf.target } : {}),
    });
  }

  /** Submits an action and resolves to its outcome, or null when it could not be sent. */
  submit(action: Action, perf: Performance): Promise<Outcome | null> {
    return this.host.submit(action, perf);
  }

  open(path: string, mode: OpenMode = "drill"): void {
    this.host.open(path, mode);
  }

  /** Opens the path of query form action on form with values, as the client opens a query form (core 6.5.1). */
  openQuery(action: Action, form: string, values: Record<string, unknown>): void {
    this.host.openQuery(action, form, values);
  }

  href(path: string): string | null {
    return this.host.href(path);
  }

  /** A real link to a page path. */
  link(path: string, content: View, mode?: OpenMode, cls?: string): View {
    return this.host.link(path, content, mode, cls);
  }

  /** The URL a navigation action leads to from subject, or null. */
  actionHref(action: Action, subject: string): string | null {
    return this.host.actionHref(action, subject);
  }

  /** The path of the current screen, for active menu entries. */
  get current(): string {
    return this.host.current();
  }

  get files(): FileTransport | null {
    return this.host.files();
  }

  asset(path: string): string | null {
    return this.host.asset(path);
  }

  /** The row the core client draws for a block, for a lens that falls back. */
  row(block: Block): View {
    return this.host.row(block);
  }

  update(): void {
    this.host.update();
  }

  /** Blocks and markup as the core list layout draws them, forms included. */
  tree(nodes: TreeNode[]): View {
    return this.host.tree(nodes);
  }
}

const views = new WeakMap<Host, ViewContext>();

/** The view context of a renderer host, one per host. */
export function viewOf(host: Host): ViewContext {
  let v = views.get(host);
  if (!v) {
    v = new ViewContext(host);
    views.set(host, v);
  }
  return v;
}

/** Reports whether an action only navigates. */
export function isNavigation(a: Action): boolean {
  return a.kind !== "submit" && !!a.to;
}

/** Returns the first navigation-only action among actions. */
export function firstNavigation(actions: Action[]): Action | undefined {
  return actions.find(isNavigation);
}

/** Returns the gesture kind of an action, or "". */
export function gestureOf(a: Action): string {
  return a.scope.level === "gesture" ? (a.scope.gesture ?? "") : "";
}

/** Returns the problems about subject, or about field of subject when field is set. */
export function problemsAbout(problems: Problem[], subject: string, field?: string): Problem[] {
  return problems.filter((p) => {
    if (p.subject !== subject) return false;
    const onField = p.path?.startsWith("/fields/") ? p.path.slice(8) : "";
    return field === undefined ? onField === "" : onField === field;
  });
}

/** A renderer part: a Lit template, or nothing. */
export type Part = TemplateResult | View;

/** Whether a is a drop action that copies: the dropped block stays (vocabulary 3, Copy on drop). */
export function keeps(a: Action): boolean {
  return gestureOf(a) === "drop" && a.props?.["keep"] === true;
}
