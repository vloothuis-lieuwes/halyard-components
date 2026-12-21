# Design: many-to-many assignment by drag and drop

Status: draft, waiting for review by Jeroen

The OpenVWR DPIA mockup (`dpia-sessie.html`) lets a facilitator drag
people onto homework questions. A person stays in the list of
participants and can go to several questions. Each question shows its
people, each with a remove button, and each person shows how many
questions they have. The mockup also lets the room drag measures onto
risks.

This design adds one block, `assign@1`, for the people case. It keeps
measures on `clusters@1` unless measures must cover several risks
(section 7, question 1).

## 1. What the mockup does

| Screen | Gesture | Cardinality | Mockup code |
|---|---|---|---|
| Preparation, step "Voorbereiding" | Person onto question; `×` removes | Many to many. The person stays in the pool, with a count of questions. | `prepBody[2]`, `state.assign[i].add(id)`, action `unassign` |
| Round 6 "Maatregelen" | Measure onto risk, or back to the pool | One to one. `m.risk = target`; a linked measure leaves the pool. A risk without a measure has a red border. | `views.maatregelen`, drop handler at the end of the file |
| Round "Clusteren" | Note onto cluster | One to one | Already `clusters@1` |
| Round "Risico's" | Risk onto matrix cell | One to one | Already `matrix@1` |

## 2. Can `clusters@1` express it?

No, not without changing what the type means.

- A card has one `destination`. Many-to-many needs a list of links.
- `clusters@1` moves a card. Assignment copies it: the card stays in the
  pool, and a copy appears in each target.
- One `move` action with an empty destination removes the only
  placement. Assignment must remove one link out of several, so the
  remove call must name the target.

New props on `clusters@1` would be additive in the manifest. But a
client that knows `clusters@1` and not the new props would ignore them.
It would show every person as unplaced, a wrong board with no sign that
anything is missing. A new type falls back through the caps (section 7)
instead, so an older client gets a correct list.

Measures in the mockup are one to one, with a pool beside the risks.
That is `clusters@1` with `pool: true` today. A risk without measures
gets `tone: danger` from the server, and its label or `detail` says "No
measure", so the state is not shown by colour alone. The measure type
(technical, organisational, legal) goes in `detail`.

### 2.1 Alternative without drag

Each question could be a `record@1` with a multi-choice field edit
(section 5.2, up to 200 choices). That needs no new type and falls back
cleanly. It gives no drag, no pool and no count per person. The mockup's
main gesture is the drag, so this design adds a block. The record form
remains the right choice for pages that do not need the pool.

## 3. The block `assign@1`

```json
{
  "type": "halyard-components.assign@1",
  "id": "homework",
  "label": "Vragen vooraf",
  "props": {
    "waiting": "Deelnemers",
    "empty": "Sleep hier een deelnemer naartoe",
    "items": [
      {"id": "pieter", "label": "Pieter de Vries", "detail": "Privacy officer"},
      {"id": "sanne", "label": "Sanne Jansen", "detail": "Klantcontact"}
    ],
    "targets": [
      {"id": "q113", "label": "1.13 Hoe worden de persoonsgegevens verkregen?"},
      {"id": "q114", "label": "1.14 Wat is de verwerkingsgrondslag?",
       "detail": "Nog geen deelnemer", "tone": "danger"}
    ],
    "links": [
      {"item": "pieter", "destination": "q113"},
      {"item": "sanne", "destination": "q113"}
    ],
    "add": "assign",
    "remove": "unassign"
  }
}
```

| Prop | Type | Meaning |
|---|---|---|
| `items` | `list<card>` | The pool, in display order. Uses `id`, `label`, `detail` and `by`. `destination`, `votes` and `mine` are ignored. |
| `targets` | `list<destination>` | The drop targets, in display order. |
| `links` | `list<link>` | Which item is in which target. Order within a target is the order of this list. |
| `waiting` | string | Heading of the pool, as in `clusters@1`. Empty uses the client's word. |
| `empty` | string | Text in a target without items. Empty uses the client's word for "Nothing assigned". |
| `add` | string | ID of a block submit action that adds one link. Empty means nothing can be added. |
| `remove` | string | ID of a block submit action that removes one link. Empty means nothing can be removed. |

Struct changes:

- `destination` gets an optional `detail` member (additive). `clusters@1`
  and `matrix@1` may show it too.
- New struct `link`: `item` and `destination`, both item and destination
  ids. Its keys equal the action values, so the server sends and checks
  the same shape.

