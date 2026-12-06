import { initialValue, type Action, type Choice, type Outcome, type Resolver, type TreeNode } from "@sourcehaven/halyard";
import { html, nothing, type TemplateResult } from "lit";
import { isPageForm } from "./vocab";
import type { ViewContext } from "./view";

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
    const actions = r.markupActions(id).filter((a) => r.isFormAction(a, id));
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

/** Opens the query of form f with values, in place of the screen. */
export function applyQuery(view: ViewContext, f: PageForm, values: Record<string, unknown>): void {
  if (!f.query) return;
  const q = view.resolver.query(f.query, f.id, "", values);
  if (q.ok) view.open(q.path, "replace");
}

/** Sends the submit form action of f with values, and resolves to its outcome, or null when it was not sent. */
export async function submitForm(view: ViewContext, f: PageForm, values: Record<string, unknown>): Promise<Outcome | null> {
  if (!f.submit) return null;
  const res = view.resolver.formValues(f.id, values);
  if (!res.ok) return null;
  return view.submit(f.submit, { subject: f.id, values: res.values });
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
  return {
    root: { ...root, children: root.children.filter((c) => !isPageForm(c)) },
    forms: rest.length ? html`<div class="hyc-page-forms">${view.tree(rest)}</div>` : nothing,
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
