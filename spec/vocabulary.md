# halyard-components vocabulary

Version: 1.0-draft. Core: Halyard 1.0.

This vocabulary names the lenses, block types, facets, markup kinds and link
kinds that the `halyard-components` libraries draw. A page that uses it
declares:

```json
"uses": [{"name": "halyard-components", "version": "1.0"}]
```

Every rule here sits on top of the Halyard core. The core already says how
any page degrades to the outline. This document adds how each component
looks when a client does support it, and what a server must send so that it
also reads well as an outline.

**Rule of the outline.** Anything a user must see goes in the core props
(`title`, `text`, `fields`). Facets add drawing, never information. For
example, a bar's dates are in its `span` facet *and* in a `Dates` field.

## 1. Lenses

| Lens | Page shape | Drawn as |
|---|---|---|
| `list` | Any. | The outline, with tones, badges and actions. The default. |
| `board` | Root children are `lane` markup (axis `column`), or `group` markup (axis `row`) whose children are lanes. Cards sit in lanes. | Columns of cards; groups as swimlane rows. |
| `timeline` | `bar` blocks with a `span` facet, optionally inside `group` markup. | A time axis with bars, group summary bars and `depends` arrows. The client owns zoom and scrolling. |
| `item` | `Page.subject` set. A `header` block first, then `section` markup. | A detail page: header, sections of fields and text, related lists. |
| `table` | `row` blocks, optionally inside `group` markup. `Page.facets.columns` lists the columns. | A table with optional group headings. |

A client that supports a lens MUST still render the outline when the page
does not have that lens's shape. `CheckLens` (section 7) decides the shape.

## 2. Block types

| Type | Used in | Props beyond the core | Facets |
|---|---|---|---|
| `card` | board, list | `tone`, `badges` | `category` |
| `bar` | timeline | `tone` | `span` (required) |
| `row` | table, list | `tone` | none |
| `header` | item | `tone`, `badges`, `key` | none |
| `text` | item, list | `markdown` | none |

- `tone`: `neutral` (default), `attention`, `active`, `waiting`, `done`.
  Clients map tones to colours or symbols. An unknown tone is `neutral`.
- `badges`: list of short strings, such as tags.
- `key`: a short identifier shown next to the title, such as `TKT-12`.
- `markdown`: Markdown source. A client that renders Markdown uses it in
  place of `text`. Servers MUST also send `text` (plain) for the outline.
  Clients MUST NOT render raw HTML from Markdown.

## 3. Facets

### `category` (block)

```json
{"axis": "status", "value": "ready"}
```

The value this block has on the axis a board's lanes follow. Clients may use
it to show where a card came from during a drag.

### `span` (block facet, markup prop)

On a block, `span` is in `facets`. Core markup has no facets, so on markup
it is `props.span`.

```json
{"start": "2026-12-01", "end": "2026-12-05", "progress": 0.4}
```

ISO 8601 dates or date-times. `end` is inclusive for dates. `progress` is
0 to 1. On `group` markup in a timeline, `span` is the server-computed
summary of the group. Clients MUST NOT compute it from the bars on the page,
because the page may not hold every item the summary covers.

### `columns` (page, table lens)

```json
[{"field": "status", "label": "Status"}, {"field": "priority", "label": "Priority", "align": "end"}]
```

Each row's `props.fields` entry with the matching `field` fills the cell.

### `drag` (action, `drag` gesture)

```json
{"axis": "time", "mode": "move"}
```

`mode` is `move`, `start` or `end`. A timeline client lets the user drag a
bar and fills the form inputs `start` and `end` (ISO dates). It always sends
both, including the end the gesture did not move. The non-gesture
twin shows the same form.

A drag action and its twin SHOULD declare `"optimistic": "span"`, an
optimistic kind this vocabulary adds to the core ones (core 6.7). On a
submit, the client copies the subject block's `facets.span`, sets `start`
to `values.start` and `end` to `values.end` when each is a string, and
keeps the other members (`progress`). The change does not apply, and the
client waits for the outcome, when the subject block is missing, it has no
`span` facet, `values` has neither `start` nor `end` as a string, or the
result is not a valid span. Only the facet changes: the `Dates` field
keeps its value until the outcome arrives.

## 4. Markup kinds

| Kind | Lens | Props beyond `title` |
|---|---|---|
| `lane` | board | `count` (all items in the lane the user may see), `tone` |
| `group` | board, timeline, table, list | `count`, `span`, `progress`, `tone` |
| `section` | item, list | none |
| `part` | item | none: a sub-heading inside a section |
| `highlight` | any | `tone`: emphasis over its range |

When `count` is larger than the number of blocks in the markup, the client
shows how many are not on the page ("+12 more"). A `more` markup action, if
present, loads them (typically by navigating to a page with a larger limit).

`count` is computed by the server over what the user may see (core 15).

## 5. Link kinds

| Kind | Meaning | Drawn |
|---|---|---|
| `depends` | `to` starts after `from` ends. | Timeline: an arrow from the end of `from` to the start of `to`. Elsewhere: listed with the selected block. |
| `relates` | A plain relation. | Listed with the selected block. |

## 6. Action placement

| Scope | Board | Timeline | Item | Table | List |
|---|---|---|---|---|---|
| page | toolbar | toolbar | toolbar | toolbar | toolbar |
| markup | lane or group header | group row | section heading | group heading | heading |
| block | card menu, Enter opens the first navigation action | bar menu | header | row menu | item |
| field | inline on the card field | tooltip | inline next to the field | cell | inline |
| gesture `drop` | drag a card to a lane | not used | not used | not used | not used |
| gesture `drag` | not used | drag or resize a bar | not used | not used | not used |

`weight: main` actions are emphasised; `decline` actions are styled as
cancelling. Keyboard: `key` binds the action while its scope is selected.

## 7. Lens shape check

`CheckLens(page)` returns `ok` or the first problem:

| Lens | Problem code | When |
|---|---|---|
| board | `board_shape` | A root child is not a lane or a group of lanes, or a lane holds markup. |
| timeline | `timeline_shape` | A block is not a `bar` with a valid `span`. |
| item | `item_shape` | No `subject`, or the first block is not a `header`. |
| table | `table_shape` | No `facets.columns`, or a block is not a `row`. |

For a page that fails core validation, `CheckLens` returns the core error
code (core 12). On a problem the client renders the `list` lens and MAY log
the code.

## 8. Fixtures

`fixtures/*.json` hold one page per lens with its expected `outline` and
`check` result. Every client library in this repo runs them.
