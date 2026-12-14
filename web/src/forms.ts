import { BASELINE_INPUT, initialValue, type Action, type Choice, type Outcome, type Resolver, type TreeNode } from "@sourcehaven/halyard";
import { html, nothing, type TemplateResult } from "lit";
import { isImplied, isPageForm, T } from "./vocab";
import { PageIndex, type ViewContext } from "./view";

/** One input of a page form, as a lens draws it in its own controls. */
export interface FormField {
  name: string;
  label: string;
  /** The input type (core 6.5). */
  type: string;
  choices: Choice[];
  /** The initial value: a list for `multichoice`, a boolean for `boolean`, else a string. */
  value: unknown;
}

/** A page form (vocabulary 1): a root child of kind `halyard.form@1` that offers form actions. */
export interface PageForm {
  id: string;
  /** The form's label (core 6.5: never empty on a form that offers actions). */
  label: string;
  node: TreeNode;
  fields: FormField[];
  /** Its first `open` form action: a query form (core 6.5.1). */
  query?: Action;
  /** Its first `submit` form action. */
  submit?: Action;
}

/**
 * Returns the page forms of root that offer form actions, in page order.
 * A form without form actions is left to the core client, which draws it
 * read-only.
 */
export function pageForms(r: Resolver, root: TreeNode): PageForm[] {
  const out: PageForm[] = [];
  for (const node of root.children) {
    if (!isPageForm(node)) continue;
    const id = node.markup!.id;
    const inputs = r.formInputs(id);
    if (!inputs) continue;
    const actions = r.formActions(id);
    const fields = inputs.map((i) => ({
      name: i.props.name,
      label: i.block.label || i.props.name,
      type: i.props.input || "text",
      choices: i.props.choices ?? [],
      value: initialValue(i.props) ?? (i.props.input === "multichoice" ? [] : ""),
    }));
    const query = actions.find((a) => a.kind === "open");
    const submit = actions.find((a) => a.kind === "submit");
    out.push({ id, label: node.markup!.label ?? "", node, fields, ...(query ? { query } : {}), ...(submit ? { submit } : {}) });
  }
  return out;
}

/** The input types the toolbar draws. A query form with any other input is drawn by the core client. */
const TOOLBAR_INPUTS: ReadonlySet<string> = new Set(["text", "choice", "multichoice", "date", "number", "boolean"]);

/** Reports whether f is the period control of a calendar or timeline: a query form with `view` and `anchor` inputs. */
export function isPeriodForm(f: PageForm): boolean {
  const names = new Set(f.fields.map((i) => i.name));
  return !!f.query && names.has("view") && names.has("anchor");
}

/** Reports whether f is a query form the toolbar draws (table, board, timeline): not a period form, and only inputs it knows. */
export function isToolbarForm(f: PageForm): boolean {
  return !!f.query && !isPeriodForm(f) && f.fields.every((i) => TOOLBAR_INPUTS.has(i.type));
}

/** Reports whether f is a calendar's source toggles: a query form with one multichoice input. */
export function isSourceForm(f: PageForm): boolean {
  return !!f.query && f.fields.length === 1 && f.fields[0]!.type === "multichoice";
}

/** Reports whether f is a thread's composer: a `main` submit form action and one longtext input. */
export function isComposer(f: PageForm): boolean {
  return f.submit?.weight === "main" && f.fields.length === 1 && f.fields[0]!.type === "longtext";
}

/** Reports whether f is a table's quick add: a submit form with one text input. */
export function isQuickAdd(f: PageForm): boolean {
  return !!f.submit && f.fields.length === 1 && f.fields[0]!.type === "text";
}

/** The page forms a board draws in its own controls (vocabulary 5.1). */
export interface LaneForms {
  /** The quick add of each lane, by lane id. */
  byLane: Map<string, PageForm>;
  /** The add-column form, or null. */
  addColumn: PageForm | null;
}

