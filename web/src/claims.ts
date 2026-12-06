import { Resolver, type Action, type Page } from "@sourcehaven/halyard";
import { isPeriodForm, isToolbarForm, pageForms, type FormField, type PageForm } from "./forms";
import { pathOnly } from "./paths";
import { T } from "./vocab";

/** Reports whether a only reopens the page's own path with another query, such as previous and next period. */
export function isSamePageNav(a: Action, page: Page): boolean {
  return a.kind !== "submit" && !!a.to && !a.to.includes("{") && pathOnly(a.to) === pathOnly(page.path) && a.to !== page.path;
}

/** The page forms of a valid page, for claims, which get only the page. */
export function formsOf(page: Page): PageForm[] {
  const r = new Resolver(page);
  return pageForms(r, r.root);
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
 * period form (forms), one that changes only `anchor` and `view`. Other
 * same-page links, such as a drilled gantt's "All work", stay in the header.
 */
export function isPeriodStep(a: Action, page: Page, forms: readonly PageForm[] = formsOf(page)): boolean {
  if (!isSamePageNav(a, page)) return false;
  const to = queryOf(a.to!);
  if (to.has("anchor")) return true;
  if (!forms.some(isPeriodForm)) return false;
  const changed = changedParams(queryOf(page.path), to);
  return changed.size > 0 && [...changed].every((k) => PERIOD_PARAMS.has(k));
}

/**
 * Returns the ids of the page actions the lens draws itself, so the page
 * header leaves them out: the calendar's and timeline's period steps and
 * every page action of a menu. Page forms are not page actions; a lens
 * draws or leaves them through {@link splitForms}.
 */
export function claimedActions(lens: string, page: Page): Set<string> {
  const acts = (page.actions ?? []).filter((a) => a.scope.level === "page");
  switch (lens) {
    case T.calendar:
      return new Set(acts.filter((a) => isSamePageNav(a, page)).map((a) => a.id));
    case T.timeline: {
      const forms = formsOf(page);
      return new Set(acts.filter((a) => isPeriodStep(a, page, forms)).map((a) => a.id));
    }
    case T.menu:
      return new Set(acts.map((a) => a.id));
  }
  return new Set();
}

/** A toolbar input that sorts a list: its choices are fields, `-` first for descending. */
export interface SortInput {
  form: PageForm;
  input: FormField;
  /** The sortable fields. */
  fields: Set<string>;
}

/**
 * Returns the sort input of the page's toolbar forms: the first `choice`
 * input of a toolbar form whose choice values name fields (`field`
 * ascending, `-field` descending). With fields, the table's column fields,
 * a value names a field when it is one of them; the table draws the input
 * as sortable column headers. Without fields, for a lens without columns,
 * every value but the empty one must come with its other direction.
 */
export function sortInput(forms: readonly PageForm[], fields?: readonly string[]): SortInput | null {
  const want = fields ? new Set(fields) : null;
  for (const f of forms) {
    if (!isToolbarForm(f)) continue;
    for (const i of f.fields) {
      if (i.type !== "choice") continue;
      const values = i.choices.map((c) => c.value).filter((v) => v !== "");
      const named = new Set(values.map((v) => v.replace(/^-/, "")).filter((v) => (want ? want.has(v) : true)));
      if (!want && !values.every((v) => values.includes(v.startsWith("-") ? v.slice(1) : `-${v}`))) continue;
      if (named.size > 0) return { form: f, input: i, fields: named };
    }
  }
  return null;
}
