import type { Action } from "@sourcehaven/halyard";
import type { FormField } from "./forms";

/** The initial value of a page form input, as its controls start with it. */
export function initialValue(i: FormField): unknown {
  return i.value;
}

/** Where the pointer is on an element: the upper half means "before it". */
export function upperHalf(e: DragEvent, el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return e.clientY < r.top + r.height / 2;
}

/** Reports whether a drop action orders by hand: `props.order` is `manual` (vocabulary 3). */
export function ordered(a: Action): boolean {
  return (a.props as { order?: unknown } | undefined)?.order === "manual";
}

/**
 * Starts a drag of item id with el as the drag preview, so the user sees the
 * whole card or row move, whatever part of it (handle, title link) the drag
 * began on. The pointer keeps its place on the preview.
 */
export function startDrag(e: DragEvent, id: string, el: Element): void {
  const dt = e.dataTransfer;
  if (!dt) return;
  dt.setData("text/plain", id);
  dt.effectAllowed = "move";
  const r = el.getBoundingClientRect();
  dt.setDragImage?.(el, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top));
}

/**
 * Starts a drag of card id with a plain copy of the card as the preview, so
 * every card looks the same in flight: no hover grip, selection or chosen
 * state. The copy sits off screen and goes after the browser took its image.
 */
export function startCardDrag(e: DragEvent, id: string, slot: HTMLElement): void {
  const card = slot.querySelector<HTMLElement>(".hy-block") ?? slot;
  const r = card.getBoundingClientRect();
  const copy = card.cloneNode(true) as HTMLElement;
  for (const n of [copy, ...copy.querySelectorAll<HTMLElement>(".hy-selected, .hy-chosen, .hy-busy")]) n.classList.remove("hy-selected", "hy-chosen", "hy-busy");
  copy.classList.add("hy-drag-image");
  copy.style.width = `${r.width}px`;
  // The copy stands for no item: core would find it by these attributes.
  for (const n of [copy, ...copy.querySelectorAll<HTMLElement>("[id], [data-hy-block], [data-hy-id]")]) {
    for (const a of ["id", "data-hy-block", "data-hy-id", "data-hy-found"]) n.removeAttribute(a);
  }
  const dt = e.dataTransfer;
  if (!dt) return;
  dt.setData("text/plain", id);
  dt.effectAllowed = "move";
  slot.parentElement?.appendChild(copy);
  dt.setDragImage?.(copy, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top));
  setTimeout(() => copy.remove(), 0);
}