/**
 * Returns the lane forms of a board: each quick add (a one-text-input
 * submit form whose submit action has `props.lane` naming a lane in lanes)
 * and the add-column form (`props.lane` the empty string). The first form
 * for a lane, and the first add-column form, count. lane is compared as an
 * exact id only.
 */
export function laneForms(forms: readonly PageForm[], lanes: ReadonlySet<string>): LaneForms {
  const out: LaneForms = { byLane: new Map(), addColumn: null };
  for (const f of forms) {
    if (!isQuickAdd(f)) continue;
    const lane = f.submit!.props?.["lane"];
    if (typeof lane !== "string") continue;
    if (lane === "") out.addColumn ??= f;
    else if (lanes.has(lane) && !out.byLane.has(lane)) out.byLane.set(lane, f);
  }
  return out;
}

/** Reports whether form f is one of lf's forms. */
export function isLaneForm(lf: LaneForms, f: PageForm): boolean {
  return lf.addColumn?.id === f.id || [...lf.byLane.values()].some((x) => x.id === f.id);
}

/**
 * Opens the query of form f with values, as a query form the user filled
 * in (core 6.5.1). The client resolves the path, so the same page updates
 * in place, also in a region (core 10.2.3).
 */
export function applyQuery(view: ViewContext, f: PageForm, values: Record<string, unknown>): void {
  if (f.query) view.openQuery(f.query, f.id, values);
}

/** Sends the submit form action of f with values, and resolves to its outcome, or null when it was not sent. */
export async function submitForm(view: ViewContext, f: PageForm, values: Record<string, unknown>): Promise<Outcome | null> {
  if (!f.submit) return null;
  const res = view.resolver.formValues(f.id, values);
  if (!res.ok) return null;
  return view.submit(f.submit, { subject: f.id, values: res.values });
}

/**
 * Whether form n draws no label because implied@1 says it is clear
 * (vocabulary 8.4). An input with the form's label shows none of its own
 * (core 6.5), so then the form draws it.
 */
export function impliedForm(n: TreeNode): boolean {
  const label = n.markup?.label?.trim() ?? "";
  return isImplied(n.markup?.decor) && !PageIndex.blocksIn(n).some((b) => b.type === BASELINE_INPUT && (b.label ?? "").trim() === label);
}

/**
 * Splits root for a lens: the tree without its page forms, and the page
 * forms the lens does not draw itself (claimed), drawn as the core client
 * draws a form, above the lens (vocabulary 1).
 */
export function splitForms(view: ViewContext, root: TreeNode, claimed: (f: PageForm) => boolean): { root: TreeNode; forms: TemplateResult | typeof nothing } {
  if (!root.children.some(isPageForm)) return { root, forms: nothing };
  const drawn = new Set(pageForms(view.resolver, root).filter(claimed).map((f) => f.id));
  const rest = root.children.filter((c) => isPageForm(c) && !drawn.has(c.markup!.id));
  const item = view.page.lens === T.item;
  return {
    root: { ...root, children: root.children.filter((c) => !isPageForm(c)) },
    forms: rest.length ? html`<div class="hyc-page-forms">${rest.map((n) => (item && impliedForm(n) ? html`<div class="hyc-form-implied">${view.tree([n])}</div>` : view.tree([n])))}</div>` : nothing,
  };
}

/**
 * The text of form f as the outline gives it (core 13): the form label,
 * then each input's label with its value. A lens that draws the form in its
 * own controls puts it in a visually hidden caption, so the outline's text
 * stays on the screen.
 */
export function formCaption(f: PageForm): string {
  const value = (i: FormField): string => (Array.isArray(i.value) ? i.value.join(", ") : i.value === true ? "true" : i.value === false ? "" : String(i.value ?? ""));
  return [f.label, ...f.fields.map((i) => (value(i) ? `${i.label}: ${value(i)}` : i.label))].join(". ");
}
