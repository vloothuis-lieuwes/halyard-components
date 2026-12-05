import { isQueryForm, type Action, type Input, type Page } from "@sourcehaven/halyard";
import { pathOnly } from "./paths";
import { T } from "./vocab";

/** Reports whether a is a query form with both `view` and `anchor` inputs: the period control of a calendar. */
export function isPeriodForm(a: Action): boolean {
  const names = new Set((a.form ?? []).map((i) => i.name));
  return isQueryForm(a) && names.has("view") && names.has("anchor");
}

/** Reports whether a only reopens the page's own path with another query, such as previous and next period. */
export function isSamePageNav(a: Action, page: Page): boolean {
  return a.kind !== "submit" && !!a.to && !(a.form?.length) && !a.to.includes("{") && pathOnly(a.to) === pathOnly(page.path) && a.to !== page.path;
}

/** The query params a period step may change. */
const PERIOD_PARAMS: ReadonlySet<string> = new Set(["anchor", "view"]);

function queryOf(path: string): URLSearchParams {
  const i = path.indexOf("?");
  return new URLSearchParams(i < 0 ? "" : path.slice(i + 1).split("#")[0]);
}

/** Returns the names of the query params whose values differ between a and b. */
function changedParams(a: URLSearchParams, b: URLSearchParams): Set<string> {
  const out = new Set<string>();
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const x = a.getAll(k);
    const y = b.getAll(k);
    if (x.length !== y.length || x.some((v, i) => v !== y[i])) out.add(k);
  }
  return out;
}

/**
 * Reports whether a is a period step of a timeline or calendar: a same-page
 * link whose target carries an `anchor` query param, or, when the page has a
 * period form, one that changes only `anchor` and `view`. Other same-page
 * links, such as a drilled gantt's "All work", stay in the header.
 */
export function isPeriodStep(a: Action, page: Page): boolean {
  if (!isSamePageNav(a, page)) return false;
  const to = queryOf(a.to!);
  if (to.has("anchor")) return true;
  if (!(page.actions ?? []).some((x) => x.scope.level === "page" && isPeriodForm(x))) return false;
  const changed = changedParams(queryOf(page.path), to);
  return changed.size > 0 && [...changed].every((k) => PERIOD_PARAMS.has(k));
}

/** The input types the table toolbar draws. A query form with any other input is left to the client's filter bar. */
const TOOLBAR_INPUTS: ReadonlySet<string> = new Set(["text", "choice", "multichoice", "date", "number", "boolean"]);

/** Reports whether a is a page query form the table toolbar draws: not a calendar period form, and only inputs it knows. */
export function isToolbarForm(a: Action): boolean {
  return a.scope.level === "page" && isQueryForm(a) && !isPeriodForm(a) && (a.form ?? []).every((i) => TOOLBAR_INPUTS.has(i.type));
}

/** Reports whether a is a calendar's source toggles: a query form with one multichoice input, drawn as chips. */
export function isSourceForm(a: Action): boolean {
  const f = a.form ?? [];
  return isQueryForm(a) && f.length === 1 && f[0]!.type === "multichoice";
}

/** Reports whether a is drawn as a thread's composer: a main submit with one longtext input (vocabulary 5). */
export function isComposer(a: Action): boolean {
  const f = a.form ?? [];
  return a.kind === "submit" && a.weight === "main" && f.length === 1 && f[0]!.type === "longtext";
}

/** Reports whether a is a table's quick add: a submit with one text input, drawn as the "+ Add" row. */
export function isQuickAdd(a: Action): boolean {
  const f = a.form ?? [];
  return a.kind === "submit" && f.length === 1 && f[0]!.type === "text";
}

/**
 * Returns the ids of the page actions the lens draws itself, so the page
 * header leaves them out: the calendar's period controls, the thread's
 * composer, every page action of a menu, a table's quick add and the
 * query forms its toolbar draws, and a calendar's source toggles.
 */
export function claimedActions(lens: string, page: Page): Set<string> {
  const acts = (page.actions ?? []).filter((a) => a.scope.level === "page");
  switch (lens) {
    case T.calendar:
      return new Set(acts.filter((a) => isPeriodForm(a) || isSourceForm(a) || isSamePageNav(a, page)).map((a) => a.id));
    case T.timeline:
      return new Set(acts.filter((a) => isPeriodForm(a) || isPeriodStep(a, page)).map((a) => a.id));
    case T.thread: {
      const c = acts.find(isComposer);
      return new Set(c ? [c.id] : []);
    }
    case T.menu:
      return new Set(acts.map((a) => a.id));
    case T.table: {
      const q = acts.find(isQuickAdd);
      return new Set([...(q ? [q.id] : []), ...acts.filter(isToolbarForm).map((a) => a.id)]);
    }
  }
  return new Set();
}

/** A query form input that sorts a table: its choices are column fields, `-` first for descending. */
export interface SortInput {
  action: Action;
  input: Input;
  /** The sortable fields. */
  fields: Set<string>;
}

/**
 * Returns the sort input of a table page, if a page query form has a choice
 * input whose choice values name columns (`field` ascending, `-field`
 * descending). The table draws it as sortable column headers, so the
 * filter bar leaves it out. fields are the table's column fields.
 */
export function sortInput(page: Page, fields: readonly string[]): SortInput | null {
  const want = new Set(fields);
  for (const a of page.actions ?? []) {
    if (a.scope.level !== "page" || !isQueryForm(a)) continue;
    for (const i of a.form ?? []) {
      if (i.type !== "choice") continue;
      const named = new Set((i.choices ?? []).map((c) => c.value.replace(/^-/, "")).filter((v) => want.has(v)));
      if (named.size > 0) return { action: a, input: i, fields: named };
    }
  }
  return null;
}
