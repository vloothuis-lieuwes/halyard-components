# halyard-components vocabulary

Core: Halyard 2.0.

This vocabulary names the lenses, block types, markup kinds, link kinds and
decorations that the `halyard-components` libraries draw.

`manifest.json` defines every type and its props: the member types, which
props are core and which are optional, and their defaults. The Go and
TypeScript decoders and encoders are generated from it. This document does
not repeat the props. It adds the rules a manifest cannot state: page
shapes, meaning, drawing and fallbacks.

`manifest.released.json` is the last released manifest. `halyard diff`
compares the two and fails on a change that breaks readers (core manifest
spec, section 5). Copy `manifest.json` over it on a release.

**Rule of the outline.** Anything a user must see goes in the label and in
the props the outline draws (`text`, `fields`). Other props add drawing,
never information. For example, a bar's dates are in its `span` prop *and*
in a `Dates` field.

## 1. Lenses

| Lens | Page shape | Drawn as |
|---|---|---|
| `board@1` | Root children are `lane@1` markup (axis `column`), or `group@1` markup (axis `row`) whose children are lanes. Blocks sit in lanes. | Columns of cards; groups as swimlane rows. |
| `timeline@1` | `bar@1` blocks with a valid `span`, optionally inside `group@1` markup. | A time axis with bars, group summary bars and `depends@1` arrows. The client owns zoom and scrolling. |
| `item@1` | `Page.subject` set. A `header@1` block first, then markup. | A detail page: header, sections of fields and text, related lists. |
| `table@1` | `row@1` blocks, optionally inside `group@1` markup. `Page.props.columns` lists the columns. | A table with optional group headings. |

A page without a lens is drawn as the outline. A client that draws a lens
MUST still draw the outline when the page does not have that lens's shape.
`CheckLens` (section 6) decides the shape.

Every lens also draws the baseline types (core 17): `entry@1` wherever the
lens takes a block, `section@1` wherever it takes markup, and `related@1`
links. The shape check accepts them.

## 2. Props

- `tone`: `neutral` (default), `attention`, `active`, `waiting` or `done`.
  Clients map tones to colours or symbols. An unknown tone reads as
  `neutral`.
- `key`: a short identifier shown next to the label, such as `TKT-12`.
- `markdown` (`text@1`): Markdown source. A client that renders Markdown
  uses it in place of `text`. Servers MUST also send `text` for the
  outline. Clients MUST NOT render raw HTML from Markdown.
- `category` (`card@1`): the value the card has on the axis the board's
  lanes follow. Clients may use it to show where a card came from during
  a drag.
- `span` (`bar@1`, `group@1`): ISO 8601 dates or date-times. `end` is
  inclusive for dates. `progress` is 0 to 1, or -1 when unknown. On a
  group, `span` is the server's summary of the group. Clients MUST NOT
  compute it from the bars on the page, because the page may not hold
  every item the summary covers.
- `columns` (`table@1` page props): each row's `fields` entry with the
  matching `field` fills the cell.
- `count` (`lane@1`, `group@1`): the items in the markup that the user may
  see (core 15), or -1 when unknown. When it is larger than the number of
  blocks in the markup, the client shows how many are not on the page
  ("+12 more"). A `more` markup action, if present, loads them.

## 3. Drag

A `drag` gesture action carries `props.drag`, a `drag` struct:

```json
{"axis": "time", "mode": "move"}
```

`mode` is `move`, `start` or `end`. A missing axis reads as `time` and a
missing mode as `move`. An unknown mode means the client does not offer the
drag. A timeline client lets the user drag a bar and fills the form inputs
`start` and `end` (ISO dates). It always sends both, including the end the
gesture did not move. The non-gesture twin shows the same form.

A drag action and its twin SHOULD declare `"optimistic": "span"`, an
optimistic kind this vocabulary adds to the core ones (core 6.7). On a
submit, the client copies the subject block's `props.span`, sets `start`
to `values.start` and `end` to `values.end` when each is a string, and
keeps `progress`. The change does not apply, and the client waits for the
outcome, when the subject block is missing, it has no `span`, `values` has
neither `start` nor `end` as a string, or the result is not a valid span.
Only `span` changes: the `Dates` field keeps its value until the outcome
arrives.

## 4. Link kinds

