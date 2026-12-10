import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Action, Markup, Page } from "@sourcehaven/halyard";

/** One vocabulary fixture: a page with its expected outline and lens check. */
export interface Fixture {
  file: string;
  name: string;
  page: Page;
  outline: string;
  check: string;
}

const dir = join(import.meta.dirname, "..", "..", "fixtures");

/** Loads every fixture in `../fixtures` and its gallery app fixtures in `widgets/`, named `widgets/<file>`. */
export function loadFixtures(): Fixture[] {
  const files = (sub: string): string[] =>
    readdirSync(join(dir, sub))
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => (sub ? `${sub}/${f}` : f));
  return [...files(""), ...files("widgets")].map((file) => ({ file, ...(JSON.parse(readFileSync(join(dir, file), "utf8")) as Omit<Fixture, "file">) }));
}

/** Returns a fresh copy of the named fixture's page. */
export function fixturePage(file: string): Page {
  const f = loadFixtures().find((x) => x.file === file);
  if (!f) throw new Error(`no fixture ${file}`);
  return structuredClone(f.page);
}

/** One input of {@link addForm}: the props of a `halyard.input@1` block, with its label. */
export interface TestInput {
  name: string;
  label: string;
  input?: string;
  value?: string;
  values?: string[];
  required?: boolean;
  choices?: { value: string; label: string }[];
}

/**
 * Adds a page form to page (vocabulary 1): input blocks, form markup over
 * them at the root, and its form action. The form goes first, or last with
 * end. Returns the form id; its input blocks are `in:<form>:<name>`.
 */
export function addForm(page: Page, id: string, label: string, action: Omit<Action, "scope">, inputs: TestInput[], end = false): string {
  const form = `form:${id}`;
  const blocks = inputs.map(({ label: l, ...props }) => ({ id: `in:${id}:${props.name}`, type: "halyard.input@1", label: l, props }));
  page.blocks = end ? [...page.blocks, ...blocks] : [...blocks, ...page.blocks];
  const m: Markup = { id: form, kind: "halyard.form@1", label, start: blocks[0]!.id, end: blocks.at(-1)!.id };
  page.markup = end ? [...(page.markup ?? []), m] : [m, ...(page.markup ?? [])];
  page.actions = [...(page.actions ?? []), { ...action, form, scope: { level: "markup", target: form } } as Action];
  return form;
}

/** Sets the initial value of input name of a form added by {@link addForm}. */
export function setInput(page: Page, form: string, name: string, value: string | string[]): void {
  const b = page.blocks.find((x) => x.id === `in:${form.replace(/^form:/, "")}:${name}`)!;
  const props = b.props as Record<string, unknown>;
  if (Array.isArray(value)) props["values"] = value;
  else props["value"] = value;
}
