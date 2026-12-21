# halyard-components vocabulary

Core: Halyard 2.0.

This vocabulary names the lenses, block types, markup kinds, link kinds,
decorations and action kinds that the `halyard-components` libraries draw.

`manifest/` defines every type and its props, one file per type: the
member types, which props are core and which are optional, and their
defaults. The Go and
TypeScript decoders and encoders are generated from it. This document does
not repeat the props. It adds the rules a manifest cannot state: page
shapes, meaning, drawing and fallbacks.

`manifest.released.json` is the last released manifest. `halyard diff`
compares the two and fails on a change that breaks readers (core manifest
spec, section 5). On a release, bundle the tree over it:
`halyard bundle spec/manifest spec/manifest.released.json`.

**Type names.** This document writes types by their short name, such as
`record@1`. On the wire every type has its full name (core 2.1):
`halyard-components.record@1`, and `halyard.entry@1` for the baseline.

**Rule of the outline.** Anything a user must see goes in the label and in
the props the outline draws (`text`, `fields`). Other props add drawing,
never information. For example, a record's dates are in its `span` prop
*and* in a `Dates` field.

## 1. Lenses

| Lens | Page shape | Drawn as |
|---|---|---|
| `board@1` | Root children are `group@1` markup. Either every root group holds blocks only, or every root group holds only `group@1` markup whose groups hold blocks only. | Columns of cards. A root group that holds blocks is a lane. A root group that holds groups is a swimlane row, and the groups in it are its lanes. With `layout` `wall`, the lanes wrap as a grid of panels. |
| `timeline@1` | `record@1` blocks with a valid `span`, optionally inside `group@1` markup. | A time axis with bars, group summary bars and `depends@1` arrows. The client owns zoom and scrolling. |
| `item@1` | `Page.subject` set. | A detail page of the item `Page.subject`: the lead, then the body in page order, such as a record of the item's fields, sections of fields and text, related lists and tabs. Leading `aside@1` markup goes to a side column when wide (section 11.9). |
| `table@1` | `record@1` blocks, optionally inside `group@1` markup. `Page.props.columns` lists the columns. | A table with optional group headings. |
| `nav@1` | Root children are `group@1` or `section@1` markup holding `record@1` blocks, as entries, and `group@1` markup nested up to 3 levels deep. A page lead may come first (see Lead below). | The menu page (core 10.6) as a sidebar: the switcher and presence on top, then headed lists of entries with icons and badges (section 11.1). |
| `calendar@1` | `record@1` blocks with a valid `span`. No markup. `Page.props.anchor`, when set, is a date. | A month, week or day grid of events (section 11.2). |
| `dashboard@1` | Root children are `group@1` markup, one card each. A group holds `metric@1`, `chart@1` and `record@1` blocks. | A grid of cards (section 11.3). |
| `thread@1` | `message@1` blocks, oldest first, optionally inside `group@1` markup, such as one group per day. Groups hold blocks only. A page lead may come first (see Lead below). | A conversation, oldest message at the top, under its lead (section 11.4). |

**Lead.** In every lens, a page may lead with blocks of type `text@1`,
`steps@1`, `presence@1` and `places@1`. They stand at the root, before the
body. Page forms may stand between them. The lead is not part of the lens
shape, so the shape check skips it. Any other block before the body, or a
lead type after the body has started, fails the shape check. A client
draws the lead above the lens body. In the lead, a `text@1` is view text
(section 15).

**Records.** One block type, `record@1`, serves every lens that lists
items. The lens decides how to draw it: a card on a board, a row in a
table, an event in a calendar, a bar on a timeline. A record may also
stand on an item page or in a `group@1` on a dashboard, where it is drawn
as a row or a card. An action selector of the form `{type: record@1}`
matches every record on the page. A server that targets some of them MUST
target them by class or id.

**Item pages.** On an item page no block is special by its position.
`Page.title` names the item, `Page.facts` hold its key facts, such as
its status (core 2.2), and page actions act on it, with `Page.subject`
as their subject (core 6.1). The item's own fields are an ordinary
`record@1` in the body, drawn where it stands like any record on the
page, with its field actions and its problems. When a page action
touches fields of the item, the record that holds those fields MUST have
the id `Page.subject`: the client takes the action's preconditions from
the block whose id is the subject (core 7), and files the action's
problems with it. A server SHOULD NOT offer such a page action while
that record is not on the page, such as when it is in a closed tab: the
client then has no tokens to send.

**Tabbed pages.** In every lens of this vocabulary, a page whose root
children, page forms aside, are all `tab@1` markup is a tabbed page. The client draws a tab
bar from the tabs and draws the open tab's children with the page's lens,
as if they were the whole page. The shape check applies to each tab's
children in the same way. Tabs do not nest: a `tab@1` root inside a tab
is ordinary markup for the lens. A closed tab may be empty markup; the
server fills it when the user opens it (for example through a navigation
action with `intent: replace`).

A page without a lens is drawn as the outline. A client that draws a lens
MUST still draw the outline when the page does not have that lens's shape.
`CheckLens` (section 6) decides the shape.

Every lens also draws the baseline types (core 17): `entry@1` wherever the
lens takes a block, `section@1` wherever it takes a heading, and
`related@1` links. The shape check accepts them. A `group@1` is not a
heading, so `section@1` does not stand in for it.

**Forms.** A root child of kind `halyard.form@1` (core 6.5) is a page
form, not part of the lens shape. The lens draws some page forms its own
way (section 5.1). It draws every other page form as the core client
draws a form, above its own content, in page order. A form deeper in the
tree is part of the shape like any other markup. A lens that draws such a
form where it stands draws it as the core client draws a form, with its
inputs, its buttons and autosave (core 6.5, 6.5.4).

## 2. Props

- `key`, `fields`, `text` (`record@1`): the facts of the item. A short fact such as a kind or a claim is a field; `looks@1` can colour it.
  A client draws them as the lens sees fit. Section 8 describes the
  decorations that add a state, a colour, an image or a look to a record
  (`tone@1`, `color@1`, `thumb@1`, `looks@1`, `icon@1`).
- `href` (`record@1`): an address the entry opens, honoured only by the
  `nav@1` lens (section 15). Every other lens ignores it.
- `fieldLinks` (`record@1`): a link per
  field key, such as a website, an email address or a record in another
  system. A client draws that field's value as a link to `href`. The
  first entry for a field counts. Presentation only: the value is in
  `fields`.
  - Only an `http` or `https` URL with a host, and a `mailto:` URL, are
    allowed. A client ignores any other `href`, such as `javascript:`,
    `data:`, `file:`, `//host` or a path. It also ignores an `href` longer
    than 2048 characters or with control or format characters. It then
    draws the value as text.
  - A field link comes from the data of a record, not from the server's
    own menu. So it follows the rule for Markdown links (section 12), not
    the rule for external entries (section 15): the client shows the full
    address and opens it only after the user confirms. The web client
    opens an `http` or `https` link in a new tab with no opener and no
    referrer, and a `mailto:` link in the mail app. A link element has no
    `href`, so a middle click or a drag cannot skip the question.
  - A field with no value draws no link.
  - When the field has an edit action (section 5), the value stays the
    edit control. The client draws the link as a separate open control
    after it.
  - A terminal shows the value followed by the address, or a mark in a
    table cell. It offers to open an `http` or `https` link, after
    asking, with the links of the block's Markdown. A client that cannot
    open a `mailto:` link shows the address only.
- `fieldTags` (`record@1`): coloured tags in
  the value of a field, such as the values of a multi-select. When a
  field has tags, the client draws them in order as coloured pills in
  place of the value text. Presentation only: the field value still holds
  the labels, joined by `, `, for the outline.
  - A field with more than five tags is drawn as its value text.
  - A tag with an empty label is ignored. Its `color` is a swatch
    (section 2.1).
  - Tags take the place of a field look (`looks@1`, section 8) and of a
    field link on the same field. A field link without tags keeps the
    field's look. The look's `icon` stays, since it is for the label.
- `markdown` (`text@1`, `message@1`): Markdown source. A client that
  renders Markdown uses it in place of `text`. Servers MUST also send
  `text` for the outline. Section 12 has the rules.
- `span` (`record@1`, `group@1`): ISO 8601 calendar dates (`YYYY-MM-DD`)
  or date-times with seconds and a zone (`YYYY-MM-DDThh:mm:ssZ` or
  `YYYY-MM-DDThh:mm:ss±hh:mm`). Seconds may have a decimal fraction
  starting with a dot. Reject nonexistent dates and hours outside 00–23
  before converting the offset. `end` is
  inclusive for dates. `progress` is 0 to 1, or -1 when unknown. On a
  group, `span` is the server's summary of the group. Clients MUST NOT
  compute it from the bars on the page, because the page may not hold
  every item the summary covers.
- `plan` (`record@1`): the planned window of the record, such as the
  baseline the work was planned in. It is a span with the same rules as
  `span`; its `progress` is ignored. Presentation only: the planned
  dates are also in fields.
  - A timeline draws the plan faint behind the bar, on the bar's row.
    The part of the bar before the plan's start or after its end is
    overrun. The client marks overrun with a texture, such as dots, and
    not with colour alone.
  - Hover or focus shows the planned dates and the overrun in days, such
    as "Ends 2 days after the plan".
  - The client ignores a plan that is not a valid span. It also ignores
    a plan of dates on a bar of date-times, and the other way round.
  - A calendar may ignore the plan. A drag changes `span` only: the plan
    stays where it is, also during the drag (section 3).
- `markers` (`record@1`): marks at moments on the record's row, such as a
  commit date. Each has `at`, `label` and `tone`. Presentation only: the
  dates are also in fields.
  - `at` is an ISO 8601 date or date-time, in the same form as `span`.
    A marker at a date stands at the end of that day, where work on that
    date is due. A marker at a date-time stands at that moment. The
    client draws no marker for any other value.
  - A timeline draws each marker as a flag or tick on the row, such as a
    flag with a line through the bar. `tone` colours it. `label` says
    what it marks, with the date, on hover, on focus and to assistive
    technology. It is plain text.
  - Markers may sit outside the bar. The client widens its axis to show
    them, as it does for the plan.
  - A calendar may ignore markers. A drag does not move them.
- `columns` (`table@1` page props): each row's `fields` entry with the
  matching `field` fills the cell.
- `count` (`group@1`, `tab@1`): the items in the markup that the
  user may see (core 15), or -1 when unknown. When it is larger than the
  number of blocks in the markup, the client shows how many are not on
  the page ("+12 more"). A `more` markup action, if present, loads them.
- `summary` (`group@1`): a formatted summary of the group, such as the sum
  of an estimate. The server computes it over what the user may see. The
  client shows it in the group header as sent and MUST NOT compute it.
- `relationList` (`group@1`) hints how an item lens can show a flat group
  of related records. `inline` puts linked titles beside the group label.
  `list` gives each record its own row with fields and places group actions
  underneath. Clients may use the ordinary group for either, and do so for
  unknown values. A record without a thumbnail or known `icon@1` can use
  the link symbol. An action with `props.icon` of `plus` or `unlink` can
  use a plus or cross with its action label as the accessible name. These
  hints never grant an action or change confirmation requirements.
- `collapsed` (`group@1`): the server's suggestion to draw the group
  closed until the user opens it. The user's choice holds for the life of
  the screen. An edit frame changes it only when it changes the prop. A
  group that holds an input block ignores it. The lens decides how a
  closed group looks.
  - `board@1`: a lane is drawn as a narrow strip with its label, count and
    summary. A swimlane heading ignores it.
  - `item@1`: a group inside a section is a sub-heading, and the rules
    below apply.
  - Other lenses ignore it.
- `collapsed` on a group inside a section of `item@1`: the item lens draws the group closed: its
  heading with a twisty (a disclosure triangle) and its count, without its
  children, until the user opens it.
  - Sibling groups fold together, as an accordion or one level of a tree.
    When one of them has `collapsed` set, each of them has a twisty, open
    or closed. When none of them has it set, they draw with no twisty.
    An open `inline` or `list` relation group stays open without a twisty.
    Nested groups are a tree: each level folds on its own.
  - The heading is a button that opens and closes the group. It tells
    assistive technology whether the group is open, such as with
    `aria-expanded`. Its count and markup actions stay next to it.
  - The user's choice holds for the life of the screen. An edit frame
    changes it only when it changes the prop.
  - A client ignores `collapsed` on a group whose subtree holds an input
    block (`halyard.input@1`). That group draws open with no twisty, and
    does not give its siblings one. Core 6.5 does not let a prop hide an
    input whose value is sent. A server SHOULD NOT send `collapsed` on
    such a group.
  - A group without a label is layout (core 4.6) and has no twisty.
  - The outline and the fallback `section@1` show the children.
  - A terminal marks a closed group with `▸` and an open one with `▾`.
    Enter on the heading opens or closes it; right opens it and left
    closes it.
- `layout` (`board@1` page props): `columns` draws the lanes side by side.
  `wall` wraps the lanes as a grid of panels, each with its cards in a
  list. Lane order is the same in both. A client that has no room for a
  wall draws columns.
- `navigate` (`item@1` page props): the reading aids the page offers, a
  list holding `contents`, `changes` or both. `contents` is a list of the
  page's sections; `changes` is a stepper over the changes in its
  `diff@1` blocks. Unknown values are ignored. The client builds both aids
  from the page it draws and draws them in its own chrome (section 11.8).
  Other lenses ignore the prop. A client without support ignores it too:
  the aids only move the view, so the page stays complete.

### 2.1 Recognition colours: swatches

Colour does two jobs. A **recognition colour** marks a value so people
spot it again, such as a tag or a status value. It has no meaning and no
order. A **tone** or a **scale** (section 2.2) carries meaning. The
design is in `spec/design/palette-slots.md`.

A swatch is a recognition colour on the wire: `{slot, of}`. `slot` is
the value's place in its set, 1 to 12; `of` is the size of the set, 1 to
12. The wire never names a colour. Each client draws slot `n` with entry
`n` of its own palette, in the variant for the user's mode (light, dark,
more contrast) and colour vision setting.

- A client reads a `slot` outside 0 to 12, an `of` outside 1 to 12, or a
  missing `of`, as slot 0: the neutral grey. A member of the wrong type
  takes its default (manifest 4), so a swatch never fails its block.
