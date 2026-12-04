import { canonical, type Block, type Input } from "@sourcehaven/halyard";
import type { Renderers, View } from "@sourcehaven/halyard/lit";
import { LitElement, nothing } from "lit";
import { decorations } from "./decor";
import { blockCard, decorBox, unsupportedBlock, type CardOptions } from "./ui";
import type { Part, ViewContext } from "./view";
import { blockProps, T } from "./vocab";





/** The initial value of an input, as a form starts with it. */
export function initialValue(i: Input): unknown {
  if (i.type === "boolean") return i.value === true || i.value === "true";
  if (i.type === "multichoice") return Array.isArray(i.value) ? i.value.map(String) : [];
  if (i.type === "number") return typeof i.value === "number" ? i.value : i.value === undefined || i.value === "" ? "" : Number(i.value);
  return i.value === undefined || i.value === null ? "" : String(i.value);
}


/** Where the pointer is on an element: the upper half means "before it". */
export function upperHalf(e: DragEvent, el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return e.clientY < r.top + r.height / 2;
}

/** Reports whether an action has a `before` input: a drop that orders by hand. */
export function ordered(a: { form?: Input[] }): boolean {
  return (a.form ?? []).some((i) => i.name === "before");
}