A link with an unknown item or destination id is not drawn. A repeated
link is drawn once. Empty or repeated item or destination ids make the
block invalid: the client shows `cannotShowPart` and the item labels, as
`workshop.ts` does.

Each pool item shows the number of drawn links that name it. That is the
mockup's per-person count of questions. The count is part of the item's
accessible name, such as "Pieter de Vries, 2".

### 3.1 Actions

`add` and `remove` follow the `move` rule of section 11.11: each must
name a permitted, block-scoped `submit` action without a form, or the
client does not offer that operation. Both send the block as subject and
`{"item": "<item id>", "destination": "<target id>"}` as values. These
are the same keys as `move`, so a server can share its checks.

There are two actions, not one with an `op` value, so a page can be read
plus add only, or read plus remove only. The client never sends a move
between targets as remove plus add, because two calls are not atomic.

A server sends this block only to a user who may make every offered add
and remove. Finer rules, such as "a participant may add only
themself", belong on a participant's own page, not in this block. A
refused call shows the action's error as any failed submit does.

The client offers an add only for an item the target does not list, and
a remove only for one it does. There is no client-side maximum per
target; the server refuses an add that breaks its own rules.

### 3.2 Limits

At most 200 items, 50 targets (as `clusters@1` groups) and 2000 links.
Past a limit the client draws the first entries and ignores the rest,
as section 13 says, and shows that the block was cut. Counts then cover
only drawn links. These go in the section 13 table.

## 4. Interaction

### 4.1 Web

- **Drag.** A pool item is draggable when `add` is offered. Dragging it
  highlights only the targets that do not list it yet, with an outline
  and a "Drop here" text, not colour alone. A drop sends `add`. Assigned
  chips are not draggable: the mockup has no gesture for them.
- **Remove.** Each assigned chip has a remove button when `remove` is
  offered. Its accessible name is client text with the labels filled in,
  such as "Remove Pieter de Vries from 1.13".
- **Keyboard, select and touch.** Every pool item is a toggle button, as
  in `workshop.ts`. With an item selected, each target shows one button
  next to its heading: "Add Pieter de Vries" or "Remove Pieter de
  Vries". This is the same model as `Workshop.swift`. It keeps the
  control beside the target on a phone, and it is the touch path, since
  HTML drag and drop does not work in every mobile browser. No
  pointer-event drag in this version, as on the board lens.
- **Pending state.** While an add or remove runs, the controls get
  `aria-disabled` instead of `disabled`, so focus stays. After the frame
  redraws the block, focus goes to the same button if it still exists,
  else to the target's heading.
- **Outcome.** A polite live region says the result, such as "Pieter de
  Vries added to 1.13".
- **Drag data.** New behaviour for this block: the client keeps the
  dragged id in element state and writes only an opaque marker to
  `dataTransfer`, never an id or a label. It ignores drops that did not
  start in the same block. (`clusters@1` today writes the card id to
  `dataTransfer` in `workshop.ts` and in `Workshop.swift`; fixing that is
  a follow-up, section 7.)

### 4.2 Swift

`.draggable` on pool items and `.dropDestination` on targets, as in
`Workshop.swift`. The dragged string is a random per-view nonce that the
view maps to the item id in its state, so other apps receive no id. With
an item selected, each target shows an "Add" or "Remove" button. Each
assigned chip has a remove button.

### 4.3 Terminal

The block lists each target with its items. `x` on the block picks an
item, then shows the targets as choices labelled with their effect:
"Add to 1.13" or "Remove from 1.13".

### 4.4 Optimistic updates

None in this version. The frame from the server redraws the block. A
later optimistic kind `assign` could add or drop one link and roll back
when the outcome fails. It is not worth it until the round trip is slow
in practice.

### 4.5 Fallback

`entry@1` with one field per link. The manifest maps each link to a
field labelled with the destination id, value the item id, as
`clusters@1` does with `/destination` today. The Go adapter
(`vocab.Fallbacks`) gives one field per target instead: the target label,
with the item labels joined by ", " as value. A target without items
gets the value `Labels.None`, a new label ("None" in English); it is
added to `Labels`, the defaults, and the section 7 table.
`fixtures/fallback/assign.json` holds both outlines.

## 5. Threat model

The block lets a user change who answers what. In DPIA use it carries
names and roles of staff. The client is untrusted; the server is the
authority on every link.

