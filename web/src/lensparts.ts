import type { Input } from "@sourcehaven/halyard";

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
  for (const n of [copy, ...copy.querySelectorAll<HTMLElement>("[id], [data-hy-block]")]) n.removeAttribute("id"), n.removeAttribute("data-hy-block");
  const dt = e.dataTransfer;
  if (!dt) return;
  dt.setData("text/plain", id);
  dt.effectAllowed = "move";
  slot.parentElement?.appendChild(copy);
  dt.setDragImage?.(copy, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top));
  setTimeout(() => copy.remove(), 0);
}