| Kind | Meaning | Drawn |
|---|---|---|
| `depends@1` | `to` starts after `from` ends. | Timeline: an arrow from the end of `from` to the start of `to`. Elsewhere: listed with the selected block. |

## 5. Action placement

| Scope | Board | Timeline | Item | Table | Outline |
|---|---|---|---|---|---|
| page | toolbar | toolbar | toolbar | toolbar | toolbar |
| markup | lane or group header | group row | section heading | group heading | heading |
| block | card menu, Enter opens the first navigation action | bar menu | header | row menu | item |
| field | inline on the card field | tooltip | inline next to the field | cell | inline |
| gesture `drop` | drag a card to a lane | not used | not used | not used | not used |
| gesture `drag` | not used | drag or resize a bar | not used | not used | not used |

`weight: main` actions are emphasised. `decline` actions are styled as
cancelling. Keyboard: `key` binds the action while its scope is selected.

## 6. Lens shape check

`CheckLens(page)` returns `ok` or the first problem:

| Lens | Problem code | When |
|---|---|---|
| `board@1` | `board_shape` | A root child is not a lane or a group of lanes, or a lane holds markup. |
| `timeline@1` | `timeline_shape` | A block is neither `entry@1` nor a `bar@1` with a valid `span`. |
| `item@1` | `item_shape` | No `subject`, or the first block is neither `header@1` nor `entry@1`. |
| `table@1` | `table_shape` | No `columns`, or a block is neither `row@1` nor `entry@1`. |

A page without a lens, or with a lens this vocabulary does not define,
passes. For a page that fails core validation, `CheckLens` returns the core
error code (core 12). On a problem the client draws the outline and MAY log
the code.

`EffectiveLens(page, renders)` is the lens a client draws: the page's lens
when this vocabulary defines it, the client renders it and the shape check
passes. Otherwise it is empty, and the client draws the outline.

## 7. Caps and fallbacks

A client sends the types it draws as caps (core 18.2). The web and TUI
clients build their caps from their registry of renderers. A server MUST
send only types in the caps or the baseline (core 18.3). For a client that
lacks a type, the demo server falls back as follows:

| Type | Fallback |
|---|---|
| A block type | `entry@1` with the same label, a `Key` field when there is a key, the original fields and the text. |
| `lane@1`, `group@1`, `part@1` | `section@1` with the same label. |
| `depends@1` | `related@1` with the label `depends`. |
| A lens | No lens, when the client lacks the lens or any type on the page. |
| A decoration | Removed (core 20.2). Nothing takes its place. |

Block ids, actions and the outline content stay the same. Action selectors
that name a type the client lacks name the fallback instead. The demo
server falls back first and then drops the decorations that no longer apply
(`halyard.TrimDecor`).

## 8. Decorations

A decoration is presentation only (core 20). A client may always ignore
one, so a page must make sense without it. Both decorations apply to every
block and every markup kind.

- `surface@1` puts a surface under the item. `variant` is `plain` (no
  background or border), `card` (a raised panel) or `well` (a sunken
  panel). `inset` is the space between the edge and the content. `tone`
  colours the background and the border: `neutral`, `info`, `success`,
  `warning` or `danger`.
- `shade@1` tints the item for emphasis. Its `tone` uses the vocabulary
  tones (section 2).

`shade@1` replaces the `highlight@1` markup kind. To emphasise a range,
put `shade@1` on the markup that spans it.

What a decoration covers depends on the lens:

| Lens | Block | Markup |
|---|---|---|
| Outline | The block's box. | The whole section, heading included. |
| `board@1` | The card. | A lane: the whole column. A group: the whole swimlane. |
| `item@1` | The header or the block. | The whole section or part. |
| `table@1` | The row. | The group's heading row. |
| `timeline@1` | The row's label. | The group's label. |

The table and timeline draw rows on a shared grid, not as one box. There a
decoration colours the row and has no inset.

The web client draws both decorations. The TUI claims only `surface@1`. It
draws it as a rule: under a lane's title, and under the header on an item
page. It ignores a surface elsewhere. It does not claim `shade@1`, since a
terminal cannot tint a region.

The demo board puts a `well`, `danger` surface on the Blocked lane. The
item page puts a `card` surface on the header block.

## 9. Fixtures

`fixtures/*.json` hold one page per lens, an outline page and pages that
fail the shape check, each with its expected `outline` and `check` result.
Every client library in this repo runs them.
