import { html, nothing, type TemplateResult } from "lit";
import { t } from "./i18n";
import { startCardDrag } from "./lensparts";
import { gestureOf, keeps, type ViewContext } from "./view";

/** The drag on an item page: the block being dragged and the zone under the pointer. */
export interface ItemDrag {
  dragId: string;
  over: string;
  requestUpdate(): void;
}

/** The markup ids the dragged block may drop on, by any drop action of the page. */
function allowed(view: ViewContext, id: string): Set<string> {
  if (!id) return new Set();
  const drops = (view.page.actions ?? []).filter((a) => gestureOf(a) === "drop");
  return new Set(drops.flatMap((a) => view.resolver.dropTargets(a.id, id)));
}

/** Whether block id has a drop zone on the page. */
function draggable(view: ViewContext, id: string): boolean {
  return (view.page.actions ?? []).some((a) => gestureOf(a) === "drop" && view.resolver.dropTargets(a.id, id).length > 0);
}

function end(d: ItemDrag): void {
  d.dragId = "";
  d.over = "";
  d.requestUpdate();
}

/**
 * Draws block id as a drag source when a drop action applies to it
 * (vocabulary 3, Drop on item pages). The dragged id lives in d, never
 * in the drag data, so a drop from elsewhere does nothing.
 */
export function dragSource(view: ViewContext, d: ItemDrag, id: string, content: unknown): unknown {
  if (!draggable(view, id)) return content;
  return html`<div class="hyc-drag-source ${d.dragId === id ? "hy-drag-source" : ""}" draggable="true"
    @dragstart=${(e: DragEvent) => {
      e.stopPropagation();
      d.dragId = id;
      d.over = "";
      startCardDrag(e, id, e.currentTarget as HTMLElement);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "copyMove";
      d.requestUpdate();
    }}
    @dragend=${() => end(d)}>${content}</div>`;
}

/** The classes and handlers of a section or group that may be a drop zone. */
export interface Zone {
  cls: string;
  hint: TemplateResult | typeof nothing;
  enter: (e: DragEvent) => void;
  leave: (e: DragEvent) => void;
  drop: (e: DragEvent) => void;
}

/**
 * The drop zone of markup id. Only a zone the resolver allows for the
 * dragged block takes the drop; others let it pass to the enclosing part.
 */
export function dropZone(view: ViewContext, d: ItemDrag, id: string): Zone {
  const ok = !!d.dragId && allowed(view, d.dragId).has(id);
  const enter = (e: DragEvent): void => {
    if (!ok) return;
    e.preventDefault();
    e.stopPropagation();
    const a = view.resolver.dropAction(d.dragId, id);
    if (e.dataTransfer) e.dataTransfer.dropEffect = a && keeps(a) ? "copy" : "move";
    if (d.over !== id) {
      d.over = id;
      d.requestUpdate();
    }
  };
  const leave = (e: DragEvent): void => {
    const to = e.relatedTarget as Node | null;
    if (to && (e.currentTarget as HTMLElement).contains(to)) return;
    if (d.over === id) {
      d.over = "";
      d.requestUpdate();
    }
  };
  const drop = (e: DragEvent): void => {
    if (!ok) return;
    e.preventDefault();
    e.stopPropagation();
    const source = d.dragId;
    end(d);
    const a = view.resolver.dropAction(source, id);
    if (a) view.run(a, { subject: source, target: id });
  };
  const cls = !d.dragId ? "" : ok ? (d.over === id ? "hy-drop-ok hy-drop-over" : "hy-drop-ok") : "";
  const hint = ok ? html`<span class="hyc-drop-hint" aria-hidden="true">${t("dropHere")}</span>` : nothing;
  return { cls, hint, enter, leave, drop };
}