- The colour depends on the slot only. Slot 3 is the same colour in a
  set of 4 and a set of 10, so a growing set keeps its colours. `of` only
  tells the client that a set is larger than its palette keeps apart.
- The server MUST send the same swatch for a value wherever it shows it.
  It takes the slot from the order of the values in its schema, from 1,
  and adds new values at the end. A value past the 12th gets slot 0. The
  Go package `vocab` has `SlotOf`.
- A user may pick a slot for a value, such as the colour of a tag. The
  server offers the pick as a `choice` input with the values `1` to `12`
  and a `looks@1` that gives each choice its own slot, and checks
  the answer as any choice. A picked slot is sent with `of: 12`
  (`vocab.Picked`).
- A client SHOULD add a shape of its own to each slot when colour is not
  enough: a colour vision setting, Differentiate Without Color, a display
  with few or no colours, or a set larger than the palette keeps apart.
  It SHOULD NOT do so otherwise. Slot shapes never use tone icons.
- A swatch is never drawn as a tone: no tone icon, no emphasis by slot.

### 2.2 Tones and scales

**Tones.** One list of tones, everywhere a `tone` appears. Its values are
those of the core enum `tone` (core 17), which page facts use:

| Tone | Meaning | Icon |
|---|---|---|
| `neutral` | nothing to say (the default) | none |
| `info` | worth knowing | info |
| `active` | in progress | half-filled circle |
| `waiting` | held up, waiting on something | clock |
| `success` | done, or went well | tick |
| `warning` | needs attention soon, such as due or overdue | triangle with ! |
| `danger` | failed, blocked, or will do harm | cross in a circle; a terminal draws `!`, since a cross beside a value reads as "no" |

A client draws every tone other than `neutral` with its colour and its
icon, so colour alone never carries a tone: beside the label of a block,
a markup kind, a node or a marker; before a field value with a tone; and
beside a series name in a chart legend. `surface@1` and `shade@1` colour
a background and draw no icon; their content says what the state is.

**Scales.** A scale says where a value sits between two states, such as
a cell of a risk matrix or a count from none to many:
`{step, of, from, via, to}`.

- `of` is the number of steps, 2 to 9; `step` is 1 to `of`. Step 0, or
  a step or `of` out of range, means no colour.
- `from` and `to` are the tones of step 1 and step `of`. `via`, when not
  `neutral`, is the tone halfway.
- The client picks the colours. Lightness changes in one direction from
  step 1 to step `of`, so the order reads without colour; in dark mode
  the high end stands out. In the colour vision palette, good tones run
  to blue and bad tones to orange.
- The server MUST send the same `of`, `from`, `via` and `to` for every
  value of one field in one view, such as one column of a matrix card.
  `vocab.ScaleLooks` builds them.
- A scale has no icon. Its meaning, such as "high risk", MUST be in the
  value or the label.
- More than 9 values are grouped into bands first.

## 3. Drag

A `drag` gesture action carries `props.drag`, a `drag` struct:

```json
{"axis": "time", "mode": "move"}
```

`mode` is `move`, `start` or `end`. A missing axis reads as `time` and a
missing mode as `move`. An unknown mode means the client does not offer the
drag. A timeline or calendar client lets the user drag a bar and sends the
values `start` and `end` (ISO dates or date-times, the same form as the
span). It always sends both, including the end the gesture did not move.
The non-gesture twin sends no values (core 6.4); a server that needs them
answers `needs_input` with a page that asks for the dates (core 7.2).

A drag action and its twin SHOULD declare `"optimistic": "span"`, an
optimistic kind this vocabulary adds to the core ones (core 6.7). On a
submit, the client copies the subject block's `props.span`, sets `start`
to `values.start` and `end` to `values.end` when each is a string, and
keeps `progress`. The change does not apply, and the client waits for the
outcome, when the subject block is missing, it has no `span`, `values` has
neither `start` nor `end` as a string, or the result is not a valid span.
Only `span` changes: the `Dates` field, `plan` and `markers` keep their
values until the outcome arrives.

**Manual order.** A `drop` gesture action with `props.order` `manual`
lets the user order blocks by hand, on a board or in a table. When the
user drops a block, the client sends the value `before`: the id of the
block that now follows the dropped block in the target markup, or the
empty string when the dropped block goes last. The value is never the
dropped block itself. The non-gesture twin asks for the target only (core
6.4) and sends no `before`; the server then puts the block last. With
`"optimistic": "move"`, the client inserts the
block in front of the `before` block instead of appending it, and appends
it when that block is not in the target. The server stores the order and
the next page shows it. A table that is ordered by hand puts its rows in
`group@1` markup, since a drop needs a markup target; one group is enough.

**Placement choices.** A web user can activate the drag handle to choose
a permitted group, a visible neighbour or the end. On a manual-order drop
action, optional `props.positions` lists extra destinations, such as the
start of the next page. Each entry supplies the target markup ID in
`target`, display text in `label` and an opaque nonempty string in
`value`. Choosing it submits `values.position` instead of `before`. The
server verifies the offered destination against current order and scope.

**Grouping on a wall.** A drop action can offer `props.onto`, a list of
card block IDs. Dropping a single card on the middle half of another
offered card sends its ID as `values.onto` with that card's lane as the
target. The handle offers the same choice by name. The outer quarters
retain the ordinary lane or manual-order behavior. Multi-card drags
remain lane drops. The server checks source, destination, membership
and permissions before grouping. Joining an existing group or moving
back into a loose pile can use the existing lane drop.

**Copy on drop.** A drop action with `props.keep` `true` copies instead
of moving: the dropped block stays where it is, and the server adds what
the drop means to the target, usually a new block, such as a person
assigned to a question. A server MUST NOT declare `"optimistic": "move"`
on such an action, since the client would hide the kept block until the
frame arrives. The server
treats a drop that is already in effect as a no-op. A client that does
not know `keep` submits the drop the same way and draws the frame.

**Drop on item pages.** On an `item@1` page a block can be dropped on a
`section@1` or `group@1` entry that a drop action allows for it (core
6.4); layout markup and tabs are no drop zones. Dropping sends the block
as subject and the markup as target, with no values. The twin stays in
the block's actions. A pool of people beside a group per question, with
a `keep` drop and a remove action on each assigned block, gives
many-to-many assignment; the same shape without `keep` moves blocks
between groups (`spec/design/assign.md`).


## 4. Link kinds

| Kind | Meaning | Drawn |
|---|---|---|
| `depends@1` | `to` starts after `from` ends. | Timeline: an arrow from the end of `from` to the start of `to`. Elsewhere: listed with the selected block. |

Downloads are actions of kind `download@1` (section 19.2), not links.

## 5. Action placement

| Scope | Board | Timeline | Item | Table | Outline |
|---|---|---|---|---|---|
| page | toolbar | toolbar | toolbar | toolbar | toolbar |
| markup | lane header (a swimlane heading has no actions) | group row | section heading; a tab's actions above its panel while it is open | group heading | heading |
| block | card menu, Enter opens the first navigation action | bar menu | with the block | row menu | item |
| field | inline on the card field | tooltip | inline next to the field | cell; with `props.edit`, an input in the cell (section 5.2) | inline |
| gesture `drop` | drag a card to a lane (a group that holds no group) | not used | drag a block onto a section or group (section 3) | drag a row within or between groups (section 3) | not used |
| gesture `drag` | not used | drag or resize a bar | not used | not used | not used |

| Scope | Menu | Calendar | Dashboard | Thread |
|---|---|---|---|---|
| page | menu next to the switcher | toolbar, with the period controls | toolbar | toolbar |
| markup | section heading | not used | card header | group heading |
| block | entry: selecting it opens the first navigation action; other actions in its context menu | event menu, Enter opens the first navigation action | next to the block in its card | message menu |
| field | not used | tooltip | cell of the card table (section 11.3) | not used |
| gesture `drop` | not used | not used | not used | not used |
| gesture `drag` | not used | move or resize an event | not used | not used |

`weight: main` actions are emphasised. `decline` actions are styled as
cancelling. Keyboard: `key` binds the action while its scope is selected.

A field action is drawn as the field value itself when it is the field's
first field action: activating the value runs it. Other field actions stay
buttons. An edit usually opens a page with one input as a task (core 6.5),
or is a submit that the server answers with `needs_input` (core 7.2).

### 5.1 Page forms a lens draws

A lens draws these page forms (section 1) in its own controls. A **query
form** is a page form with an `open` form action (core 6.5.1); the lens
uses its first. A **submit form** is a page form with a `submit` form
action.

| Lens | Page form | Drawn as |
|---|---|---|
| `table@1`, `board@1`, `timeline@1` | A **toolbar form**: a query form whose inputs are all `text`, `choice`, `multichoice`, `date`, `number` or `boolean`, and that is not the period controls. | A toolbar above the table, the lanes or the timeline: a search box per `text` input, a sort menu for the sort input, and "+ Filter" with a popover per other input. A set filter is a chip. |
| `table@1` | In a toolbar form, the first `choice` input whose choice values name columns (`field` ascending, `-field` descending): the sort input. | The toolbar's sort menu, and sortable column headers. |
| `board@1`, `timeline@1` | In a toolbar form, the first `choice` input whose non-empty choice values all come in pairs `field` and `-field`: the sort input. | The toolbar's sort menu. |
| `table@1` | A submit form with one `text` input. | The "+ Add" row under the table, labelled with the form action. |
| `calendar@1`, `timeline@1` | A query form with inputs named `view` and `anchor`: the period controls. | The calendar or timeline header (section 11.2). |
| `calendar@1` | A query form with one `multichoice` input. | Source toggles as chips. |
| `thread@1` | A submit form with one `longtext` input and a `main` form action. | A composer under the messages. |
| `board@1` | A **lane form**: a submit form with one `text` input whose first `submit` form action has `props.lane` set to the id of a lane on the page (a `group@1` that holds no group). | The lane's quick add: an input at the foot of that lane, also in a swimlane cell. |
| `board@1` | A submit form with one `text` input whose first `submit` form action has `props.lane` set to the empty string: the **add-column form**. | A button with the form action's label after the last lane (with swimlanes, after the last lane of the first row). It opens the input. |

Each change of a query form control opens the form's query at once (text
after the user stops typing), as core 6.5.1 allows. A submit form sends
the values of its own inputs. A lens draws a form action's outcome as the
core client does, including `needs_input` (core 7.2).

**Lane forms.** `props.lane` is a string on a core `submit` action. Core
6.1 leaves the props of core kinds free-form, so this section defines it
and no manifest declares it. The client compares it with lane ids as an
exact string and never uses it as a path or a selector.

- Only the first lane form of a lane counts, and only the first
  add-column form. A client draws every other such form, and a form whose
  `props.lane` names no lane on the page, as the core client draws a
  form, above the lanes.
- The input's label is its placeholder. The form label is its accessible
  name, such as "Add a card to Ready".
- The server SHOULD give the form action `weight: main`, so Enter runs it
  in every client (core 6.5).
- Enter sends the form, unless the text is blank. A stored outcome clears
  the input and it keeps focus, so the user can type the next one. A
  refusal keeps the text and shows the problems under the input. While the
  submit waits, the input shows that it is busy and does not send again.
  A client MAY let Escape clear the quick add and close the add-column
  input.
- A collapsed lane draws no quick add until the user opens it.
- The form is still a page form: the outline, and a client that does not
  draw lane forms, show it as a form. A terminal board claims its lane
  forms (and only those), draws each quick add as a hint at the lane
  foot, and opens the form's box with a key: `n` for the focused lane,
  `+` for the add-column form. A page with any other page form is drawn
  as the outline, so no input is hidden (core 6.5).

### 5.2 Inline edit

A field action of kind `submit` whose `props.edit` is an object is an
**inline edit**. The table draws the field's cell as an input, and the
user edits the value in place. `props.edit` is an `edit` struct:

```json
{"input": "number", "min": "0", "max": "24", "step": "0.5"}
```

Core 6.1 leaves the props of core kinds free-form. As for `drag`
(section 3), this section defines how the input maps to values.
`manifest/structs/edit.json` declares the struct for documentation and
decoders; no type uses it.

- `input` is `text`, `number`, `date`, `choice` or `boolean`, as core
  6.5. A missing `input` reads as `text`. `choices` holds the values and
  labels of a `choice`, as core 6.5. `min`, `max` and `step` are number
  hints as core 6.5.3.
- Only the field's first field action counts (section 5), and only where
  it applies: the block's class lists the field in `edit` (core 6.3, fail
  closed). A cell without an applicable inline edit is drawn as before.
- The client draws the plain field action instead, as section 5 says,
  when `props.edit` does not decode, `input` is unknown, a `choice` has no
  choices, or the action has a `confirm`. So does a client that does not
  know `props.edit`. Its submit sends no values, and the server answers
  `needs_input` with a page that asks for the value (core 7.2).
- **Value.** The input starts from the field: its `raw` when it has one,
  else its `value`. For `choice` and `boolean`, the value is that of the
  first choice whose value equals `raw`, else whose label equals the field
  `value`, else whose value equals the field `value`. A `boolean` is
  checked when that value is `true`. A `choice` whose value matches no
  choice shows no pick.
- **Keep.** The user keeps the input as core 6.5.4 says: `text`, `number`
  and `date` on Enter or on leaving the cell, `choice` on a pick and
  `boolean` on each toggle. Typing alone never sends. Escape drops the
  draft. Enter during an input method composition keeps nothing. A frame,
  patch or outcome never sends.
- A keep sends the action when the value differs from the cell's
  effective value: the value of its last pending change, else its value on
  the confirmed page. The submit has the block as `subject`, the action's
  field as `field`, and `values` `{"value": v}`. `v` is a string shaped as
  in core 6.5.1: `true` or `false` for `boolean`, a choice value, a `date`
  as `YYYY-MM-DD`, and text or a number as entered. The empty string
  clears the value.
- **Hints.** Before it sends a `number`, the client checks it as it
  checks a `number` input: empty, or a number within `min` and `max` and
  on a `step` (core 6.5.3). A value that fails is not sent: the cell shows
  the problem and keeps the draft.
- **Optimism.** The server SHOULD give the action `"optimistic": "set"`.
  Core 6.7 then sets the field's `value` to `values.value` until the
  outcome arrives. With `touches`, the submit carries the block's tokens
  as for any field action.
