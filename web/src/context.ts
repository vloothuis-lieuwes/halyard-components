import {
  nameOf,
  type Action,
  type Block,
  type Choice,
  type Input,
  type Markup,
  type Page,
  type Performance,
  type Problem,
  type Resolver,
  type SessionClient,
  type Shell,
  type TreeNode,
} from "@sourcehaven/halyard";
import { inject, type ComputedRef, type InjectionKey, type Ref } from "vue";
import { blockPeriod, blockProps } from "./vocab";

/** What `HalyardApp` needs from a client: a session client that also serves the shell. `HalyardClient` fits. */
export interface AppClient extends SessionClient {
  shell(signal?: AbortSignal): Promise<Shell>;
}

/** State of the live stream in `HalyardApp`, as its `PageSession` reports it. */
export type { StreamState } from "@sourcehaven/halyard";

/** Name of the synthetic form input that asks for the drop target of a drop twin. */
export const TARGET_INPUT = "halyard:target";

/** A form the user is asked to fill before an action runs. */
export interface FormRequest {
  action: Action;
  perf: Performance;
  inputs: Input[];
}

/** Shared state and operations that lenses use. {@link PageView} provides it. */
export interface ViewContext {
  page: ComputedRef<Page>;
  resolver: ComputedRef<Resolver>;
  index: ComputedRef<PageIndex>;
  problems: ComputedRef<Problem[]>;
  selected: Ref<string>;
  pending: ComputedRef<boolean>;
  busy: Ref<string[]>;
  form: Ref<FormRequest | null>;
  /** Ids of the actions whose submit has no outcome yet. */
  running: Ref<string[]>;
  /** Block ids chosen in selection mode, for actions with `many` (design 4). */
  chosen: Ref<string[]>;
  /** The actions that take several subjects, or none: the page offers selection mode when there are some. */
  manyActions: ComputedRef<Action[]>;
  run(action: Action, perf?: Performance): void;
  submit(action: Action, perf: Performance): Promise<unknown>;
  /** Opens a path as navigation from this page. */
  open(path: string): void;
  /** Returns the href of a path for a real link, or undefined. */
  href(path: string): string | undefined;
}

/** Returns the first navigation-only action of a block among actions, without a form. */
export function firstNavigation(actions: Action[]): Action | undefined {
  return actions.find((a) => isNavigation(a) && !(a.form?.length));
}

/** Injection key of the {@link ViewContext}. */
export const viewKey: InjectionKey<ViewContext> = Symbol("halyard-view");

/** Returns the {@link ViewContext}. Throws outside a {@link PageView}. */
export function useView(): ViewContext {
  const v = inject(viewKey, null);
  if (!v) throw new Error("halyard-components: lens used outside PageView");
  return v;
}

/** Lookups over one resolved page. */
export class PageIndex {
  readonly blocks = new Map<string, Block>();
  readonly markup = new Map<string, Markup>();
  readonly parent = new Map<string, string>();

  constructor(readonly root: TreeNode) {
    const walk = (n: TreeNode, parent: string): void => {
      for (const c of n.children) {
        const id = c.block?.id ?? c.markup?.id ?? "";
        this.parent.set(id, parent);
        if (c.block) this.blocks.set(id, c.block);
        if (c.markup) {
          this.markup.set(id, c.markup);
          walk(c, id);
        }
      }
    };
    walk(root, "");
  }

  /** Returns the label of a block or markup entry, or its id. */
  title(id: string): string {
    const x = this.blocks.get(id) ?? this.markup.get(id);
    return x ? nameOf(x) : id;
  }

  /** Returns the markup ids enclosing id, innermost first. */
  ancestors(id: string): string[] {
    const out: string[] = [];
    for (let p = this.parent.get(id) ?? ""; p; p = this.parent.get(p) ?? "") out.push(p);
    return out;
  }

  /** Returns the blocks in a node's subtree, in order. */
  static blocksIn(n: TreeNode): Block[] {
    return n.children.flatMap((c) => (c.block ? [c.block] : PageIndex.blocksIn(c)));
  }
}

/** Reports whether an action only navigates. */
export function isNavigation(a: Action): boolean {
  return !a.submit && !!a.to;
}

/** Returns the gesture kind of an action, or "". */
export function gestureOf(a: Action): string {
  return a.scope.level === "gesture" ? (a.scope.gesture ?? "") : "";
}

/** Returns the inputs to ask for before running action with perf, or null when none are needed. */
export function formFor(action: Action, perf: Performance, view: Pick<ViewContext, "resolver" | "index" | "page">): Input[] | null {
  const inputs: Input[] = (action.form ?? []).map((i) => ({ ...i }));
  const gesture = gestureOf(action);
  const subject = perf.subject ?? "";
  if (gesture === "drop" && !perf.target) {
    const ids = view.resolver.value.dropTargets(action.id, subject);
    const choices: Choice[] = ids.map((id) => ({ value: id, label: view.index.value.title(id) }));
    inputs.unshift({ name: TARGET_INPUT, label: "Move to", type: "choice", required: true, choices, value: choices[0]?.value ?? "" });
    return inputs;
  }
  if (gesture === "drag" && !perf.values) {
    const b = view.index.value.blocks.get(subject);
    const span = b ? blockPeriod(b) : null;
    for (const i of inputs) if (i.value === undefined && span && (i.name === "start" || i.name === "end")) i.value = span[i.name];
    return inputs;
  }
  if (perf.values || inputs.length === 0) return null;
  if (perf.field) {
    const b = view.index.value.blocks.get(subject);
    const current = b ? blockProps(b).fields.find((f) => f.field === perf.field)?.value : undefined;
    for (const i of inputs) if (i.name === "value" && i.value === undefined && current !== undefined) i.value = current;
  }
  return inputs;
}

/** Returns the initial value of an input as the form holds it. */
export function initialValue(i: Input): unknown {
  if (i.type === "boolean") return i.value === true || i.value === "true";
  if (i.type === "multichoice") return Array.isArray(i.value) ? i.value.map(String) : [];
  if (i.type === "number") return typeof i.value === "number" ? i.value : i.value === undefined || i.value === "" ? "" : Number(i.value);
  return i.value === undefined || i.value === null ? "" : String(i.value);
}

/** Reports whether an input's value counts as filled. */
export function filled(i: Input, v: unknown): boolean {
  if (i.type === "boolean") return true;
  if (Array.isArray(v)) return v.length > 0;
  return v !== undefined && v !== null && String(v).trim() !== "";
}

/** Returns the problems about subject, or about field of subject when field is set. */
export function problemsAbout(problems: Problem[], subject: string, field?: string): Problem[] {
  return problems.filter((p) => {
    if (p.subject !== subject) return false;
    const onField = p.path?.startsWith("/fields/") ? p.path.slice(8) : "";
    return field === undefined ? onField === "" : onField === field;
  });
}

/** The title of the dashboard tile a block sits in, so a block can leave out a label that repeats it. */
export const tileTitleKey: InjectionKey<string> = Symbol("halyard-tile-title");

/** A CSS selector of the element an app shell keeps for the side page's footer section, outside the scrolling sidebar. */
export const sideFooterKey: InjectionKey<string> = Symbol("halyard-side-footer");
