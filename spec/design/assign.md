# Design: assignment by drop on item pages

Status: accepted by Jeroen on 2026-12-21

The OpenVWR DPIA mockup (`dpia-sessie.html`) lets a facilitator drag
people onto homework questions. A person stays in the list of
participants and can go to several questions. Each question shows its
people, each with a remove button. The mockup also lets the room drag
measures onto risks; there a measure leaves the pool.

Drag is not a block. Halyard core already has the `drop` gesture (core
6.4): an action that lets a block be dragged onto a markup entry, with
fail-closed class `drop` lists, a non-gesture twin and a server check on
every submit. Board and table lenses use it. This design makes the item
lens use it too, and adds one action prop, `keep`, for drops that copy
instead of move. No new block type.

## 1. Design

### 1.1 Drop on item pages

On an `item@1` page, a block that a `drop` gesture action applies to can
be dragged. Every `section@1` and `group@1` markup entry that the action
allows for that block is a drop zone. Layout markup (`stack@1`,
`grid@1`) and tabs are not drop zones. Dropping submits the action with
the block as subject and the markup as target, as on a board.

The twin (core 6.4) stays in the block's actions, so a keyboard, touch or
terminal user picks the target from a list.

### 1.2 `props.keep`

A `drop` action with `props.keep` `true` copies: the dragged block stays
where it is. The server adds what the drop means to the target, usually
a new block (a link block), and returns it in the frame.

- A server MUST NOT declare `optimistic: move` on a keep action: the core
  client would hide the kept block until the frame arrives.
- A client that does not know `keep` still submits the drop and waits
  for the frame. It may draw a move until then if the server broke the
  rule above; the frame corrects it.

### 1.3 The DPIA pages

People onto questions:

```text
stack@1 (row)
├─ group@1 "Deelnemers"        pool
│   ├─ record@1 pieter         class person: drop [q113, q114]; field "Questions: 2"
│   └─ record@1 sanne
└─ section@1 "Vragen vooraf"
    ├─ group@1 q113 "1.13 Hoe worden …"
    │   ├─ record@1 q113~pieter   class link: actions ["unassign"]
    │   └─ record@1 q113~sanne
    └─ group@1 q114 "1.14 Wat is …"   tone@1 danger, "Nog geen deelnemer"
```

- Action `assign`: gesture `drop`, target `{"kind": "group@1",
  "parent": "questions"}`, `submit: true`, `props.keep: true`.
- Action `unassign`: block action on `{"class": "link"}`, `submit:
  true`, label "Verwijderen". It is the `×` of the mockup.
- The count of questions per person is a field of the person record.
- The class lists the questions as drop targets; the pool group is not
  one, so a drop there does nothing.

Measures onto risks: the same shape without `keep`, with `optimistic:
move`. A measure moves from the pool to a risk group and back.

`clusters@1` and `matrix@1` keep their own `move` prop. They are
self-contained boards that sit among other blocks; converging them on
this mechanism is a separate change.

## 2. Per client

| Client | Drag | Twin |
|---|---|---|
| Web | HTML drag and drop. A draggable block gets a grip; zones that allow the block are outlined with a "Drop here" text while dragging. | In the block's actions; the core asks for the target. |
| Swift | `.draggable` on the block, `.dropDestination` on sections and groups. | In the block's action menu. |
| Terminal | None. | The block action asks for the target. |

## 3. Threat model

The drop sends only actions the server declared, with the dragged block
as subject and a markup id as target. Nothing new is sent compared with a
board drop. The page carries staff names and roles.

| Threat | Mitigation |
|---|---|
| The client sends a drop the server did not allow. | The client offers a zone only when the core resolver allows it: the action's target selector matches and the block's class lists the markup (fail closed). The server MUST re-check subject, target and the user's rights on every submit (core 7). |
| A user forges a subject or target, such as a person outside the session. | The server checks both ids against its own state and refuses with an error and a fresh frame. |
| A drop from another page, app or block injects ids. | The web client keeps the dragged id in its own state and ignores drops that did not start on the page. `dataTransfer` content is never read. |
| A keep drop is drawn as a move, so the person seems gone from the pool. | The server MUST NOT declare `optimistic: move` on keep. The frame shows the server state. |
| Double drop or replay adds a link twice. | The server MUST treat an existing link as a no-op. |
| Two facilitators change the page at once. | Server state wins; the next frame redraws the page. |
| A label holds markup or script (XSS). | Labels are drawn as text. |
| Guests see staff names, roles and counts. | The lens grants no access. A server serves each role its own authorized page (vocabulary 11.11). |
| An older client lacks drop on the item lens. | It still shows the twin in the block's actions, so nothing is lost. |

## 4. Out of scope

- The per-question "include" checkbox: a boolean field edit on a
  question record, or a markup action.
- "✦ Verdeel op rol": a page or markup action.
- Pointer-event drag for touch browsers without HTML drag and drop. The
  twin covers them.
- Converging `clusters@1` and `matrix@1` on drop gestures.

## 5. Review

The first draft added a block, `assign@1`, with its own `add` and
`remove` action ids. Jeroen asked why drag is not an action placed on
blocks. Core already has that, so the block was dropped in favour of
drop on the item lens plus `props.keep`.