- **Outcome.** `stored` clears the draft when it still equals the value
  sent. `refused` keeps the draft and shows the problems at the cell: a
  problem about the block at `/fields/<field>` or `/values/value`. A
  `stale` problem drops the draft, as core 6.5.4 says. `needs_input` opens
  its page (core 7.2).
- **Drawing.** The client shows at the cell a change that failed, and one
  that takes long to save, not by colour alone. It shows nothing for a
  stored change (core 6.5.4). The input's accessible name is
  the row label and the column label. A cell may look like text until the
  pointer is over it or it has focus (core 6.5.4).
- **Keys.** In a table drawn as a grid, up and down move to the inline
  edit of the same column in the row above or below. Left and right move
  to the previous or next inline edit of the row when the caret is at the
  start or the end of the text. Enter keeps the input and moves down.
  Moving keeps the input that loses focus.
- A terminal moves a cell cursor between the inline edits of the selected
  row with left and right, and marks that cell, such as between brackets.
  Enter edits the cell: a one-line prompt for `text`, `number` and
  `date` (a number that fails its hints asks again with the problem), a
  menu for `choice`, a toggle for `boolean`. A kept value that differs
  sends the action with `values.value`. The cell shows the value sent
  while it saves, with a mark when that takes long or failed.
- **Server.** The server reads `values.value` only. It checks it as any
  input value (core 7.1) and refuses a bad one with `invalid` at
  `/values/value`. It answers a submit without `values.value` with
  `needs_input`, or applies its own default.

### 5.3 Task ticks

A block action of kind `submit` on a `text@1` block whose `props.tick` is
`true` is a **tick**. The client draws the task items of the block's
`markdown` (section 12.1) as checkboxes, and a click on a box sends the
tick. Without a tick, the boxes are read-only.

```json
{"id": "tick", "kind": "submit", "label": "Tick a task",
 "scope": {"level": "block", "target": {"type": "halyard-components.text@1"}},
 "props": {"tick": true}}
```

Core 6.1 leaves the props of core kinds free-form. As for `drag`
(section 3), this section defines the values.

- Only the block's first tick counts, and only where it applies: the
  block's class lists the action id in `actions` (core 6.3, fail closed).
  The client leaves the tick out of the block's menu and buttons, since
  the boxes are its control.
- A tick with a `confirm` is not a tick: the client draws it as a plain
  block action. So does a client that does not know `props.tick`. Its
  submit sends no values, and the server answers `needs_input` with a
  page that asks which task to tick (core 7.2).
- **Values.** A click sends the tick with the block as `subject` and
  three values: `task`, the index of the task item in decimal (`0` is the
  first); `done`, `true` when the box is now ticked, else `false`; and
  `text`, the item's text as section 12.1 gives it.
- The client draws a box as a control only for a line that section 12.1
  counts as a task item, and sends that item's index. A box it draws on
  another line, such as in fenced code its own parser does not see, stays
  read-only. A client that cuts the source (section 13 or its own limit)
  draws every box read-only.
- **Optimism.** The client MAY show the new state at once. It keeps it
  until the outcome. On `stored` it keeps it until the block's Markdown
  changes; on any other outcome, or a failure, it shows the source's state
  again. No core optimistic kind is needed.
- **Outcome.** `refused` shows the problems at the block, as for any block
  action. `needs_input` opens its page (core 7.2).
- **Count.** A client MAY show how many task items are done, such as
  `2/5`, with the new states it shows. The accessible name of a box is the
  item's text.
- A terminal draws the boxes as text. `x` on the block lists its task
  items; picking one sends the tick, with the optimism above. Its core
  block menu keeps the plain tick.
- **Server.** The server reads `values.task` and `values.done`. It finds
  the task item by section 12.1 and sets its box: `x` when `done` is
  `true` (an `X` stays), a space when it is `false`. It refuses an index
  that is not a decimal or has no task item with `invalid` at
  `/values/task`, and a `done` that is neither `true` nor `false` with
  `invalid` at `/values/done`. It SHOULD refuse with `stale` when the
  item's text differs from `values.text`: the source changed since the
  client drew it. A box already in the asked state is stored unchanged.
  The Go package has `Tasks`, `TickTask`, `TickValues` and `TickAction`
  for servers.

### 5.4 Edit action

A block action whose `props.icon` is `edit` is the block's **edit
action**: it changes the block's own content, such as an item's
description.

```json
{"id": "body", "kind": "submit", "label": "Edit description", "key": "b",
 "scope": {"level": "block", "target": {"id": "body"}},
 "touches": ["content"], "props": {"icon": "edit"}}
```

Core 6.1 leaves the props of core kinds free-form. As for `props.tick`
(section 5.3), this section defines the value. Section 5.5 defines
`comment` for headings. A client ignores any other value of `props.icon`.

- Only the block's first edit action counts.
- Where a client draws a block's actions as buttons with the block, not
  behind a menu, it draws the edit action as an icon button with a pen in
  the block's top-right corner. The action's label is the button's
  accessible name and its tooltip, with the `key` hint. The key still
  runs the action while the block is selected (section 5). The web
  client shows the pen while the pointer is over the block or focus is in
  it, keeps it in the tab order, and keeps it in view while a long block
  scrolls.
- The block's other actions keep their place.
- Behind a menu, such as on a board card or a table row, and in a client
  that does not know `props.icon`, the edit action is a plain block action
  with its label. So is it in the terminal, which draws block actions in
  the block's menu.
- Where it is drawn as the pen, the edit action is not the block's title
  link, even when it is the first navigation action.

### 5.5 Comment action

An `open` action without `form`, scoped to `halyard.section@1` or
`group@1` markup, whose `props.icon` is `comment`, is the markup's
**comment action**: it opens the comments about that markup, for example a
`thread@1` page.

```json
{"id": "comments-recipients", "kind": "open", "intent": "task", "label": "2 comments on Recipients",
 "to": "/items/7/comments/recipients",
 "scope": {"level": "markup", "target": "part:recipients"},
 "props": {"icon": "comment", "count": 2}}
```

- `props.count` is how many comments there are: an integer, 0 or more. A
  client reads any other value as absent.
- The label MUST state the count, when there is one, and name the markup,
  so it makes sense in a menu and in a list of links.
- The count and the label MUST cover only comments the user may read.
- Only the markup's first comment action counts.
- `item@1` draws the comment action in the markup's heading row, as an
  icon button with a speech bubble: after the heading text, before the
  group's own `count`, and outside the button that folds the part. The
  label is the button's accessible name and, with the `key` hint, its
  tooltip. The bubble has a contrast of at least 3:1. Other lenses with a
  heading row MAY do the same.
- A `count` above 0 is drawn with the bubble, above 99 as `99+`. It is
  hidden from assistive technology, since the label states it. With 0 or
  no count, the client draws the bubble alone.
- It is never the navigation action that a dashboard card runs (section
  11.3).
- Elsewhere, such as in a menu, and in a client that does not know the
  value, it is a plain markup action with its label. So is it in the
  terminal.

## 6. Lens shape check

`CheckLens(page)` returns `ok` or the first problem:

| Lens | Problem code | When |
|---|---|---|
| `board@1` | `board_shape` | A root child is not a `group@1`, the root groups are a mix of groups that hold blocks and groups that hold groups, a swimlane holds anything but `group@1` markup, or a lane holds markup. |
| `timeline@1` | `timeline_shape` | A block is neither `entry@1` nor a `record@1` with a valid `span`. |
| `item@1` | `item_shape` | No `subject`. |
| `table@1` | `table_shape` | No `columns`, or a block is neither `record@1` nor `entry@1`. |
| `nav@1` | `nav_shape` | A root child is neither a `group@1` or `section@1` that holds only `record@1` and `entry@1` blocks and `group@1` markup, nor a lead block (see Lead in section 1). Or groups nest deeper than 3 levels (`vocab.MaxNavDepth`, `MAX_NAV_DEPTH`). |
| `calendar@1` | `calendar_shape` | The page has markup other than page forms, `anchor` is set and is not a date, or a block is neither `entry@1` nor a `record@1` with a valid `span`. |
| `dashboard@1` | `dashboard_shape` | A root child is not a `group@1`, or a group holds markup or a block other than `metric@1`, `chart@1`, `record@1` and `entry@1`. |
| `thread@1` | `thread_shape` | A root child is neither a `message@1` or `entry@1` block nor a `group@1` or `section@1` that holds only such blocks and is not a lead block. |

The check leaves out page forms and the blocks in them, and the lead
(section 1). Any other block before the body, or a lead type after the
body starts, fails the check of the lens. It
does not look at the order of messages or at prop ranges. A
client clamps values out of range (section 13).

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
send only types in the caps or the baseline (core 18.3).