| Threat | Mitigation |
|---|---|
| The client calls an action the server did not declare, or one meant for another block. | The client runs only the actions that `add` and `remove` name, and only when they resolve to permitted, block-scoped `submit` actions without a form for this block. Otherwise that operation is not offered. |
| A user forges `item` or `destination`, for example a person outside the session or a question the user may not change. | The client sends only ids from the current props. The server MUST check that both ids exist in the session and that the user may make this change. It answers with an error and a fresh frame on failure. Client checks serve the interface only. |
| A crafted request sends extra keys, non-string values or very long strings. | The server MUST accept exactly the keys `item` and `destination`, as strings of bounded length, and reject anything else. |
| A drop from another page, app or block injects values. | Drag state lives in the element (web) or in a per-view nonce map (Swift). A drop without a drag that began in this block does nothing; `dataTransfer` content is never trusted. |
| Drag data leaks ids or names into another app. | `dataTransfer` holds an opaque marker; Swift drags a nonce. |
| Double submit or replay adds an item twice or removes the wrong link. | Controls are inactive while an action runs. The server MUST treat add of an existing link and remove of a missing link as no-ops. |
| Two facilitators change the same block at once. | Server state wins. The next frame redraws the block. |
| The page offers an operation the server will refuse for this user. | The server sends the block only to users who may do every offered operation (3.1). A refusal shows the action's error. |
| A label holds markup or script (XSS). | All server strings are drawn as text. |
| Many items or links make the client slow. | Limits in 3.2. |
| Guests see staff names, roles and workload counts. | The block grants no access. Section 11.11 already says to serve each role its own authorized page. A server MUST NOT send the facilitator's `assign@1` to guests. |
| An item label imitates a control, such as "Remove all". | Controls carry client text with labels filled in; items are drawn as chips in a fixed place. |
| An older client draws the block wrong. | A new type falls back to `entry@1` through the caps. `clusters@1` gains no props; `destination.detail` is optional and safe to ignore. |

## 6. Out of scope

- The per-question "include" checkbox. A block action cannot name one
  target. Options: a separate `record@1` per question with a boolean
  field edit, or a later per-target toggle in `assign@1`.
- "✦ Verdeel op rol": an ordinary block action in the action bar.
- The inline "Maatregel toevoegen" card: a form action on the block.
- The residual risk select per risk: a field edit on a `record@1` per
  risk.

## 7. Open questions

1. **Measures.** The mockup links each measure to one risk. In a real
   DPIA, one measure often covers several risks. Should measures stay on
   `clusters@1` (one to one, works today), or use `assign@1` (many to
   many, with a count of risks per measure)?
2. **Avatars.** The mockup draws an avatar per person. `card` has no
   image. Leave this to the skin (initials from the label), or add an
   optional `avatar` member to `card`?
3. **Drag data in `clusters@1`.** Apply the opaque-marker rule of 4.1 to
   the existing `workshop.ts` and `Workshop.swift` in the same change, or
   separately?
4. **Scope of the first change.** Web, Go and fixtures first, with Swift
   and terminal after? Or all clients at once?

## 8. Work after approval

1. Manifest: `blocks/assign@1.json`, `structs/link.json`,
   `destination.detail`, fallback; section 11.11, 13 and 7 text; run the
   generators.
2. Go: fallback adapter, `Labels.None`, fixture checks.
3. Web: renderer beside `workshop.ts` sharing its drag code, registry,
   i18n strings, CSS in the workshop styles.
4. Fixtures: `fixtures/widgets/workshop.json` gets an `assign@1` block;
   `fixtures/fallback/assign.json`.
5. Gallery stories and web tests: drag add, button add and remove,
   remove chip, read only, add-only and remove-only, busy state and focus,
   unknown ids, invalid ids, cut lists, foreign drops.
6. Swift and terminal: as 4.2 and 4.3, per question 4.

## 9. Review

One design review by a fresh agent. Changes:

- Links are a flat `links` list instead of a list per target, so the
  manifest fallback can map them and the limit is one number.
- Reused `destination` (with a new optional `detail`) instead of a new
  `slot` struct. Renamed the pool heading to `waiting`, as in
  `clusters@1`.
- Dropped the per-target `max`: not in the mockup, and the server checks
  its own rules.
- Replaced the item-side checkbox panel with add and remove buttons on
  each target, as Swift already does.
- Added focus, live-region, accessible-name and non-colour cues.
- Corrected the drag-data claim: today's `clusters@1` clients put the id
  in the drag data; this block does not.
- Terminal choices name their effect.
- Limits match `clusters@1` (50 targets); invalid ids follow
  `workshop.ts`.
- Threat model: strict value shape, and the case where a page offers an
  operation the server refuses.
- Added the record-with-multi-choice alternative (2.1).
