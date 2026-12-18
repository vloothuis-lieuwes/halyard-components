import { movePicker, onto } from "./placement";
import { dropZones, isBulkDrop, type Action, type Block, type Markup, type Page, type TreeNode } from "@sourcehaven/halyard";
import { itemName, labelOf } from "./names";
import type { Renderers } from "@sourcehaven/halyard/lit";
import { html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { claimedActions } from "./claims";
import { decorations } from "./decor";
import { defineOnce, drawBlock, StateElement, splitLead } from "./draw";
import { ordered, startCardDrag, upperHalf } from "./lensparts";
import { toolbarForms } from "./filters";
import { isLaneForm, laneForms, pageForms, type LaneForms } from "./forms";
import "./laneadd";
import { tabbedBody } from "./tabs-view";
import { chooseBox, decorBox, icon, lensFrame, markupHead, toneMark } from "./ui";
import { gestureOf, PageIndex, viewOf, type ViewContext } from "./view";
import { CHECK_OK, checkLens, decodeBoardV1, markupProps, swimlanes, T } from "./vocab";
import { t } from "./i18n";

/** The state of a board: the drag in progress and the lanes the user opened. */
export class BoardElement extends StateElement {
  /** The card being dragged, or "". */
  dragId = "";
  moving = "";
  onto = "";
  /** The chosen cards dragged with dragId when it is a bulk drag, or empty. */
  group: string[] = [];
  /** The lane under the pointer, or "". */
  over = "";
  /** The card the dragged card would land before: "" for the end, null when not known. */
  dropBefore: string | null = null;
  /** Collapsed lanes the user opened (true) or closed again (false). */
  opened: Record<string, boolean> = {};
  /** The `collapsed` prop of each lane as last drawn, so a server change resets the user's choice. */
  seen: Record<string, boolean> = {};

  endDrag(): void {
    this.dragId = "";
    this.onto = "";
    this.group = [];
    this.over = "";
    this.dropBefore = null;
    this.requestUpdate();
  }
}
defineOnce("hyc-board", BoardElement);

interface Row {
  group: TreeNode | null;
  lanes: TreeNode[];
}

/** The lanes of a board page, also inside tabs: the group@1 markup that holds no group@1 (vocabulary 1). */
function laneMarkup(page: Page): Markup[] {
  const groups = (page.markup ?? []).filter((m) => m.kind === T.group);
  const parents = new Set(groups.map((m) => m.parent ?? ""));
  return groups.filter((m) => !parents.has(m.id));
}

/** Lanes by swimlane: each swimlane's lanes in one row, or all lanes in one row (vocabulary 1). */
function rowsOf(root: TreeNode): Row[] {
  if (!swimlanes(root)) return [{ group: null, lanes: root.children }];
  return root.children.filter((n) => n.markup?.kind === T.group).map((n) => ({ group: n, lanes: n.children }));
}

const decor = (n: TreeNode | null) => (n?.markup ? decorations("markup", n.markup.kind, n.markup.decor) : []);
const cards = (n: TreeNode): Block[] => PageIndex.blocksIn(n);

/**
 * The `halyard-components.board@1` lens: lanes of cards, optionally in swimlane groups, side
 * by side or, with `layout: wall`, wrapped as a grid of panels. Dragging a
 * card highlights only the lanes it may drop on. When the drop action has
 * a `before` input, the card lands where it is dropped (manual order). A
 * `collapsed` lane is a narrow strip until the user opens it. With bulk
 * actions on the page, each card has a checkbox. The page's query forms are
 * the table's toolbar above the lanes. A lane's quick add is an input at
 * its foot, and the add-column form follows the last lane (vocabulary 5.1).
 */
/** "n of m" when only some of the cards apply, else "n" (spec 6.8). */
function countLabel(n: number, m: number): string {
  return n === m ? String(n) : t("nOfM", n, m);
}

function board(view: ViewContext, root: TreeNode, el: BoardElement, lf: LaneForms): TemplateResult {
  const page = view.page;
  const resolver = view.resolver;
  const wall = decodeBoardV1(page.props ?? {}).value.layout === "wall";
  const drops = (page.actions ?? []).filter((a) => gestureOf(a) === "drop");

  // Collapsed lanes: the user's choice per lane holds until the server changes the prop.
  for (const m of laneMarkup(page)) {
    const c = markupProps(m).collapsed;
    if (el.seen[m.id] !== undefined && el.seen[m.id] !== c) delete el.opened[m.id];
    el.seen[m.id] = c;
  }
  const collapsed = (l: TreeNode): boolean => !!l.markup && markupProps(l.markup).collapsed && !el.opened[l.markup.id];
  const setOpen = (id: string, on: boolean): void => {
    el.opened = { ...el.opened, [id]: on };
    el.requestUpdate();
  };

  // Bulk drop (spec 6.8): per lane, the first bulk drop action some of the cards may drop on, with those cards.
  const bulkDrops = drops.filter(isBulkDrop);
  const zonesFor = (ids: readonly string[]): Map<string, { action: Action; subjects: string[] }> => {
    const out = new Map<string, { action: Action; subjects: string[] }>();
    for (const a of bulkDrops) for (const z of dropZones(resolver, a.id, ids)) if (!out.has(z.target)) out.set(z.target, { action: a, subjects: z.subjects });
    return out;
  };
  const zones = el.group.length ? zonesFor(el.group) : new Map<string, { action: Action; subjects: string[] }>();
  const allowed = new Set(
    el.group.length ? zones.keys() : el.dragId ? drops.flatMap((a) => resolver.dropTargets(a.id, el.dragId)) : [],
  );
  const draggable = (id: string): boolean => drops.some((a) => resolver.dropTargets(a.id, id).length > 0);
  const selecting = view.manyActions.length > 0;
  const order = PageIndex.blocksIn(root).map((b) => b.id);

  const start = (e: DragEvent, id: string): void => {
    el.dragId = id;
    // Dragging a chosen card drags the selection when a bulk drop applies to it.
    el.group = view.chosen.includes(id) && zonesFor(view.chosen).size > 0 ? [...view.chosen] : [];
    view.select(id);
    startCardDrag(e, id, e.currentTarget as HTMLElement);
    el.requestUpdate();
  };
  const enter = (e: DragEvent, lane: string): void => {
    if (!allowed.has(lane)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    const between = e.target instanceof Element && !e.target.closest(".hy-card-slot");
    if (el.over !== lane || between) {
      if (el.onto || el.dropBefore) el.requestUpdate();
      el.dropBefore = null;
      el.onto = "";
    }
    if (el.over !== lane) el.requestUpdate();
    el.over = lane;
  };
  // Tracks which card the dragged card would land before, from the pointer's place on a card.
  const overCard = (e: DragEvent, lane: TreeNode, id: string): void => {
    if (!lane.markup || !allowed.has(lane.markup.id)) return;
    const list = cards(lane).map((b) => b.id);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const middle = e.clientY > rect.top + rect.height / 4 && e.clientY < rect.top + rect.height * 3 / 4;
    const join = wall && !el.group.length && middle && onto(resolver.dropAction(el.dragId, lane.markup.id), el.dragId, id);
    if (el.onto !== (join ? id : "")) {
      el.onto = join ? id : "";
      el.requestUpdate();
    }
    const before = join ? null : upperHalf(e, e.currentTarget as HTMLElement) ? id : (list[list.indexOf(id) + 1] ?? "");
    if (before !== el.dropBefore || el.over !== lane.markup.id) {
      el.dropBefore = before;
      el.over = lane.markup.id;
      el.requestUpdate();
    }
  };
  const leave = (e: DragEvent, lane: string): void => {
    const to = e.relatedTarget as Node | null;
    if (to && (e.currentTarget as HTMLElement).contains(to)) return;
    if (el.over === lane) {
      el.over = "";
      el.onto = "";
      el.dropBefore = null;
      el.requestUpdate();
    }
  };
  const drop = (e: DragEvent, lane: TreeNode): void => {
    const id = el.dragId;
    const laneId = lane.markup?.id ?? "";
    const ok = allowed.has(laneId);
    const zone = zones.get(laneId);
    const partner = el.onto;
    let before = el.dropBefore;
    el.endDrag();
    if (!id || !ok) return;
    e.preventDefault();
    if (zone) {
      void view.submit(zone.action, { subjects: zone.subjects, target: laneId });
      return;
    }
    const action = resolver.dropAction(id, laneId);
    if (!action) return;
    if (partner) {
      if (wall && onto(action, id, partner) && cards(lane).some((b) => b.id === partner)) {
        view.run(action, { subject: id, target: laneId, values: { onto: partner } });
      }
      return;
    }
    if (!ordered(action)) {
      view.run(action, { subject: id, target: laneId });
      return;
    }
    const list = cards(lane).map((x) => x.id);
    if (before === null) before = "";
    if (before === id) before = list[list.indexOf(id) + 1] ?? "";
    view.run(action, { subject: id, target: laneId, values: { before } });
  };

  const strip = (l: TreeNode): TemplateResult => {
    const m = l.markup!;
    const mp = markupProps(m);
    return html`<button type="button" class="hy-lane hy-lane--collapsed hy-tone--${mp.tone}" data-hy-lane=${m.id} aria-label=${t("open", itemName(m))}
      @click=${() => setOpen(m.id, true)}>
      ${mp.tone === "neutral" ? html`<span class="hy-tone-dot" aria-hidden="true"></span>` : toneMark(mp.tone, 12)}
      <span class="hy-lane-strip-label">${labelOf(m)}</span>
      ${mp.count >= 0 ? html`<span class="hy-count">${mp.count}</span>` : nothing}
      ${mp.summary ? html`<span class="hy-lane-summary">${mp.summary}</span>` : nothing}
      <span hidden>${cards(l).map((b) => html`<span>${labelOf(b)}</span>`)}</span>
    </button>`;
  };

  const lane = (l: TreeNode, grouped: boolean): TemplateResult => {
    const id = l.markup?.id ?? "";
    const mp = l.markup ? markupProps(l.markup) : null;
    const list = cards(l);
    const cls = [
      "hy-lane",
      `hy-tone--${mp?.tone ?? "neutral"}`,
      el.dragId && allowed.has(id) ? "hy-drop-ok" : "",
      el.dragId && !allowed.has(id) ? "hy-drop-no" : "",
      el.over && el.over === id ? "hy-drop-over" : "",
    ];
    return html`<section class=${cls.filter(Boolean).join(" ")} data-hy-lane=${l.markup?.id ?? nothing}
      aria-dropeffect=${el.dragId && allowed.has(id) ? "move" : nothing}
      @dragenter=${(e: DragEvent) => enter(e, id)} @dragover=${(e: DragEvent) => enter(e, id)}
      @dragleave=${(e: DragEvent) => leave(e, id)} @drop=${(e: DragEvent) => drop(e, l)}>
      <div class="hy-lane-head">
        ${l.markup ? markupHead(view, l.markup, { shown: list.length, level: grouped ? 3 : 2 }) : nothing}
        ${zones.get(id) ? html`<span class="hy-drop-count">${countLabel(zones.get(id)!.subjects.length, el.group.length)}</span>` : nothing}
        ${l.markup && mp?.collapsed
          ? html`<button type="button" class="hy-icon-button hy-lane-fold" aria-label=${t("collapse", itemName(l.markup))} @click=${() => setOpen(id, false)}>‹</button>`
          : nothing}
      </div>
      <div class="hy-lane-cards">
        ${repeat(list, (b) => b.id, (b) => {
          const chosen = view.chosen.includes(b.id);
          const slot = [
            "hy-card-slot",
            view.busy(b.id) ? "hy-busy" : "",
            el.dragId === b.id ? "hy-drag-source" : "",
            el.over && el.over === id && el.dropBefore === b.id && el.dragId !== b.id ? "hy-drop-before" : "",
            el.onto === b.id ? "hy-drop-onto" : "",
            chosen ? "hy-chosen" : "",
          ];
          const movable = draggable(b.id);
          return html`<div class=${slot.filter(Boolean).join(" ")} draggable=${movable ? "true" : "false"}
            @dragstart=${(e: DragEvent) => start(e, b.id)} @dragover=${(e: DragEvent) => overCard(e, l, b.id)} @dragend=${() => el.endDrag()}>
            ${movable ? html`<button type="button" class="hy-drag-handle hy-card-grip" aria-label=${t("move", itemName(b))}
              aria-haspopup="dialog" @click=${() => { el.moving = b.id; el.requestUpdate(); }}>${icon("grip-vertical", 14)}</button>` : nothing}
            ${selecting && view.selectKey(b.id) !== null ? html`<label class="hy-choose">${chooseBox(view, b, order)}</label>` : nothing}
            ${drawBlock(view, b, { menu: true })}
          </div>`;
        })}
        ${el.over && el.over === id && el.dropBefore === "" ? html`<div class="hy-drop-end" aria-hidden="true"></div>` : nothing}
      </div>
      ${lf.byLane.has(id) ? html`<hyc-lane-add .view=${view} .form=${lf.byLane.get(id)!}></hyc-lane-add>` : nothing}
    </section>`;
  };

  // The twin of a bulk drag: move the chosen cards to a lane picked from a list with counts.
  const chosenZones = view.chosen.length ? zonesFor(view.chosen) : new Map<string, { action: Action; subjects: string[] }>();
  const twin = chosenZones.size
    ? html`<div class="hy-bulk-move" role="group" aria-label=${t("moveSelected")}>
        <span class="hy-bulk-move-label">${t("moveSelectedTo", view.chosen.length)}</span>
        ${[...chosenZones].map(
          ([lane, z]) => html`<button type="button" class="hy-act hy-act--small" data-hy-move-to=${lane} ?disabled=${view.running(z.action.id)}
            @click=${() => void view.submit(z.action, { subjects: z.subjects, target: lane })}>
            ${view.index.title(lane)} <span class="hy-count">${countLabel(z.subjects.length, view.chosen.length)}</span>
          </button>`,
        )}
      </div>`
    : nothing;

  // The add-column control follows the last lane of the first row (vocabulary 5.1).
  const addColumn = lf.addColumn ? html`<hyc-lane-add column .view=${view} .form=${lf.addColumn}></hyc-lane-add>` : nothing;
  const cls = ["hy-board", el.dragId ? "hy-dragging" : "", wall ? "hy-board--wall" : ""];
  return html`${twin}${movePicker(view, el.moving, el.moving ? rowsOf(root).flatMap((row) => row.lanes.map((lane) => lane.markup?.id ?? "")) : [], wall ? "wall" : "board",
    () => { el.moving = ""; el.requestUpdate(); })}<div class=${cls.filter(Boolean).join(" ")}>
    ${rowsOf(root).map((row, i) =>
      decorBox(
        decor(row.group),
        html`<section class="hy-swim" data-hy-group=${row.group?.markup?.id ?? nothing}>
          ${row.group?.markup ? markupHead(view, row.group.markup, { shown: cards(row.group).length, level: 2, actions: false }) : nothing}
          <div class="hy-lanes">${row.lanes.map((l) => decorBox(decor(l), collapsed(l) ? strip(l) : lane(l, !!row.group)))}${i === 0 ? addColumn : nothing}</div>
        </section>`,
      ),
    )}
  </div>`;
}

/** Registers the `halyard-components.board@1` lens. */
export function registerBoard(r: Renderers): void {
  r.lens(
    T.board,
    decodeBoardV1,
    (it) => {
      const view = viewOf(it.host);
      const lanes = new Set(laneMarkup(view.page).map((m) => m.id));
      const lf = laneForms(pageForms(view.resolver, it.root), lanes);
      const { root: body, lead } = splitLead(view, it.root);
      const { root, head } = toolbarForms(view, body, (f) => isLaneForm(lf, f));
      return lensFrame(
        view,
        T.board,
        html`${tabbedBody(view, root, (node) => html`${lead}${head}<hyc-board .draw=${(el: BoardElement) => board(view, node, el, lf)}></hyc-board>`)}`,
      );
    },
    { check: (page) => checkLens(page) === CHECK_OK, claims: (page) => claimedActions(T.board, page) },
  );
}