`spec/manifest/` declares the fallback of every block, markup and link
type (manifest 6). A server runs core's type fallback over each page with
this manifest, so a provider builds pages in this vocabulary only. A
`record@1` falls back to `entry@1`. The manifest's expressions cannot join lists or write a part
only when a value is set, so they give a shorter entry for some types (see
each type's `fallback` doc). Go servers pass `vocab.Fallbacks` as code for
those steps (manifest 6.6) and get the entries in the table below.
The table gives the English labels and words of these entries. A server
that shows another language passes `vocab.FallbacksWith` a function that
returns `vocab.Labels` for the request's context.
`fixtures/fallback/` holds one page per type with both outlines.

| Type | Fallback |
|---|---|
| A block type | `entry@1` with the same label, a `Key` field when there is a key, the original fields and the text. A `record@1` keeps its fields, so a nav entry's badge shows in the outline, such as `Count: 4`. |
| `metric@1` | `entry@1` with a `Value` field: the value, the unit after a space, and the delta in brackets, such as `3.4 days (-0.6)`. |
| `chart@1` | `entry@1` with the chart's fields. |
| `flow@1` | `entry@1` with the flow's fields. When it has none, one field per edge: the label is the two node labels joined by ` to `, the value is the edge value. |
| `places@1` | `entry@1` with a `Current` field holding the selected option's label, then one field per option: the option's label and its path. |
| `presence@1` | `entry@1` whose text lists the names, separated by commas, with `(agent)` after an agent. |
| `message@1` | `entry@1` with an `Author` field holding the author's name, an `At` field when `at` is set, a `Reactions` field such as `+1 2, eyes 1` when there are reactions, and the text. An edited message adds `(edited)` to the text. |
| `diff@1` | `entry@1` whose text shows the change: equal hunks as they are, deleted text as `[-text-]`, inserted text as `{+text+}`. |
| `steps@1` | `entry@1` with one field per step: the step's label and its state, `done`, `current`, `next` or `todo`. The manifest declares this fallback in full. |
| `qr@1` | `entry@1` with the original value as plain text. |
| `diagram@1` | `entry@1` listing nodes. The Go adapter also lists connections by endpoint name. |
| `clusters@1`, `matrix@1` | `entry@1` with one field per item. The Go adapter resolves destination ids to labels. |
| `flashcard@1` | `entry@1` with the same label, a `Front` field with the front and a `Back` field with the back, both as Markdown source. The manifest's own fallback puts the front and the back in the text instead, a blank line between them. The fallback shows the back at once. The web, Swift and terminal clients draw the block itself (section 11.10). |
| `log@1` | `entry@1` whose text holds the lines, one per line, after a line `(N earlier lines)` when `dropped` is more than 0. A `Status` field says `running`, `succeeded` or `failed`. |
| `group@1`, `tab@1`, `aside@1` | `section@1` with the same label. An unlabelled `aside@1` gives an unlabelled section: layout. |
| `depends@1` | `related@1` with the label `depends`. |
| `changes@1` | `entry@1` with one field per row: the row's label, and `from → to` as its value. The linked `multichoice` input stays a plain input. |
| A lens | No lens, when the client lacks the lens or any type on the page. |
| A decoration | Removed (core 20.2). Nothing takes its place. |
| `copy@1` | None. The server leaves the action out (core 18.3), so the page also shows what it copies. |
| `download@1` | None. The server leaves the action out, or sends an `open` action to a page that lists the files another way. |

Block ids, classes, tokens and the outline tree stay the same. Core
rewrites action selectors (manifest 6.5): a selector that names a type the
client lacks names its fallback, unless the selector would then match
other items, such as when a type selector for `record@1` would match every `entry@1`.
Such a selector, and a `{props.N}` placeholder whose prop the fallback
drops, match nothing. Servers that want an action to work for every
client target it by block id or class, and put ids, not props, in `to`.
Decorations that no longer apply are dropped.

## 8. Decorations

A decoration is presentation only (core 20). A client may always ignore
one, so a page must make sense without it. `surface@1` and `shade@1`
apply to every block and every markup kind. So do `tone@1` and `color@1`.
`thumb@1` applies to `record@1` blocks and to pages (core 20.4) only. `icon@1` applies to `record@1` and `text@1` blocks and `tab@1` markup only. `looks@1` applies to
`record@1`, `halyard.input@1`, `flow@1` and `chart@1` blocks only (section 8.1).
`verdict@1` applies to `halyard.input@1` blocks only (section 8.3).
`implied@1` applies to `halyard.form@1`, `halyard.section@1` and `group@1` markup only (section 8.4).

- `surface@1` puts a surface under the item. `variant` is `plain` (no
  background or border), `card` (a raised panel), `well` (a sunken
  panel) or `pill` (a small rounded badge around a short text, such as a
  status beside a page title). `inset` is the space between the edge and the content; a pill
  ignores it. `tone` colours the background and the border, from the tones of section 2.2.
  A pill starts with a dot in its `tone`, grey for `neutral`. That dot
  is the only tone mark the pill shows: the item's own `tone@1` icon is
  not drawn. A client MAY keep that icon's text for assistive
  technology, as the web client does. A server that wants a pill to show
  a state sets it as the pill's `tone`, and, as for `tone@1`, also puts
  the state in the text.
- `shade@1` tints the item for emphasis. Its `tone` uses the tones of
  section 2.2.
- `tone@1` draws a state as a colour and an icon beside the item's label,
  such as `danger` for a blocked item. Its `tone` is from the one tone
  list of section 2.2; an unknown tone reads as `neutral`, which draws
  nothing. The state must also be in the label or in a field, because a
  client may ignore the decoration. A client drops it on layout markup. On `group@1` it colours the group's
  heading.
- `color@1` gives the whole item a recognition colour, such as the colour
  of a bar or an event. Its `color` is a swatch (section 2.1). The colour
  has no meaning and no order: `tone@1` and the fields carry the meaning.
  - `thumb@1` draws a small image before the label of a record, such as a
  picture of an attached file. Presentation only: the label still names
  the item. Its `path` is a server path that starts with one `/` and
  passes the core 10.1 path rules.
  - The client loads it as a Markdown image from a server path
    (section 12): from the server with the user's credentials. It MUST
    NOT load an image from any other source. It ignores any other value,
    such as an `http` URL, `//host`, `data:` or `javascript:`. It also
    ignores a value longer than 2048 characters or with white space,
    control or format characters.
  - The client draws it small, such as 32 by 32 points, scaled to fit and
    not cropped. It is not a link: a click on the record does what it did
    before.
  - When the image fails to load, the client draws nothing in its place.
  - A terminal draws no thumbnail, nor does a client that does not load
    Markdown images.
  - On a page, it draws the image before the page's title where the title
    heads the screen (core 20.4), such as a logo next to "LISS panel" in
    a phone's navigation bar. On the menu page, it goes before the name of
    the app at the head of the menu. The same path rules apply. The image
    is as high as a line of the title and at most 3 times as wide, scaled
    to fit and not cropped. It comes after a back button, is not a link,
    and has no text of its own: the title names the page.
- `icon@1` draws a symbol before the label of a `record@1`, such as a
  sidebar entry, of a `tab@1`, or before the text of a `text@1`. Its `name` is from the icon set (section 10). A client
  draws no icon for an unknown name.
- `looks@1` says how parts of the item look, by key. Its `looks` is a
  list of `look` structs: a `key`, and a recognition colour (`color`, a
  swatch, section 2.1), a tone (`tone`) or a place on a scale (`scale`,
  section 2.2). On a record, `key` is a field key, and the look applies
  to the value of that field. On an input, `key` is a choice value
  (section 8.1). On a `flow@1`, `key` is a node id, and on a `chart@1` it
  is a series label (section 11.3, 11.6). A tone other than `neutral` wins over a scale, and a
  scale with a step wins over a swatch. The first entry for a key counts.
  A client reads at most 200 entries. Presentation only: the value is in
  `fields`, and a client may ignore the look.
  - On a record, a look may also have an `icon`, a name from the icon set
    (section 10). It stands for the label of the field: a client that
    draws the label beside the value draws the icon in its place. The
    label stays the accessible name of the icon, and is its tooltip where
    the client has tooltips. The icon works with any other look of the
    value, and with a field link or tags.
  - A client draws the label when it has no icon of that name, or when
    another field it draws on the same record has the same icon: the icon
    alone would not tell the two apart.
  - A client ignores the icon where it draws no label beside the value,
    such as in a table cell, and on an input, a flow and a chart. A
    terminal always draws the label, because it has no separate text for
    assistive technology.
  - A server uses it only where the icon and the value are clear together,
    such as a person icon before a person's name. The field needs a key.
    A key alone does not make a field editable (section 5).
- `verdict@1` marks choices of an input as right or wrong, by choice
  value (section 8.3).
- `implied@1` says that the label of its markup is clear from what is
  around it (section 8.4).

`shade@1` replaces the `highlight@1` markup kind. To emphasise a range,
put `shade@1` on the markup that spans it.

What a decoration covers depends on the lens:

| Lens | Block | Markup |
|---|---|---|
| Outline | The block's box. | The whole section, heading included. |
| `board@1` | The card. | A lane: the whole column. A swimlane heading: the whole swimlane. |
| `item@1` | The block. | The whole section or group. A tab: its panel, not its button. |
| `table@1` | The row. | The group's heading row. |
| `timeline@1` | The row's label. | The group's label. |
| `nav@1` | The entry's row. | The whole section, heading included. |
| `calendar@1` | The event. | Not used: a calendar has no markup. |
| `dashboard@1` | The block inside its card. | The whole card. |
| `thread@1` | The message. | The whole group, heading included. |

The table and timeline draw rows on a shared grid, not as one box. There a
decoration colours the row and has no inset.

The web client draws `surface@1` and `shade@1`. Of the two, the terminal
client (`go/tuilens`) claims only `surface@1`, and draws it on `text@1`: a
`card` or a `well` as a bar at the left, with the bar and the title in its
tone, and a `pill` as a dot in its tone before the text. It ignores a surface
elsewhere. The demo client (`go/tui`) claims it too, and draws it as a rule
under a lane's title. Neither claims `shade@1`, since a terminal cannot tint
a region.

The demo board puts a `well`, `danger` surface on the Blocked lane.

### 8.1 Coloured choice values

`looks@1` on a `halyard.input@1` of input type `choice` gives the values
a recognition colour, so the chosen value looks like the tag that
`looks@1` draws for the same value in a field view. Each `look` has:

- `key`: a choice value of the input;
- `color`: a swatch (section 2.1). An entry without one is ignored.

Only the swatch counts on an input. `tone` and `scale` are ignored: the
core 20.5 hook returns a colour, and a tone needs its icon.

```json
{"id": "in:status", "type": "halyard.input@1", "label": "Status",
 "props": {"name": "status", "input": "choice", "value": "open",
           "choices": [{"value": "open", "label": "Open"}, {"value": "done", "label": "Done"}]},
 "decor": [{"name": "halyard-components.looks@1",
            "props": {"looks": [{"key": "open", "color": {"slot": 1, "of": 2}},
                                {"key": "done", "color": {"slot": 2, "of": 2}}]}}]}
```

Core 20.5 sets the rules: the client colours only the chosen value of the
core control, and the label, the list, the keys and keeping stay the core
control's. The first entry for a value counts. An entry for a value the
choices do not have is ignored, and so is the decoration on any input
whose `input` is not `choice`. A server sends it only when the client's
caps include it (core 20.2). The Go package `vocab` has `Looks`,
which builds it. The same decoration serves a slot picker (section 2.1).

Each client takes the colour from its palette module, the one place that
turns a slot into a colour:

- Web: the token `hyc-s<slot>`. `style.css` defines `--hyc-s<slot>-bg`
  and `--hyc-s<slot>-fg` for every mode. The closed select draws as a
  tag; the open list stays plain.
- SwiftUI: the slot's colour for the current mode. iOS tints the shown
  value; macOS and a read-only input show a dot in the colour.
- Terminal: in the row of choices of the edit form, the chosen label,
  still in brackets, on the slot's background with its text colour. The
  field's row on the page shows the label without colour.

### 8.3 Right and wrong choices

`verdict@1` on a `halyard.input@1` marks choices as right or wrong after
grading, such as the answers of a practice test. Its `marks` is a list of
`mark` structs:

- `key`: a choice value of the input;
- `mark`: `correct` or `incorrect`.

```json
{"id": "in:answer", "type": "halyard.input@1", "label": "Your answer",
 "props": {"name": "answer", "input": "halyard-components.radio", "value": "a", "readonly": true,
           "choices": [{"value": "a", "label": "Progesterone"}, {"value": "b", "label": "Testosterone"}]},
 "decor": [{"name": "halyard-components.verdict@1",
            "props": {"marks": [{"key": "a", "mark": "incorrect"}, {"key": "b", "mark": "correct"}]}}]}
```

- It has no box. The control of the input draws it (core 6.5): in this
  vocabulary, the `halyard-components.radio` control (section 18). A
  client claims it in its caps only when it has that control. A client
  without the control ignores it, and so does any other control.
- The first entry for a key counts. A client reads at most 200 entries.
  An entry whose `mark` is not listed, or whose `key` is not a choice
  value, is ignored.
- It shows the answer. A server MUST NOT send `correct` before the answer
  is final, such as before the user has handed in. Send it only with the
  input `readonly`, or on a page where the answer can no longer change.
- While the user may still try again, a server MAY mark as `incorrect`
  only the choices that the user tried and was told are wrong.
- Presentation only: a client may ignore it. The server also puts the
  verdict in text on the page, such as a `text@1` with `tone@1` that
  says which answer is right.
- A server sends it only when the client's caps include it (core 20.2).
  The Go package `vocab` has `Verdict`, which builds it, and the
  constants `MarkCorrect` and `MarkIncorrect`.

Each client marks a choice in two ways, so the mark does not rest on
colour alone:

- Web: the row takes the success or danger tone, and ends in a text
  glyph, ✓ or ✗, which forced colours keep. The glyph is hidden from
  assistive technology, which reads "correct" or "incorrect" in the
  user's language instead.
- SwiftUI: the row takes the success or danger tone and ends in the
  symbol `checkmark.circle.fill` or `xmark.circle.fill`. The row's
  accessibility value is "correct" or "incorrect".
- Terminal: the row takes the success or danger colour, and ends in ✓ or
  ✗, which stay where the terminal shows no colour.

### 8.4 Implied labels

`implied@1` says that the label of a form, a section or a group is clear
from its content and its surroundings (core 20.6). It has no props.
`item@1` then draws no visible label for that part, and neither do the
forms on its page and the parts in them. Everywhere else the label is
drawn.

```json
{"id": "form:review", "kind": "halyard.form@1", "label": "Request a review",
 "decor": [{"name": "halyard-components.implied@1"}]}
```

Use it for a form that must have a label to have buttons (core 6.5), or
for a part of a long form whose inputs already say what it is about. A
server MUST NOT use it on a label that states a fact, a state or a warning
the page shows nowhere else. `vocab.Implied` builds it.

- The label stays available to assistive technology as a heading. It is
  also still the accessible name of a form, the label of its entry in the
  contents (section 11.8) and the name in messages. For section 11.8 the
  heading counts as drawn.
- The client leaves out the label text only. The tone mark, the count, the
  summary, the actions and the problems of the heading stay.
- The client draws the label after all when the part has a twisty
  (section 2, `collapsed`), since the label is its control. It also does
  when an input in the form has the same label after trimming, since the
  input then shows no label of its own (core 6.5).
- A form label that equals the label of its section or tab is left out
  only when that label is drawn.
- Web: the heading is visually hidden. It becomes visible while it has the
  focus of a keyboard user, such as after a choice in the contents with the
  keyboard.
- SwiftUI: an element without a visible form has the label and the header
  trait.
- Terminal: not drawn, so the label stays. A terminal has no separate text
  for assistive technology.

### 8.2 Palettes

`spec/palette.json` is the reference palette: per slot, tone and mode a
tag background, a text colour and a strong colour for dots, bars and
lines, and the anchors and lightness segments of scales. Every client
generates its tables from it (`go generate ./palette` in `go/`), and the
Go package `palette` tests the rules of `spec/design/palette-slots.md`
section 6: text at least 4.5:1 on its tag and on the page (7:1 in more
contrast mode), the first 6 slots of the colour vision palette at least
8 apart (CIEDE2000) under simulated protanopia and deuteranopia, and
scale steps at least 5 L* apart in one direction.

| | Colour vision | More contrast | Light and dark | No colour |
|---|---|---|---|---|
| Web | host option `colorVision: "safe"` | `prefers-contrast: more` | the host theme | `forced-colors: active` |
| SwiftUI | app option; Differentiate Without Color adds shapes | `colorSchemeContrast == .increased` | `colorScheme` | system filters |
| Terminal | option `--palette safe` | none | detected background | `NO_COLOR`, monochrome |

## 9. Fixtures

`fixtures/*.json` hold one page per lens, an outline page, pages that use
the block and markup types inside another lens or the outline, and pages
that fail the shape check, each with its expected `outline` and `check`
result. Every client library in this repo runs them.

`fixtures/widgets/*.json` hold the gallery app: one page per kind of
block or widget of the Vue app of rela, in the same format, with a `group`,
a `status` and the types that `covers` it (`gallery/INVENTORY.md`). The
clients run them as well.

## 10. Icons

The `icon@1` decoration `name` names a symbol from this set:

`archive`, `bell`, `board`, `bug`, `calendar`, `chart`, `clock`,
`dashboard`, `document`, `flow`, `folder`, `home`, `inbox`, `link`,
`list`, `lock`, `plus`, `search`, `settings`, `star`, `table`, `tag`,
`timeline`, `trash`, `user`, `users`, `version`.

Each client maps the names to its own symbols. A client draws no icon for
an unknown name or a name it has no symbol for. Adding a name to the set
does not break readers.

## 11. Types

### 11.1 Menu

The `nav@1` lens draws the menu page (core 10.6) as a sidebar, or, with
`placement: top`, as a bar at the top of a wide window. It draws a
`record@1` as one sidebar entry: icon (`icon@1`),
label and, at the end, badges. Each non-empty value in the record's
`fields` is a badge. Its accessible name is "label: value". `looks@1`
can colour a badge per field key with a tone. The entry's `tone@1`
colours the entry and its badges.
Selecting the entry runs its entry action (core 10.6). Its other actions
go in a context menu. The current entry follows core 10.6; the client
updates the mark on every navigation.

The actions of a labelled section go in a menu at the end of its heading's
line, named after the section. The terminal offers them in its action
menu.

A `group@1` inside a section or group of a `nav@1` page indents its
entries one level. At most 3 levels are allowed (`vocab.MaxNavDepth`,
`MAX_NAV_DEPTH`); deeper nesting fails `nav_shape`. A nested group's
label, when it has one, is a sub-heading. Without a label it only
indents.

A main entry (core 10.6) is a record whose entry action has weight
`main`, such as a tab on a phone (17.1). Unlike core, the `nav@1` lens
does not honour a main entry in a nested group, or one with an `href`
(an external link, 15).

A page action (scope `page`) of kind `open` and weight `main` on the menu
page, such as "New task", is a quick action. A phone shows at most 3, with valid paths, on the Home
tab (17.1).

**Top bar.** With `placement: top`, a wide web window draws the menu
page in one row at the top instead of in the sidebar: the app's name or
the `places@1` switcher, then the menu, then the app's own controls. Each
labelled section is a dropdown named after it, holding its entries, nested
groups as sub-headings and indents, and the section's actions at its foot.
The section with the current entry is marked. The entries of an unlabelled
section sit in the row; an unlabelled last section sits at the end of the
row. When the row does not fit, the whole menu collapses into one Menu
dropdown that shows it as in the sidebar. Since a screen may name its own
menu page (core 10.6), the placement can differ per screen. A narrow
window, a phone (17.1), the terminal and the SwiftUI clients ignore it.

`places@1` is a choice between places, such as spaces. In the `nav@1`
lens the client draws it in the head of the sidebar, and draws the rest of
the lead below it. When the menu page (core 10.6) has a `places@1` in its
lead and the client draws the page as a sidebar, the switcher takes the
place of the app's name at the head of the sidebar (core 10.6, "Head").
The name shows once, not as a row above the switcher. The menu page's
decorations, such as a logo, go before the switcher (core 20.4), and the
page actions' menu follows them. A client that offers to hide the sidebar
puts that control on the same row. A menu page without `places@1` keeps
the app's name and leaves out its own title there. On a phone the
switcher is the title menu instead (17.1). The client draws
it as a picker showing the selected option's label, or the block's label
when `selected` is -1 or out of range. Choosing another option opens the
option's `path` as a new stack bottom: the client replaces the whole stack
with that path, as for a menu entry (core 10.6). Before it replaces
a stack that holds a form with unsaved edits, it asks the user. The client
does not offer an option whose path breaks the core 10.1 path rules.

`presence@1` shows the people present, such as others viewing the page, as
a row of initials or pictures. The name and `detail` show on hover or
focus. An agent is marked as automated. When the row has no room, the
client shows the first people and a count of the rest.

### 11.2 Calendar

A calendar draws its `record@1` blocks as events. A span of two dates is an
all-day event across its days, both ends included. A span of two
date-times is a timed event; when it crosses midnight it covers each day
it touches. The client takes days, hours and today in the time zone it
formats instants in (core 10: the shell's `timeZone`, else the starting
zone, else the device's). A timed event dragged to another day keeps its
time on that zone's clock, also across a DST change. Events use the same
tones and fields as bars on a timeline. In month view a timed event is a line
with its start time.

The page query holds `view` (`month`, `week` or `day`) and `anchor` (an
ISO date inside the period). The server reads them, builds the page for
that period and sets the page props to the values it used, so the props
echo the query. An empty `anchor` means today. The server sends the bars
that overlap the period. The client draws only that period and cuts bars
at its edges. The client does not build calendar paths: the server sends
the period controls: a page form with `view` and `anchor` inputs and an
`open` form action (section 5.1), and page actions that open the previous
and next period. The client draws them in the calendar header.

### 11.3 Dashboard

A dashboard is a grid `Page.props.columns` wide (1 to 4). Its root
`group@1` markup fills the grid row by row in page order. Each group is
one card. A card spans the columns of its `colspan@1` decoration, read
for the wide class and clamped to the grid. A card that does not fit in
the rest of a row starts a new row. On a narrow screen a client MAY use
fewer columns and keeps the order. A terminal draws one column. A card
draws its label as a header, its `tone@1` on the header, and its blocks
in order.

**Card tables.** A card whose blocks are all `record@1` is a **card table**:
a compact table with a title column of row labels, then one column per
field key in the order the keys first appear, headed by that field's
label (else its key), at most 50 (section 13). A field without a key, or
whose value equals the row label, is not a column.

- A field action applies to the cell of its field, as in `table@1`
  (section 5), and only where the row's class lists the field in `edit`
  (core 6.3, fail closed). The first one is drawn as the cell value:
  activating the value runs it. An `open` action with a URL is a link.
  Other field actions stay buttons. A card table has no inline edits
  (section 5.2): it draws such an action as a plain field action.
- A cell without an applicable field action draws its value as text.
  `looks@1` colours the value, as in a table.
- The accessible name of a cell's link holds the row label, the column
  label and the value, such as "High, Ready: 3".
- A terminal draws a card table as lines under the card header. Left and
  right move a cell cursor between the cells of the selected row that
  have a field action, and mark that cell, such as between brackets.
  Enter runs the cell's first field action.

A **matrix** is a card table of counts, such as items by priority and
status: one `record@1` per value of one property, and one field per value of
the other, with the count as the value. The server sends one `open` field
action per column whose `to` holds the filtered list's path, with `{id}`
or `{props.<name>}` for the row's value (core 6.6), or one action per
cell targeting the row's id. It lists in each row class's `edit` only the
fields of non-empty cells, so an empty cell is plain text. It MAY shade
the cells with `looks@1` scales (section 2.2): one scale per column,
such as `neutral` to `info` over count bands, or `success` via `warning`
to `danger` for a risk matrix, with step 0 for an empty cell. The count
stays in the value. A cell coloured by its state takes a tone instead.

`metric@1` is one value: `value` large, `unit` after it, `delta` smaller
next to it. The decoration `tone@1` colours the value and the delta. The server formats
all three. The client never parses or computes them.

`chart@1` draws its `series` to answer one question, named by `shows`:

- `compare` (the default): which values are larger or smaller. The client
  draws grouped bars: a group per x value, one bar per series.
- `parts`: how a whole divides. With one series the client draws a pie:
  each point is a slice labelled with its x, and points with a y of 0 or
  less are not drawn. With more series it draws stacked bars: one bar per
  x value, the series stacked in order.
- `trend`: how values change in order. The client draws one line per
  series, points in order.

`shows` says what the chart means, not its shape. The client picks the
form. A terminal MAY draw any form as bars or as text.

Points of different series line up by equal `x` strings. The client keeps
the order of series and points, and never sorts, sums or fills gaps.
`unit` labels the y axis. `fields` hold the same data as text, for the
outline and screen readers. A client that cannot draw the chart draws the
fields. A series has no tone. `looks@1` on the chart colours series, keyed
by series label, with the same precedence as for flow nodes (section 11.6).

### 11.4 Thread

`message@1` is one message. Its `author` is a `person` struct: `name`, `detail` and `agent`, as in `presence@1`. The client draws the author's name, marks an agent author (the web client with the word "automated", the terminal with "(agent)"), draws the time `at` in
the user's time zone (a relative time is allowed), and the Markdown, or
the text when there is no Markdown or the client renders none. An
`edited` message shows that it was edited. `reactions` show as chips with
their label and count; the user's own (`mine`) are marked. The client
changes a reaction only through an action the server sends.

A thread shows messages in page order, which is oldest first. The client
does not sort by `at`. On the first draw it shows the end of the thread.
When an edit frame adds messages, the client follows them only when the
user was at the end.

The lead of a thread, such as the `steps@1` with the states of the
session the thread decides, is drawn above the conversation and does not
scroll with it. A terminal draws it as the first rows.

### 11.5 Tabs

The `tab@1` children of one parent form one tab bar, in page order, drawn
where the first of them is. Each tab shows its label and, when it is 0 or
more, its `count`. One tab is open at a time: the first with `open`, or
else the first tab. The client draws only the open tab's children, under
the bar. The user's choice holds across edit frames while a tab with that
id is on the page. An empty tab is still a tab. A client without room for
a bar MAY draw the tabs as a choice list.

### 11.6 Diff, log and flow

`diff@1` shows a change the server computed. `hunks` come in order:
`equal` text as it is, `insert` text marked as added, `delete` text marked
as removed. Marks do not rely on colour alone, for example underline and
strike-through. A client may show the hunks as they come, or rebuild the
text before the change (equal and deleted hunks) and after it (equal and
inserted hunks) and draw its own diff of the two: a word diff for `format`
`text`, and for `markdown` both texts rendered as Markdown (section 12)
with added and removed words and blocks marked. A client that draws its
own diff bounds the work, and shows the hunks as they come when a bound is
reached.

`log@1` shows the output of a job in a fixed-width face. `lines` are the
last lines, oldest first. When `dropped` is more than 0, a line above
them says how many earlier lines are not shown. `state` is `running` (the default), `succeeded` or `failed`. The client
draws `running` with a running mark (web: a spinner, "Running" and the
`active` tone), `succeeded` as finished (web: `success` tone, "Finished")
and `failed` as failed (web: `danger` tone, "Failed"). An unknown state
reads as `running`. Lines are plain text: the client shows no
terminal colours and removes control characters. When an edit frame
replaces the lines, the client keeps the view at the end when the user was
there.

`flow@1` is a weighted flow diagram, such as a sankey. Nodes sit in
columns by their longest path from a node without incoming edges. Each
edge is a band whose width follows its `value`. An edge whose end is not a
node, whose value is 0 or less, or that closes a cycle, is not drawn.
`fields` hold the same data as text. A node has an `id` and a `label`, and
no colour of its own. `looks@1` on the flow colours nodes, keyed by node
id: a tone other than `neutral` wins, else the swatch slot, else the
default slot by position.

### 11.7 Steps

`steps@1` shows steps in order, such as the states of a session, the
pages of a wizard or the states of a flow. Each step has a `state`:

- `done`: the step is behind. The client marks it with a tick.
- `current`: the step the item is at. The client emphasises it and
  marks it as the current step for assistive technology, such as
  `aria-current="step"` on the web.
- `next`: a step the current step can lead to. The client hints it, such
  as with a dashed marker.
- `todo`: any other step. This is the default.

The server decides every state. The client keeps the order of the steps
and never marks a step as done because it comes before the current one.
With `numbered`, the marker of each step that is not done holds its
number, as in a wizard. Marks do not rely on colour alone. The client
draws the steps as a bar and wraps or stacks them when the bar does not
fit. A terminal draws one line, such as `✓ Proposed → ● Discussing → ○
Decided`, and wraps between steps.

**Form sections.** An optional `sections` list pairs each step with the
ID of a different labelled section directly inside the same form. Put
the steps block before those sections and outside them. Use at most one
such block per form, with no step links. The web client presents a local
wizard. Its current step starts at the server's current step, or the first
applicable one. Navigating among sections does not submit, mark a step done
or create another draft. It skips a section when all its inputs are hidden
and reveals the first section with a new validation problem. Inputs
outside the named sections stay visible. A client without this behavior
draws the complete form. Invalid mappings leave sections visible.

**Step links.** A block action applies to the whole block, so it cannot
open one step. A step that is a link has a `path` instead.

- The client opens the path as Halyard navigation, as it opens a Markdown
  link to a server path (section 12) or an action `to`. The server checks
  access when it answers the page, as for any page.
- The path must start with one `/` and pass the core 10.1 path rules. The
  client draws a step with any other path as text, such as a
  `javascript:` URL, `//host`, `/\host` or an `https` URL. It never opens
  a step path outside the client.
- A terminal offers the step links with the other links of the block.
- The fallback to `entry@1` drops the paths. A page that must let every
  client move between steps also sends page actions, such as Back and
  Next.

**Loops and branches.** A flow with loops or branches still draws as one
line of steps, in the order the server sends. The server also lists the
transitions in a field of another block, such as the item's record, so
the outline shows them.

### 11.8 Reading aids

An `item@1` page with `navigate` (section 2) offers two aids for long,
dense pages, such as a review of a new version: a list of its sections
(`contents`) and a stepper over its changes (`changes`). The server only
says which aids the page offers. The client builds them from the page it
already holds, so they never drift from it.

**What counts.** Both aids read the page body as the client draws it.

- Only drawn children count: the open tab's children, not those of
  closed tabs. A collapsed `group@1` counts; moving into it opens it.
- The client counts again after every frame that changes the body (full
  page, patch and edit frames, core 9) and when the user opens another
  tab. It counts at most once per 250 ms.

**Contents.**

- Entries are `section@1` and `group@1` markup with a label that is not
  blank after trimming, two levels deep. `tab@1`, forms and
  layout markup add no entry. The contents skip `aside@1` markup and
  everything it holds (section 11.9). The children of markup that adds no entry
  count at their parent's level. A labelled group below the second level
  adds no entry.
- A first-level entry with children is a heading over them. The user can
  choose a heading too.
- An entry is **changed** when its markup holds a `diff@1` with an
  `insert` or `delete` hunk. The client stresses it, for example in bold,
  and tells assistive technology. A terminal adds a marker such as `•`.
- The client marks the current entry. Where it tracks what is on
  screen, the current entry is the last entry whose heading is above a
  line near the top of the view; the web puts the line a third of the
  way down. On a page that scrolls, the line moves to the bottom of the
  view over the last screenful, so the last heading in view is current
  at the end. On a page that does not scroll, the line stays put. When
  no heading is above the line, the first entry is current. An entry
  whose heading is not drawn, such as one inside a collapsed group, is
  skipped.
- Choosing an entry makes it current until the user scrolls. The
  terminal and Swift clients mark the entry the user last chose.
- The mark is not announced when it changes. On the web it is
  `aria-current="location"`.
- Choosing an entry moves the view and the focus to its heading.

**Changes.**

- A **change** is a run of `insert` and `delete` hunks with no `equal`
  hunk between them, in one `diff@1` block, in page order. An empty
  `equal` hunk does not end a run. A replaced word is one change.
- The client shows "n of m" in its language, previous and next, and a
  list of the changes. A list item shows the label of the section or group
  that holds the change and the start of its text.
- Before the first move, n is empty ("22 changes"). A move marks the
  current change in its diff, moves the view to it and announces "n of m"
  politely to assistive technology. The announcement waits as the count
  does.
- After a count, the change stays current when the same block still
  holds a change with the same text at the same position among the
  changes with that text. Otherwise n is empty again. A frame never moves
  the view.
- With no changes the stepper says "No changes", and previous and next
  are off.
- When a `diff@1` on the page was cut at its hunk limit (section 13), the
  stepper says the count is incomplete.

**Drawing while stepping.** Each change needs a place on screen. While
`changes` is offered:

- A client that draws its own diff of a `text` diff (section 11.6) draws
  the hunks as they come instead, with one element per change. A
  `markdown` diff keeps the client's own diff, and the client marks the
  rendered block that holds the change.
- A client that moves the view to a paragraph draws a diff as one piece
  of text per paragraph, so it can move to the paragraph of the change.
- A terminal opens the diff block on its own, scrolled to the line of the
  change.

**Where the aids go.** They sit in the client's chrome, apart from the
page content, under their own heading. The client draws section labels
in the contents as list items, never as the stepper's text.

| Client | Contents | Changes |
|---|---|---|
| Web | A `nav` column at the end side of the page when the area is `expanded` or wider (section 16); a "Contents" button with a popover below that. | Previous and next buttons, "n of m" and a popover list in the page's toolbar. |
| Swift | A list in the inspector column on macOS and iPad; a "Contents" toolbar button with a sheet on iPhone. | Toolbar buttons and a menu. |
| Terminal | A jump list behind the `g` prefix of core 10.4: `g c`. | `g n` and `g N` for next and previous, `g l` for the list. The status line shows "n of m". |

The terminal uses only the `g` prefix, so no bare key clashes with an
action key, and the user can turn it off with the other single-key
shortcuts. A menu key (core 10.4) with the same key wins.

**Safety.** The aids read the page and send nothing to the server.

- Labels and hunk text are drawn as text, never as markup.
- The web client makes its own element ids or keeps element references.
  It never uses a server id as an element id.
- The view moves only on a user action in an aid, never on a frame.
- At most 200 entries and 2000 changes per page (section 13). Past a cap
  the aid says its list is incomplete. Counting is linear in the nodes
  and hunks.
- The stepper is a reading aid, not an audit control. A server MUST NOT
  present its count as proof that a change was reviewed. The count covers
  the drawn children only: changes in closed tabs are not counted, and
  the stepper does not say so.

### 11.9 Aside

`aside@1` markup holds content that supports what is around it: the
state of the item, a pending request, a short summary, buttons for what
the user is looking at. It has no props and falls back to a `section@1`
with the same label, drawn in place.

```json
{"id": "status", "kind": "halyard-components.aside@1", "label": "Waiting for review",
 "start": "req-1", "end": "req-1", "parent": "tab:review"}
```

**Label.** Without a label (core 4.6), an aside is layout markup: no
outline line, no group, no actions, no chrome. With a label it is
meaningful markup, like a section: an outline line
(`# ! halyard-components.aside@1: label`), a group named by its label,
and it MAY carry markup actions. A lens draws the label as a small
heading. When the label equals the label of the aside's first block
after trimming, the lens MAY leave the visible heading out; the label
stays the group's accessible name, as for a form whose label repeats its
section (core 6.5). A label blank after trimming draws no heading.

**Shape.** A well-formed aside holds blocks other than input blocks, and
unlabelled `stack@1` and `grid@1` markup. A client draws any other aside,
such as one that holds a form, an input, a tab, a section, a group or an
aside, in place as its fallback. Only `item@1` takes asides: in other
lenses a root aside fails the shape check as other unexpected markup, and
a root aside on a tabbed page makes the page not tabbed (section 1). A
server puts asides inside a tab.

**Lifting.** An aside is **leading** when it is well formed and every
sibling before it is an aside, among the children of the open tab, or of
the root of a page that is not tabbed (lead and page forms aside). When
its area is `expanded` or `wide` (section 16), `item@1` draws the first 8
leading asides in a side column, above the contents aid (section 11.8), in
block order. The main column flows on without them. A page with asides
and no `contents` still gets the side column, and it stays for the whole
page while any tab has a leading aside. Every other aside, and every
aside at `slim`, `compact` and `medium`, is drawn in place. A server
therefore puts an aside at the top of its tab. Lifted asides resolve size
classes against the side column's width.

| Client | Side column |
|---|---|
| Web | One `<aside>` landmark, named by the client ("Details"), at the end side, before the main column in the DOM, placed with CSS grid. A labelled aside is a group in it. No `<aside>` element per aside markup. |
| Swift | A column beside the body when the lens is at least 840 points wide. The user cannot hide it. |
| Terminal | None. The terminal leaves `aside@1` out of its caps, so it gets the `section@1` fallback, drawn in place, and its contents list that section. |

**Actions.** A form action (core 6.5) may be scoped to a labelled aside,
such as the buttons of a review form next to a status card. Its `form`
names the form it sends; the scope only places it. The lens draws an
aside's markup actions after its last block, lifted or in place.

- A server MUST put an aside and the forms its actions name in the same
  tab, or both outside tabs. A client does not offer a form action drawn
  in an aside while its form is not drawn.
- When it draws an aside in place, a lens MAY draw the aside's form
  actions with their form, after its last block, so they follow the
  inputs. The web lens does, for forms in the body; a page form's buttons
  stay in the aside.

```json
{"actions": [{"id": "request", "kind": "submit", "label": "Request review", "weight": "main",
              "form": "form:review", "scope": {"level": "markup", "target": "status"}}]}
```

**Aids.** The contents skip asides, as a client gets them: a client that
gets the section fallback lists it as a section. The changes count `diff@1` hunks
in an aside in block order.

### 11.10 Flashcard

`flashcard@1` is a card with a front and a back, such as a word and its
translation in a practice test. The user flips it to see the other side.

```json
{"id": "card:7", "type": "halyard-components.flashcard@1", "label": "Card 7 of 20",
 "props": {"front": "het **hart**", "back": "the *heart*", "hint": "Think first, then flip."}}
```

| Prop | Meaning |
|---|---|
| `front` | The front, as Markdown (section 12). Required. |
| `back` | The back, as Markdown. |
| `image` | A server path of an image on the back. The rules of `thumb@1` apply: a client loads only a server path that passes the core 10.1 path rules, with the user's credentials, and ignores any other value, such as an `https` or `data:` URL. |
| `alt` | Plain text that says what the image shows. The client shows this text in place of the image when the image does not load or the client cannot draw it. Empty: the image is decorative, so the back must say what the user needs. |
| `flipped` | The side the card shows first: `false` the front, `true` the back. Default `false`. |
| `hint` | One line of plain text on the front, such as "Think first, then flip." |

**Flipping.** Flipping is the client's own state. It sends no request. A
click on the card, or Space or Enter while the card has focus, flips it.
A click on a link in the card follows the link and does not flip it. The
client shows the side `flipped` names when it first draws the card, and
again when the server sends the card with another block id, front, back,
image or `flipped`. So the server sets `flipped` to show the back, such
as after an answer.

The client picks the side before it draws the new card, so the back of
the new card never shows by accident. The web client turns the card over
with an animation when the user flips it. It shows a new card without
that animation. When the user prefers reduced motion, the sides always
switch at once.

**Actions.** The block's own actions (scope `block`), such as "Knew it"
and "Not yet", show under the card only while the back shows. They are
ordinary actions: the block's class lists them (core 6.3), and the
server records the answer and sends the next card. While the front shows,
their keys do nothing and assistive technology does not find them.

**One block id per turn.** In a session with many cards, the server gives
each turn its own block id, such as `card-12` for the twelfth card done.
The number goes up with every card and never starts again, also when the
same card comes back. The scope of the actions and the outcome's `focus`
name the new id. This has two effects:

- A second tap on an action of the old card gets `unknown_action`. It
  does not answer the next card.
- The new card shows its own side, also when its text is the same.

**Accessibility.** The card has one control that flips it and says which
side shows. The hidden side is not read and its links take no focus. The
links on the side that shows stay reachable.

**Clients.**

- Web: the card is the control. A click, or Space or Enter while it has
  focus, flips it.
- Swift: a tap on the card flips it. For assistive technology the card is
  a container with a Flip button that names the side, then the text and
  links of that side. The client announces the new side after a flip.
- Terminal: the card takes focus, and Enter or Space flips it.

A server sends a client without the block the fallback of section 7. A
client that gets the block but does not know it shows the block with all
its props. Both show the back and the actions at once.

### 11.11 Workshop

`steps@1` can show an optional `phases` row above the steps of the current
phase. Both lists use the same step states and path rules. The server
chooses the current phase and step. The first phase with state `current`
counts as the current phase.

With a current phase, the client numbers the lower row within it, such as
2.3 for the third step of phase 2. It starts the lower row with the phase's
number and label, and ends it with a link to the next phase when that
phase's `path` passes the path rules. Without a current phase, the lower row
has plain numbers, no lead and no link. A client names both rows for
assistive technology: the phases, and the steps of the current phase. On
narrow screens a client may drop the lead and the link, because the phase
row has the same information.

On web and Swift, `stack@1` with `workshop: true` presents two or three immediate
children as a facilitator panel, shared display and optional participant
panel. Narrow screens stack them vertically. This layout grants no access
rights. For separate devices, serve each role its own authorized page.

`diagram@1` shows directed connections. Each node in `nodes` has an `id`,
a `label` and optional `detail` and `region`. Each edge in `edges` names
its endpoints with `from` and `to` and may have a `label`. Web and Swift use
the first node with a given id and ignore edges with missing endpoints.
Numbered arrows refer to the connection list below the diagram. Swift
arranges the diagram vertically on narrow screens.

`clusters@1` and `matrix@1` share a list of cards in `items`. Each card
has a unique nonempty `id`, a `label` and optional `by`, `detail` and
`destination`. An empty or unknown destination leaves the card in the
waiting list, whose heading is `waiting`. Each destination has a unique
nonempty `id`, a `label` and an optional `tone`.

- `clusters@1` takes destinations in `groups`. Set `pool` to true for
  assignment rows beside a pool of unassigned cards.
- `matrix@1` takes `columns` from left to right and `rows` from top to
  bottom. Supply exactly one destination per position in `cells`, in row
  order. The captions are `x` and `y`. A card's `votes` list contains one
  cell id per vote. Its `mine` identifies the viewer's vote already included
  in that list. A positive `total` gives the expected votes per card.
  The server decides placement independently of the vote display.

On web and Swift, select a card to inspect its details and show its votes
in the matrix. Move it by dragging or using the placement menu. Swift
also offers a button on each available destination while a card is
selected. The terminal lists placements in text. Select the board and
press `x` to choose a card and then a destination.

Both boards are read-only unless `move` names a permitted block-scoped
submit action without a form. A move sends the block as subject and
`{"item":"card-id","destination":"target-id"}` as values. An empty
destination removes a placement. The server validates the move and
returns the new placement in the page frame.

Assignment that keeps the dragged item, such as people onto homework
questions, and moves between groups of records, such as measures onto
risks, use drop actions on the item lens instead (section 3, Drop on
item pages and Copy on drop).

### 11.12 QR code

`qr@1` displays a QR code and its exact `value` as selectable plain text.
Use the block label to say what scanning does.

```json
{"id":"join","type":"halyard-components.qr@1","label":"Join the workshop",
 "props":{"value":"https://example.org/workshop/ABC"}}
```

Clients encode UTF-8 locally with at least medium error correction and
a white border of four modules. An empty value or one longer than 512
UTF-8 bytes produces no symbol. The text remains available. For links,
send an absolute URL reachable from the scanning device. A terminal
too narrow for the complete symbol shows the text alone.

### 11.13 Changes

`changes@1` lists fields whose value would change, so a user can review
the change before applying it, such as register fields that a DPIA
updates. Each row has a `key`, a `label`, the value now (`from`) and the
value it would get (`to`). An empty value reads as "empty" (web:
"leeg" in Dutch), never as a blank cell.

The server sends it in a form on a task page (core 6.5, 10.1), followed
by a `multichoice` input whose choice values are the row keys, all chosen,
so the user can leave rows out:

```json
{"id":"chg","type":"halyard-components.changes@1","label":"Changes",
 "props":{"rows":[
   {"key":"term","label":"Retention period","from":"3 months","to":"30 days after closing"},
   {"key":"basis","label":"Legal basis","from":"","to":"Art. 6(1)(e) GDPR"}]}}
{"id":"in:apply","type":"halyard.input@1","label":"Apply",
 "props":{"name":"apply","input":"multichoice","values":["term","basis"],
   "choices":[{"value":"term","label":"Retention period"},{"value":"basis","label":"Legal basis"}]}}
```

The client draws the block and the input in block order. The block holds
the values; the input only the choice. A client never draws a row's
values next to a checkbox of another block, so what the user sees beside
a checkbox is always what the server sent for it.

Drawing: a table captioned by the block's label, with the column headers
"Field", "Now" and "New". `from` is struck through and `to` marked as
added, with text that says so to assistive technology, so the marks do
not rely on colour. Values are plain text in bidi isolation. On a narrow
screen each row is a stacked card.

Rules for servers:

- Compute `to` on the server and never read it back from the submit. The
  submit carries only the chosen keys; refuse an unknown or repeated key
  with `invalid`.
- Give the form `v` tokens per row key, made from both the current and the
  proposed value, and name them in the form action's `touches`. A change
  of either since the review is then refused with `stale` (core 7.1).
- Apply the chosen rows in one submit, all or none, and check the user's
  right to change each field.
- Give the form action a fixed label, such as "Apply changes".

## 12. Markdown

These rules apply to every Markdown prop, such as `text@1` and
`message@1` `markdown`, in every client.

- Markdown is CommonMark. A client MAY add tables, strike-through and
  autolinks.
- A client MUST NOT render raw HTML. It shows HTML blocks and inline HTML
  as text, or leaves them out.
- A link to a path that starts with one `/` and passes the core 10.1 path
  rules opens as Halyard navigation, like an action `to`.
- A link to an `http` or `https` URL opens outside the client, and only
  after the user has seen the full URL and confirmed it.
- Any other link target, such as `javascript:`, `data:` or a path without
  a leading `/`, is shown as text, not as a link.
- An image whose source is a server path, as for links, loads from the
  server with the user's credentials. A client MUST NOT load an image from
  any other source. It shows a link with the alt text in its place, under
  the link rules above. So reading a page does not leak the reader's
  address.
- In a dark theme a client SHOULD put a white background behind an image,
  because drawings often have black lines and no background of their own.

A terminal shows Markdown as text with simple emphasis, and a link as its
text followed by its target. It draws the images of a `text@1` from a server
path with block characters in colour, and puts the texts of an SVG on them as
real characters. An image keeps its aspect and is at most as wide as the text.
The images of one text share half the height of the screen. The alt text and
the target show while an image loads, when it fails, in a table, in other
Markdown, when there is too little room, without colour (`NO_COLOR`) and with
the option `-images=false`.

### 12.1 Task items

A task item is a line of a Markdown source with a box. A client and a
server find the task items the same way, line by line, so the index a
client sends names the item the server changes. The rule follows GFM
task lists for usual lists, nested lists and lists in block quotes. It
does not parse HTML or indented code, so a task line in an HTML comment
counts too.

1. Lines end at `\r\n`, `\r` or `\n`.
2. The **rest** of a line is the line without its prefix: leading spaces
   and tabs, then any number of `>`, each followed by any spaces and tabs.
3. A line whose rest starts with three backticks or three tildes is a
   fence line. Fence lines open and close fenced code in turn. A fence
   line, and a line in fenced code, is never a task item.
4. Any other line is a task item when its rest is: a list marker (`-`,
   `*`, `+`, or 1 to 9 digits followed by `.` or `)`); one or more spaces
   or tabs; `[`; a space, `x` or `X`; `]`; then a space or a tab. The item
   is done when the box holds `x` or `X`. Its **text** is the rest after
   the box, without leading and trailing spaces and tabs.
5. Task items are numbered from 0 in line order.

`fixtures/tasks/tasks.json` holds test vectors that every client library
and the Go package run.

### 12.2 Marks on Markdown

Core 3.1 marks count the code points of a block's `text`. A `text@1`
block whose `markdown` is set shows the Markdown, so its marks must count
the Markdown source:

- A server that sends `marks` on a `text@1` block with `markdown` sends
  `text` equal to `markdown`. The outline and the `entry@1` fallback then
  show the source, with the same marks.
- A client draws the marks of such a block only when `text` equals
  `markdown`. Otherwise it draws none, but still lists them in the block's
  menu (core 3.1).
- The client draws each mark over the displayed text its source covers.
  It does not draw marks in fenced code, on rules, on Markdown syntax or
  on pictures. A link in a mark keeps its own click. A client that cuts
  the source (section 13 or its own limit) draws no marks.
- The web and Swift clients put a private-use marker in the
  source where the set of covering marks changes and at the start of each
  line's content, after its block prefix (quote markers, heading, list
  marker and task box), then render as usual. Markers in a link or image
  target move to after it. Marker characters already in the source are
  replaced with U+FFFD first. The terminal parses the source once with
  goldmark (GFM tables up to 64 columns, strike-through and task lists;
  a wider table is drawn as text) and draws marks on
  the text nodes whose source offsets they cover. The work is linear in
  the source plus the marks (at most 256, core 3.1).
- The quote gesture (core 6.4) works on the displayed text: the web
  client makes the Markdown a quote target. Swift sends quotes through
  the twin. The terminal opens a selection view of the displayed text,
  from a key or from the twin; what it draws but the web does not, such
  as list markers and link targets, is never part of a quote.

## 13. Limits

A server MUST NOT send more than these limits. A client that gets more
draws the first items up to the limit and ignores the rest. It MAY show
that the list was cut.

| Prop | Limit |
|---|---|
| `chart@1` `series` | 32 series |
| `series` `points` | 1000 points per series |
| `flow@1` `nodes` | 500 nodes |
| `flow@1` `edges` | 2000 edges |
| `diff@1` `hunks` | 2000 hunks |
| `log@1` `lines` | 1000 lines |
| `presence@1` `people` | 50 people |
| `places@1` `options` | 50 options |
| `steps@1` `steps`, `phases` | 50 each |
| `qr@1` | 512 UTF-8 bytes for the QR symbol |
| `diagram@1` | 100 nodes, 300 edges |
| `clusters@1` | 50 groups, 200 items |
| `matrix@1` | 1–9 rows and columns each, up to 81 cells, 200 items, 200 votes per item |
| `looks@1` `looks` | 200 entries per decoration |
| `verdict@1` `marks` | 200 entries per decoration |
| `fieldLinks` | 50 links per block |
| `fieldTags` | 200 tags per block |
| `thumb@1` `path` | 2048 characters |
| `copy@1` `text` | 4096 characters; a longer text is not copied at all |
| `download@1` `name` | 255 characters |
| `changes@1` `rows` | 100 rows; `label` 200 characters, `from` and `to` 2000 each |
| Action `help` in a menu (section 15) | 120 characters shown |
| `record@1` `markers` | 20 markers per record |
| `edit` `choices` | 200 choices per action |
| `choices` of a `halyard-components.keys` input (section 18) | 40 entries; each 1 to 8 code points. A longer entry is left out, not cut |
| Card table columns (section 11.3) | 50 columns per card |
| `navigate` `contents` (section 11.8) | 200 entries per page |
| `navigate` `changes` (section 11.8) | 2000 changes per page |
| Lifted `aside@1` (section 11.9) | 8 per open tab, or per page without tabs; the rest are drawn in place |

An edge whose node was cut is not drawn. A cut diff shows that the change
is incomplete. `dashboard@1` `columns` is clamped to 1 to 4, and `colspan@1` on a
dashboard card to the dashboard's columns.

## 14. Selection rules

- Selecting a node of a `flow@1` block selects the block whose id equals
  the node id, when the page has one, so its actions apply.
- Choosing a closed `tab@1` runs the tab's first navigation action, when
  it has one. Otherwise the client shows the tab's children.

## 15. Menus, external entries and view text

- **Action menus.** An action whose `props.menu` is a string belongs to a
  menu with that label (for example `"Create"`). A client draws the
  actions of one scope that share a `menu` as one menu button, in page
  order, at the place of the first of them. A client that does not group
  draws them as separate actions.
- **Descriptions in menus.** A client that draws an action menu shows
  each action's `help` (core 6.1) as a second, muted line under its
  label. It is plain text on one line: the client removes control, bidi
  and invisible characters as for `copy@1` (section 19.1), joins lines
  with a space, and shows at most 120 characters, cutting a longer text
  with an ellipsis. The whole text stays the entry's accessible
  description. Outside a menu, `help` keeps its use as a hint. The web
  client draws a menu as a disclosure: Tab moves through the entries,
  Escape closes it and returns focus to its button. The terminal shows
  the help of the selected entry under it in its action menu.
- **External entries.** A `record@1` with the prop `href`, on a `nav@1`
  page, opens that address in the browser (web: same tab for a path of the same origin, a new tab for
  another origin; native and terminal: the system browser, after showing
  the address and asking). Only `http` and `https` URLs and paths that
  start with exactly one `/` and pass the core 10.1 path rules are
  allowed; a client ignores any other `href`, such as `//host`, `/\host`
  or `javascript:`. Only the `nav@1` lens honours `href`; every other
  lens ignores it. It is a stopgap until core has an open-url action.
  Unlike a Markdown link (section 12), the web client
  opens an entry of another origin without asking: the entry comes from
  the server's own menu page, not from user text, and the browser shows its
  address as for any link. The server sends no credentials in it.
- **View text.** A `text@1` block in the lead (section 1) is view text,
  drawn above the lens body. The web client shows its text only, and its
  label stays the accessible name. The `footer` page prop of `board@1`,
  `timeline@1`, `calendar@1`, `table@1` and `dashboard@1` is Markdown drawn
  below the lens. Both follow the Markdown rules of section 12.

## 16. Layout

The layout kinds give a server control over grouping and relative weight,
never over sizes, pixels or order (core 4, core 13). Use them without a
`label`: unlabelled markup is layout. It prints nothing in the outline,
is not a group for assistive technology and carries no actions.

- `stack@1` lays its children one after another along its `axis` prop
  (default `column`). The core has no `axis`.
- `grid@1` lays its children in a grid of `cols` columns, filled row by
  row in block order.

Each falls back to an unlabelled `section@1`, which the outline also
leaves out.

Decorations for children of layout markup:

- `colspan@1` gives a direct child of `grid@1`, or a root `group@1` of a
  `dashboard@1`, more than one column. A dashboard has a fixed column
  count, so it reads the value for the `wide` class and clamps it to its
  columns.
- `grow@1` gives a direct child of `stack@1` a share of
  the main axis, relative to its siblings. A block with `grow@1` 0 is
  content-sized: in a row it is as wide as its content, at most the share
  it would get with weight 1, and its siblings share the rest. It is
  meant for a small block such as a pill or a short text after another
  block; a block that fills its width, such as a chart, has no useful
  content width. On markup 0 reads as 1, because markup takes its class
  from its slot. In a column 0 changes nothing: every child takes its
  content's height and the full width. A client that does not know 0
  reads it as 1, so a server cannot count on it.

A client drops `colspan@1` and `grow@1` on any other item, without a
placeholder. Without them every child gets an equal share.

**Size classes.** A layout prop of struct `cols` or `axes` has one value
per size class. The class comes from the width of the area the markup is
drawn in, never from the screen:

| Class | Width (CSS px or dp) | Terminal columns |
|---|---|---|
| `slim` | under 360 | under 45 |
| `compact` | 360-599 | 45-74 |
| `medium` | 600-839 | 75-104 |
| `expanded` | 840-1199 | 105-149 |
| `wide` | 1200 and up | 150 and up |

- Top-level layout markup gets the width of the region the page is drawn
  in. Each child gets the slot its parent gives it.
- A parent sets each child's slot from its own width and props (`cols`,
  `grow@1`, `colspan@1`), never from the content of markup. The one
  exception is a content-sized block (`grow@1` 0), whose slot is its
  content's width up to its weight-1 share. Its siblings share what is
  left, so their slots, and the class of a markup sibling, depend on that
  block's content. Classes still resolve top-down in one pass: blocks
  have no class, so nothing feeds back into the block's own width.
- Blocks have no class. A decoration on a block resolves against the
  layout markup that holds it.
- An ordinary `grid@1` drops to the largest column count whose cells
  are at least 160 px (20 terminal columns) wide. With `proportional: true`,
  the columns are units of a row and this minimum does not apply. For
  example, set `cols` to `{"slim":12}` and give three children spans of
  12 on slim and 4, 5 and 3 on expanded. They stack until the parent has
  room for the expanded layout. Use fewer units or larger spans for
  narrow groups. Clients without proportional layout can wrap earlier.
- **Fallback, mobile first.** A class takes the value of the largest
  class sent at or below it; if none, the smallest sent.
  `{"compact": 1, "expanded": 3}` gives 1 on `slim` and `medium`, 3 on
  `wide`. Unknown class names are ignored. A plain value, such as
  `"cols": 2`, applies to every class.
- Above `wide` the client caps content width itself.
- The class is never sent to the server.

The manifest declares the object form, since the manifest format has no
union types. Clients resolve the raw props with `resolveClass` (web) and
`ResolveClass` (Go), which also accept a plain value. Strict checking
reports a plain value as a `type` problem.

**Bounds.** The manifest format has no ranges, so this section sets them.
Every count and weight is an integer from 1 to 12; `grow@1` also takes
0 (content-sized). A client ignores a value outside that range, as if it
were not sent. With no value left, a
count or weight is 1. It also clamps a `colspan@1` to the grid's columns
in the current class. A client never sizes anything from an unclamped
value.

**Rules.**

- Reading and focus order is block order. No layout kind or decoration
  reorders children. A grid fills row by row.
- Layout never hides content. A server hides content by sending a
  different page.
- Layout markup draws no chrome. A border or background comes only from a
  decoration such as `surface@1`.
- A server SHOULD NOT nest layout markup more than 4 deep. A client MAY
  draw deeper layout markup as a plain stack.

The web and Swift clients place the children through the core placement
hook (core 4.6): web with container queries on the placed list, Swift
with a `Layout` that gets the offered width and scales the minimum cell
width with Dynamic Type. The terminal clients draw the layout kinds in
one column at every width, in block order, without a heading: the list
moves the cursor by line, and core 4.6 lets a client keep children in
block order.

## 17. Region types

Region types (core 10.2) say where a page beside the main screen goes. A
page or the shell declares `regions` entries. An `open` action with
`region` opens its page in that region. A client registers each type with
its placement, its navigation rule, how many top pages it shows, and
whether it is transient. It claims only the types it registers.

| Type | Placement | Rule | Pages | Transient | Phone |
|---|---|---|---|---|---|
| `flyout@1` | overlay | reset | 2 | yes | A sheet |
| `area@1` | trailing with a layout slot | push | 1 | yes | Per-group inline or drill |
| `inspector@1` | trailing | push | 1 | no | A sheet behind a button named by `label` |

- `flyout@1` is a quick look opened from the menu (core 10.6). It shows
  over the main screen, beside the menu, only while it holds a page, so its
  region entries carry no `path`. A row in its list opens the entity in
  the same region, so the entity shows beside the list: the two top pages
  side by side, the older one first. It closes when the screen changes.
  The web client slides the flyout out from under the menu, and the
  entity out from under the list. In the web and SwiftUI clients the list
  keeps the width of the menu; the entity takes the free width up
  to about a page, so it can be read and edited in place.
- `inspector@1` shows details of the selected row or the current record.
  It draws the top page with a back control.

- `area@1` occupies the `halyard.entry@1` block with its region ID on
  the main screen. Give this block no actions and keep it outside forms.
  Its parent layout sets its span. Without a matching block the area
  draws as a trailing region. The web client supports this type.
  Other clients can follow the same open actions as screens (core 10.2.3).

For an area, `presentation` inherits size classes as in section 16. The
default is `inline`. For example, a list stays inline while a detail area
uses `{"slim":"drill","expanded":"inline"}`. Choose the presentation
from the width of the **containing group**. The detail's children use
the space allocated to the detail. A screen can contain both a wide
group and a narrow one.

In drill mode the optional default `path` appears behind a button named
by `label` or the page title. Selection opens a full-screen detail.
Back closes the selected page and returns to the list. Resizing keeps
the live page. A direct link may set `initial` to a page-level open action
with a concrete destination targeting this area. Use one initial action
per screen. Give each area a distinct ID, including areas in repeated
groups, for example `tasks-detail` and `risks-detail`.

The web, TUI and SwiftUI runtimes in core draw each region page with a
close control. They draw an overlay region beside the menu, over the
main screen, which does not move; a terminal draws it as a column after
the menu instead. Escape closes the top page of an overlay region (web,
macOS, iPadOS). With 2 pages, each page is live, and a client without room
for 2 draws only the top page; a terminal always draws only the top page.
A query form or an `open` action on a region page that leads to the same
page with another query updates that page in place.

### 17.1 Menu on a phone

A phone draws the menu page (core 10.6), usually a `nav@1` page, as the
tab bar of core 10:

- Home: the shell `home`. The page's `places@1` is the title menu of the
  Home tab's first screen, so it never scrolls away. Choosing an option
  resets every tab's stack (core 10).
- Main: one tab per honoured main entry (core 10.6, 11.1), with the
  entry's label, icon and badges. Its stack starts at the entry's path.
- Menu: the whole page. The `places@1` is its title menu too, not a row.
  A section with a heading folds; the client remembers which are open. A
  section without a heading stays open. The current entry (11.1) follows
  the Menu tab's own top screen. Choosing an entry pushes its page in the
  Menu tab, so back returns to the menu.
- Search: when the shell has `search` (core 10.5).

The page's quick actions (11.1) show as a "+" menu on the Home tab. The
other actions of the page show in the Menu tab's toolbar. Without main
entries, the tabs are Home, Menu and Search.

## 18. Input types

This vocabulary defines five app input types (core 6.5). A client
without a control for one draws it as `text`. The server still checks every value
and refuses a bad one with `invalid`.

| Type | Value | Control |
|---|---|---|
| `halyard-components.color` | `#rrggbb` | A colour picker beside the hex text. |
| `halyard-components.datetime` | `YYYY-MM-DDTHH:MM` | A date and time picker. |
| `halyard-components.keys` | Any text of one line | A text field with buttons that insert characters. |
| `halyard-components.layout` | A JSON array of areas | Order and preview a responsive group. |
| `halyard-components.order` | Choice values joined by `,`, such as `c,a,b` | The choices to put in order. |
| `halyard-components.radio` | One choice value, or empty | Every choice in view; the user takes one. |

```json
{"name": "accent", "input": "halyard-components.color", "value": "#2f6feb", "pattern": "#[0-9a-fA-F]{6}"}
{"name": "starts", "input": "halyard-components.datetime", "value": "2026-12-08T14:00",
 "pattern": "[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}", "help": "Times shown in Europe/Amsterdam."}
{"name": "verb", "input": "halyard-components.keys", "value": "", "maxLength": 40,
 "choices": [{"value": "é", "label": "é"}, {"value": "ç", "label": "ç"}, {"value": "ê", "label": "ê"}]}
{"name": "steps", "input": "halyard-components.order", "value": "", "pattern": "[a-c](,[a-c]){0,2}",
 "help": "Type the letters in order, such as c,a,b. a: Translation. b: Transcription. c: mRNA leaves the nucleus.",
 "choices": [{"value": "a", "label": "Translation"}, {"value": "b", "label": "Transcription"},
             {"value": "c", "label": "mRNA leaves the nucleus"}]}
{"name": "answer", "input": "halyard-components.radio", "value": "", "pattern": "[a-c]",
 "help": "Type one letter. a: Progesterone. b: Testosterone. c: Oestrogen.",
 "choices": [{"value": "a", "label": "Progesterone"}, {"value": "b", "label": "Testosterone"},
             {"value": "c", "label": "Oestrogen"}]}
```

**Layout.** The web editor places up to 32 areas from the input's
choices in a group. An entry has a distinct choice value as `id`, optional
`span` per class (1 to 12, default 12) and optional `presentation` per
class (`inline` or `drill`, default inline). Previewing a class is local.
Changing a setting, adding, removing or reordering an area updates the
draft. Supply the available area definitions separately. The preview
does not fetch region pages. An unknown shape stays editable as text.
For example, the following value gives the list and details the whole
width on a phone and splits them on a wider screen.

```json
[
  {"id":"list","span":{"slim":12,"expanded":5}},
  {"id":"detail","span":{"slim":12,"expanded":7},"presentation":{"slim":"drill","expanded":"inline"}}
]
```

**Colour.** A client reads either letter case and sends what the input
holds; a picker writes lower case. The server reads the value in either
case and stores it as it likes. A client has no alpha channel and no
colour names. The server sends `pattern` so a client that draws text can
check the form.

**Date and time.** The value is the time on the clock in the user's time
zone: the shell's `timeZone` (core 10), to the minute, with no offset. The
server converts it to and from an instant; a client does no time zone
arithmetic. The server:

- sends `help` naming the zone, such as "Times shown in Europe/Amsterdam.",
  and `pattern`;
- reads the value in the zone it named. It puts the zone in the field's
  version token (core 7) and names the field in the action's `touches`, so
  a submit made after the user changed their zone is refused as `stale`
  rather than read in the wrong zone;
- keeps the stored instant when the value equals the stored instant
  formatted in that zone, so a full-form submit does not drop seconds or
  move a time in a repeated hour;
- refuses a time the clocks skip, such as 02:30 on the night they go
  forward, with `invalid`, and reads a time that occurs twice, when they
  go back, as the earlier one.

**Keys.** The input is one line of text, as core `text`, with help for
characters that are hard to type. Its `choices` are those characters, such
as `é` and `ç` in a French test. A client can draw a button for each one.

- The value is free text. It can hold characters that are not in
  `choices`. The server treats it as any text: it checks it, and never
  trusts or draws it as markup.
- Each entry of `choices` is 1 to 8 code points. It has no white space
  (Unicode `White_Space`), control characters (`Cc`) or format characters
  (`Cf`, such as bidi controls). There are at most 40 entries (section
  13). A client leaves out an entry that breaks these rules. The Go
  function `CheckKeys` checks them for the server.
- The button shows the entry's `value`, so the user sees what it inserts.
  A server sets `label` to the same text. A client ignores another label.
- A button inserts the `value` at the cursor, or in place of the selected
  text. The cursor goes after it. Focus stays in the field.
- A button only changes the draft, as typing does. It never keeps the
  input (core 6.5.4) and never sends the form. In an autosave form the
  input is kept on Enter or when focus leaves the field.
- `maxLength` counts code points, as in core. A button does nothing when
  the text would get longer than `maxLength`.
- A `readonly` input shows its value and no buttons.
- A client without the buttons draws `text`. Nothing is lost, so `help`
  does not need to list the characters.

**Order.** The input puts its `choices` in an order, such as the steps
of a process. The value is the values of the choices in the order the
user placed them, joined by `,`. The empty string means that nothing is
placed yet. A value may place only some of the choices. A client ignores
spaces around each value.

- The server uses short choice values a user can type, such as letters.
  A choice value never contains a `,` and never starts or ends with a
  space.
- A client without the control draws `text`. So the server lists each
  choice value with its label in `help`, numbered or lettered, and says
  how to type the order.
- The server refuses with `invalid` a value that is not an order of some
  or all of the choices: one that names a value that is not a choice,
  names a value twice, or has an empty entry, as in `a,,b`. A server that
  needs every choice placed refuses a shorter order the same way.
- The control reads an initial `value` the same way, and leaves out a
  value that is not a choice or comes again.
- The control marks no choice as right or wrong. A server that shows the
  result does so in other blocks, such as `text@1` with `tone@1`.
- A `readonly` order shows the placed choices, numbered, and nothing to
  place or take back (core 6.5: the control draws a read-only app type).

**Radio.** The input takes one of its `choices`, like `choice`, but shows
every choice at once, so a few options can be compared and taken with one
click. Use it for a short list, such as the answers of a multiple-choice
question. Core `choice` stays the input for a long list.

- The value is one choice value. The empty string means that nothing is
  chosen. A client ignores spaces around the value.
- The server uses short choice values a user can type, such as letters,
  and lists each with its label in `help`, because a client without the
  control draws `text`. It also sends `pattern`.
- The server refuses with `invalid` a value that is not a choice value.
  Empty is allowed unless the input is `required`.
- The control reads an initial `value` that is not a choice as empty.
  Once a choice is taken, the user cannot go back to empty.
- Choosing sets the value. It keeps the input (core 6.5.4) on a click or
  tap, and on Space. A change made with the keyboard's arrow keys is kept
  when focus leaves the choices, as core does for a `choice` changed with
  the list closed, so moving through the choices does not send each one.
- A `readonly` radio shows every choice with the chosen one marked, and
  nothing to choose.
- Choosing the chosen choice again keeps it again, so a change that
  failed can be sent once more (core 6.5.4).
- Choices are marked as right or wrong only by `verdict@1` (section
  8.3), which says when the server may send it.

The Go package `vocab` has `FormatLocal`, `ParseLocal`, `ParseColor`,
`ParseOrder`, `FormatOrder`, `ParseRadio` and `CheckKeys` for this.

Clients:

- Web: `colorInput` from `@sourcehaven/halyard/lit`, and a
  `datetime-local` input. Both keep the text authoritative.
- SwiftUI: a `ColorPicker` without opacity beside the hex field, and a
  `DatePicker` for date, hour and minute that reads the value as a wall
  clock in UTC, so it never shifts it. The date and time control shows Add
  while the value is empty, and Clear when the input is not required.
- Terminal: for a colour or a date and time, a text field with a
  placeholder, and a colour block after a valid colour.
- Keys: the web client draws the text field with a row of buttons under
  it. The buttons are in a group named after the input, and each has a name
  such as "Insert é". They are at least 32 pixels high, and at least 44
  on a touch screen. The Tab key skips them, because the characters can
  also be typed; assistive technology finds them. The Swift and terminal
  clients draw a text field without buttons: their keyboards have the
  characters.
- Order: the web client draws the placed choices as a numbered list and
  the choices still to place as buttons under it. A click, or Enter or
  Space on a focused button, places a choice at the end or takes a
  placed one back. Each change sets the value and keeps the input, as a
  pick does (core 6.5.4), so an autosave form sends it. Focus stays in
  the same list where it can. A read-only order shows the placed choices,
  numbered, with no buttons. The Swift client draws the same two lists,
  and a tap places a choice or takes it back. The terminal client draws
  one list, in which each placed choice shows its number. Enter or Space
  places the choice under the cursor at the end, or takes it back. In both
  clients each change also sets the value and keeps the input.
- Radio: the web client draws a native radio button per choice, each in
  a bordered row with its label, in a group named by the input's label
  (role `radiogroup`). The radios of one input share a name of their own.
  When a save removes the focused choice, focus moves to the chosen or
  first choice, else to the group. A read-only radio is a list, with the
  chosen choice marked by a filled dot and by text for assistive
  technology. The Swift client draws each choice as a button in a
  bordered row, with an empty or a filled circle and its label. A tap
  chooses it and keeps the input. The chosen row has the selected trait,
  and the group is named by the input's label. A read-only radio shows
  the same rows with the chosen one marked, and none can be tapped. The
  terminal client draws each choice in a row of its own with `( )` or
  `(•)`, on the page and in the form box. The up and down arrows move over
  the choices and change nothing. Space or Enter chooses the one under the
  cursor and keeps the input. Choosing the chosen one again sends it again
  only when its last change failed. A read-only radio shows the same rows
  without a cursor.

## 19. Action kinds

An action kind of this vocabulary runs on the client only, under the rules
of core 6.1.3 and 6.1.4.

### 19.1 Copy

`copy@1` puts one line of text on the clipboard, such as a link to the page
or an item's number. It only writes the clipboard, and sends nothing to the
server.

What the client copies:

1. The web address of `path`, when `path` follows the path rules of core
   10.1 and the client has web addresses for pages. The client makes the
   address as it makes its own links, as an absolute address. It MUST use
   only an `http` or `https` address of its own origin.
2. Otherwise `text`, cleaned as described below.
3. When neither is left, the client does not offer the action.

The web client has web addresses, unless its app gives pages none. The
Swift and terminal clients have none and copy `text`. A server that wants
every client to offer the action sends `text` too.

The client cleans `text`:

- A text of more than 4096 characters (code points) counts as no text. The
  client never cuts it: half a command or half an address can do something
  else than the whole.
- Each run of tabs and line breaks becomes one space, so pasting into a
  shell runs nothing by itself.
- Control characters, bidi controls and characters that draw nothing are
  removed, as they could hide text. The zero-width joiner and non-joiner
  stay: emoji and some scripts need them.
- Spaces at both ends are removed.

`fixtures/copy/text.json` holds the cases every client passes. The Go
package `vocab` has `Copy`, which builds the action, and `CopyText`, which
cleans a text.

After the copy, the client says what it copied. It shows the whole text up
to 120 characters. Of a longer text it shows the length, the start and the
end. When the copy fails, the client says so.

Rules for servers:

- Do not use `copy@1` for a secret: the client shows what it copies, and a
  device may share its clipboard with other devices.
- Show on the page what the user must be able to copy. A client without the
  kind does not get the action.
- Name in `label` what is copied, such as "Copy link".

Clients:

- Web: the browser's clipboard API, called within the click. On a page
  without `https` that API is missing, and the client uses the browser's
  copy command, as plain text. When the browser refuses, the client tries
  nothing else. It shows the text, to select and copy by hand, when it has
  at most 300 characters.
- SwiftUI: the general pasteboard of the device, as plain text.
- Terminal: the escape sequence OSC 52, which carries the text as base64
  only. A terminal does not answer whether it took the text, so the status
  line says the text was sent to the terminal's clipboard. Some terminals
  ignore it or ask the user first. The client never reads the clipboard.

### 19.2 Download

`download@1` fetches a file and saves it, such as an attachment or an
export of a document. It is the one action kind that reaches the server:
one GET, as core 6.1.3 allows.

- A file that is content, such as an attachment, is a block that
  describes it (name, size) with a block action of this kind.
- A file made on request, such as an export as PDF or Word, is a page
  action, often in a menu (section 15) with `help` saying what the format
  is for.

The client fetches `path` under the server base with the same
credentials as its page requests, and saves the answer as a file. It
names the file `name`, or the name the server sends when that is empty,
after removing path separators, control and bidi characters. A download
is never a navigation: the client does not open the path as a screen, in
a browser window or in a web view. The client does not offer an action
whose `path` breaks the core 10.1 path rules. While a fetch of a path
runs, the client does not fetch it again. When the fetch fails, the
client says so in a notice. The server serves the
file with `Content-Disposition: attachment`, `X-Content-Type-Options:
nosniff` and `Content-Security-Policy: sandbox`, and checks access on
every fetch.

The Go package `vocab` has `Download`, which builds the action. A server
leaves it out when the client's caps lack it.

Clients:

- Web: the app's file transport; the browser saves the file.
- SwiftUI: a save panel on macOS, a share sheet on iOS.
- Terminal: asks where to save the file, then saves it.

## Shared client controls

A message can name a passage mark on the same page with its optional
`mark` prop. Use the mark ID directly. Clients can show the message with
the mark actions. If the message is absent, keep the mark actions available.

A longtext input with format `x-rrule` carries a recurrence rule as text.
Clients can offer structured controls for rules they understand. Keep the
original text editable for other rules. In the terminal, Ctrl+R opens the
structured editor.

A submit action can suggest draft presentation via
`props["halyard-components.conditions"]`. The object contains `kinds`
(field name to value kind), optional `prefix` (prepend to field operands
to look up an input), and `rules`. Each rule names the full input `name`
and can include `visible` and `required` expressions, an unconditional
`always` requirement and a `confirm` input name for clearing hidden data.
Expressions are trees of `op`, optional `text` and child `args`. Keep inputs
accessible when evaluation is incomplete or unsupported. Web and terminal
support RE2 matching. Swift supports literal patterns with optional anchors
and case folding. The server decides what must be supplied or cleared.

The web flyout offers expansion when the page supplies an `open-page`
action. Use the action destination so the server controls the full view.
