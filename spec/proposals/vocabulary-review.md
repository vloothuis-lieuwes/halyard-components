# Vocabulary review: fewer, more general kinds

Status: proposal for discussion. Nothing here is built yet.

## 1. Summary

The vocabulary grew one screen at a time. Many kinds now carry the same
idea under different names, and a few kinds only make sense on one
screen. This review lists every kind, judges it, and proposes a smaller
model. Halyard is pre-v1, so the proposal breaks the wire freely.

The main findings:

1. **One record, four names.** `card@1`, `row@1`, `header@1` and `bar@1`
   are the same thing: an item with a key, a tone, fields and text. Only
   the lens differs. Merge them into one `record@1` block. The lens
   decides how to draw it.
2. **`menuitem@1` is a fifth name for a record.** Each of its props is a
   special case of something general: `icon` should work on any record,
   `badge` is a badge, `weight: main` is the weight of its navigation
   action, and `href` is an address the entry opens.
3. **One container, four names.** `lane@1`, `group@1`, `part@1` and
   `tile@1` are labelled groups of blocks. Merge them into `group@1`.
   Keep `tab@1`, which behaves differently.
4. **A download is a property of a record, not a link.** rela builds
   dummy "Export as X" blocks to hang `download@1` links on, and links
   attachment blocks to themselves. Put the file on the record instead.
5. **Lenses grow ad hoc "may come first" rules.** The menu takes
   `switch@1` and `avatars@1` first, the thread takes `steps@1` first, and
   five lenses take a `header` Markdown prop. Replace them with one rule:
   **lead blocks**, a short list of block types a lens draws above its
   body.
6. **Names collide.** `span` is a time span and a grid column span.
   `weight` is an action weight, a menu entry weight and a layout share.
   `badges` are text pills and `badge` is a count.

Merging types has one cost that runs through the whole proposal: an
action selector by type or kind matches more items after a merge. rela
targets actions by type today (section 6.1).

## 2. How to read the findings

Each kind gets one verdict:

- **General**: a concept many apps need. Keep it.
- **Specific**: shaped around one screen or app. Generalise or drop it.
- **Duplicate**: the same concept as another kind or a core concept.
  Merge it.
- **Gap**: a general concept the vocabulary lacks, shown by workarounds.

"rela" means rela's Halyard UI (`internal/halyardui/pages`). A kind that
rela does not use is not wrong, but it has no evidence of real use yet.

## 3. Findings

### 3.1 Blocks

| Kind | Verdict | Finding | rela |
|---|---|---|---|
| `card@1` | Duplicate | Same props as `row@1` plus `category`. A card is a record drawn on a board. | board |
| `row@1` | Duplicate | Its own doc says "a table row, or a related item on an item page": already a general record. | 18 pages |
| `header@1` | Duplicate | Same props as `row@1` minus `thumb`. It is the record the page is about. | 8 pages |
| `bar@1` | Duplicate | `row@1` props minus `badges` and `thumb`, plus `span`, `plan`, `markers` and `color`. Timeline and calendar both draw it. | gantt, calendar |
| `menuitem@1` | Specific | A sidebar row. See section 4.2. Its `tone` enum is generated per type (`MenuitemV1ToneActive`), which rela maps by hand in two files. | sidebar |
| `switch@1` | General, misnamed | A picker between places, such as spaces. Core 10 already describes this switch on phones, so core owns the idea but not the type. | sidebar |
| `avatars@1` | General | People present. The name describes the drawing, not the concept. | item page |
| `text@1` | General | Markdown body. Overlaps `entry@1` `text`; the difference is the format. | many |
| `message@1` | General | A message with author, time and reactions. `author` is a plain string while `avatars@1` has a `person` struct. | comments |
| `metric@1` | General | One value with unit and delta. | dashboard |
| `chart@1` | General | Bar, stacked, line, pie. | dashboard |
| `flow@1` | General | Weighted flow diagram. | sankey |
| `diff@1` | General | Server-computed change. | history |
| `log@1` | General | Job output. | job |
| `steps@1` | General | Ordered states. `path` per step works around the lack of actions on part of a block (section 4.4). | flow steps, tabs |

### 3.2 Markup

| Kind | Verdict | Finding | rela |
|---|---|---|---|
| `lane@1` | Duplicate | A group of blocks with `count`, `tone`, `summary` and `collapsed`. | board |
| `group@1` | Duplicate | A group with `count`, `tone` and `span`. Already used on board, timeline, table and thread. | lists, board |
| `part@1` | Duplicate | Doc says "a sub-heading inside a section of an item page". It is `section@1` plus `count` and `collapsed`. rela uses it on 7 pages, also outside item pages (sidebar). | 7 pages |
| `tile@1` | Duplicate | A group with `width` and `tone`. `width` duplicates the `span@1` decoration. | dashboard |
| `tab@1` | General | One open at a time, filled on demand. Different behaviour, so keep it. | tabs |
| `stack@1` | General | Layout along an axis per size class. | not used |
| `split@1` | Duplicate | A `stack@1` with axis `column` below `expanded` and `row` from `expanded` up. `axes` already says that. | not used |
| `grid@1` | General | Layout in columns. | not used |

`collapsed` means two things today: a lane becomes a narrow strip, and a
part folds under a twisty. Both mean "drawn closed until the user opens
it". The merged `group@1` keeps one meaning and lets the lens draw it.

### 3.3 Lenses

| Lens | Verdict | Finding |
|---|---|---|
| `board@1` | General | Shape rules name `lane@1` and `group@1`. With one `group@1`, depth decides: groups of blocks are lanes, groups of groups are swimlanes. |
| `timeline@1` | General | Needs records with a valid `span`. |
| `calendar@1` | General | Same blocks as the timeline. |
| `table@1` | General | `columns` prop. The dashboard's "tile table" is a second table with derived columns (section 4.7). |
| `item@1` | General | A detail page whose first block is the header. |
| `menu@1` | Specific | Named after its use, a sidebar. Its shape is a list of navigation records in groups, after a switch and presence. With lead blocks and `record@1` it becomes an ordinary list of records. |
| `dashboard@1` | Partly duplicate | A grid of tiles. `columns` duplicates `grid@1` `cols`, and `tile@1` `width` duplicates `span@1`. The tile table is the valuable part. |
| `thread@1` | General | Its "`steps@1` may come first" rule is a lead rule. |

### 3.4 Links

| Kind | Verdict | Finding |
|---|---|---|
| `depends@1` | General | Not used by rela yet, but a timeline needs it. |
| `download@1` | Specific | A link needs two blocks, but a file belongs to one. rela makes a dummy "Export as X" `entry@1` block per export on the item page (`actions_extra.go`) and links each attachment block to itself (`entity_files.go`). The document page links its header to its body, which is a real pair. |

### 3.5 Decorations

| Kind | Verdict | Finding |
|---|---|---|
| `surface@1` | General | Background, border, inset, tone. |
| `shade@1` | Near-duplicate | A tone tint on the background, close to a `surface@1` variant. Keep it apart: the terminal claims `surface@1` but cannot tint, and a merged variant would lose that caps line. |
| `span@1` | General, misnamed | Grid column span. Collides with the `span` struct (a time span) on `bar@1` and `group@1`. |
| `weight@1` | General, misnamed | Share of the main axis. Collides with action `weight` and `menuitem@1` `weight`. Its only prop is already called `grow`. |
| `choice-colors@1` | General | Colours for choice values. The same value-to-swatch idea also appears in `fieldLooks` and `fieldTags` (section 4.5). |

### 3.6 Regions

| Region | Verdict | Finding |
|---|---|---|
| `sidebar@1` | General | Leading navigation. |
| `inspector@1` | General | Trailing details. |
| `flyout@1` | Slightly specific | Defined as "opened from the sidebar". The concept is an overlay beside its opener. Keep it; drop "from the sidebar" from the doc. |

### 3.7 Structs, props and conventions

| Item | Verdict | Finding |
|---|---|---|
| `fieldlook`, `fieldlink`, `fieldtag` | Duplicate | Three parallel lists keyed by field, each with its own limit and precedence rules. One list is simpler (section 4.5). |
| `choicecolor` | Duplicate | `{value, color}`: the same idea as a look by value. |
| `badges` (list of strings) and `badge`, `badgeLabel` | Duplicate | Two meanings of "badge". |
| `category` | General | Where a card came from during a drag. Keep it on the record. |
| `option.path` (`switch@1`), `step.path` | Gap | Halyard paths inside props, because a block action cannot target part of a block (section 4.4). |
| `person` vs `message.author` | Duplicate | Two ways to name a person. |
| `tone` enum | Gap | Declared again in every manifest that has a tone. The manifest format has no shared enums, so every generated type has its own tone constants. |
| `span`, `marker`, `scale`, `swatch`, `cols`, `axes`, `hunk`, `node`, `edge`, `point`, `series`, `reaction`, `column`, `drag`, `edit` | General | Fine as they are. |
| Page props `header`, `footer` | Specific | Markdown above and below five lenses. A lead `text@1` replaces `header` (section 4.3). |
| Action props `drag`, `order`, `edit`, `tick`, `menu` | General | Free-form props on core kinds, each defined in its own section. Keep them, but list them in one table so they are easy to find. |
| Action prop `icon` | Specific | Only the value `edit` means something. The icon set of section 10 exists, but only `menuitem@1` uses it. |
| Action prop `lane` | Specific | Ties a page form to a lane by id. Only boards can use it (section 4.6). |
| Page forms recognised by input names (section 5.1) | Specific | The lens finds its period controls by inputs named `view` and `anchor`, the sort input by choice values `field` and `-field`, the composer by one `longtext` input, and source toggles by one `multichoice`. Each is a guess from the shape of a form. A form `role` prop, set by the server, would say it (section 4.6). |

## 4. Patterns behind the findings

### 4.1 One record, drawn by the lens

`card@1`, `row@1`, `header@1` and `bar@1` share `key`, `tone`,
`fields`, `text`, `fieldLooks`, `fieldLinks` and `fieldTags`. The
differences are small:

| Prop | card | row | header | bar |
|---|---|---|---|---|
| `badges` | yes | yes | yes | no |
| `thumb` | yes | yes | no | no |
| `category` | yes | no | no | no |
| `span`, `plan`, `markers`, `color` | no | no | no | yes |

The fallback chain shows they are one concept: card, header and bar all
fall back to `row@1` first. The type tells the client little that the
lens does not already say. A record on a board is a card. The first
record on an item page is the header. A record on a timeline is a bar.

Today the server must pick a type per screen, and the same item has a
different type on the board, the list and its own page. A related list
on an item page already uses `row@1` outside a table.

### 4.2 `menuitem@1` is a record with navigation

| `menuitem@1` prop | General concept |
|---|---|
| `icon` | An icon on any record, group and action. The icon set of section 10 becomes general. |
| `badge`, `badgeLabel`, `tone` | A badge with a tone. Cards have badges too, as plain strings. |
| `current` | Derived from the first navigation action's `to`, which is already the default. |
| `level` | A child entry under a parent entry. See below. |
| `href` | An address the entry opens (section 4.4). |
| `weight: main` | The weight of the entry's navigation action. Core 6.1.5 already has `weight: main` on actions, and core 10 lets a leading region give main entries "as its vocabulary says". |

Two details need care:

- **Weight.** An action reached by class applies to many records, so its
  `weight` would mark them all. A main entry must have its own action,
  targeted by block id. The checks of section 11.1 stay as they are: at
  most 3, top level only, a valid and distinct path, no region, no
  `intent: task`.
- **Level.** rela indents children under an entry that is itself a link,
  such as items under their type. A group heading has no navigation
  action, so nested groups alone lose that link. Two options: let a
  labelled `group@1` carry a markup action whose heading opens it, as a
  closed tab does today (section 14); or keep `level` on the record.
  The first is more general. Question 4 asks which.

### 4.3 Lead blocks

Several lenses have a rule of the form "these blocks may come first":

- `menu@1`: `switch@1` and `avatars@1` before the first section.
- `thread@1`: `steps@1` before the first message.
- `board@1`, `timeline@1`, `calendar@1`, `table@1`, `dashboard@1`: a
  `header` Markdown page prop.

One rule covers them. The **lead** of a page is the root blocks before
the first child that the lens draws as its body. Each lens lists the
block types it accepts in its lead. Proposed list: `text@1`, `steps@1`,
`people@1` and `places@1`, for every lens. A record or an `entry@1` is
never lead, so a lead block cannot be mistaken for a body block.

- A lens draws its lead above its body, in block order. It MAY give a
  lead block a special place, such as the switch as a title menu on a
  phone, or steps that do not scroll.
- The shape check skips the lead as it skips page forms. Any other block
  before the body fails the check, as today.
- A tabbed page is one whose root children, page forms and lead aside,
  are all tabs.
- The item lens keeps its own rule: the first record is the header, and
  the shape check fails without it.
- `footer` stays a page prop, now on every lens. Finding a trailing block
  would need a second rule for little gain.

### 4.4 Addresses inside props

The vocabulary carries addresses in six places, with four rules:

| Where | Address | Rule today |
|---|---|---|
| Markdown links | path or `http(s)` | path navigates; URL after confirm (section 12) |
| `fieldLinks` `href` | `http(s)` or `mailto:` | always confirm |
| `menuitem@1` `href` | path or `http(s)` | opens in the browser; on the web another origin opens without asking |
| `step.path`, `option.path` | path | Halyard navigation |
| `download@1` `path` | path | fetch and save |
| `thumb` | path | load as image |

Three concepts hide here:

1. **An address outside Halyard.** rela's menu `href` entries are
   Account, Switch organisation, Admin and Sign out. They are paths of
   the same origin, but not Halyard pages. Proposal: a vocabulary action
   kind `open-url@1` (core 6.1.1) with `href`, for menu entries and
   other actions. It runs on the client only, which fits. A path of the
   same origin opens without asking, as today. Another origin follows
   question 5. Field links keep their own rule, since they come from
   record data.
2. **An action on part of a block**, such as one step or one switch
   option. Core has marks for passages of text, but nothing for items in
   a list prop. The vocabulary works around it with paths in props. This
   is a question for core (section 7).
3. **A file.** See below.

**Files.** Make the file a prop of the record: `file`, a struct with
`path` and `name`. A record with a file is a file: an attachment or an
export. The client draws a download control on it and fetches `path`
only when the user activates that control. Every rule of section 4 of
the vocabulary stays: path rules, credentials, never a navigation, the
response headers. The server also puts the name and size in fields, so
the outline and the `entry@1` fallback still show the file.

The export blocks stop being dummies: each is a record that describes
the export. An action kind was the other option. It would need a change
to core 6.1.1, since a vocabulary kind "never reaches the server", and an
action kind has no fallback: a client without it would show nothing.

### 4.5 One look per field

A field can have a look, a link and tags, each in its own list. Merge
them into one list `looks` of `fieldlook` entries:

```json
{"field": "status", "tone": "warning"}
{"field": "site", "href": "https://example.com"}
{"field": "labels", "tags": [{"label": "ui", "color": {"slot": 2, "of": 5}}]}
```

The rules stay as they are, in one place:

- Tags replace the value text, its look and its link. More than five tags
  draw as the value text.
- A tone other than `neutral` wins over a scale; a scale with a step wins
  over a swatch.
- An `href` draws the value as a link. When the field has an edit action,
  the value stays the edit control and the link is a separate open
  control after it.
- The first entry for a field counts.
- Limits: 50 entries per block, 200 tags per block.

`choice-colors@1` keeps its own shape, since it decorates an input, not a
field. Both use the same swatch.

### 4.6 Page forms with a role

A lens recognises its page forms by their shape: inputs named `view` and
`anchor`, sort values in pairs, one `longtext` input, one text input with
`props.lane`. The server knows what each form is for, so it should say
it. Proposal: a page form's first form action carries `props.role`, one
of `filter`, `period`, `sources`, `composer` and `add`.

- `add` replaces both the table's "+ Add" row and the lane forms. With
  `props.into` set to a group id, it is that group's quick add. Set to
  the empty string, it adds a group. Absent, it adds to the page's list.
- The form stays a page form, so a collapsed group still hides no input.
  Core 6.5 forbids hiding an input whose value is sent, and that holds.
- A form whose `role` the lens does not know draws as a core form, as
  today.

A form placed inside the group it adds to was the other option. It reads
better, but collapse would then hide an input, which needs a core change,
and the board shape would have to accept markup in a lane.

### 4.7 Layout and tables

`split@1` is `stack@1` with `axis` `{"compact": "column", "expanded":
"row"}` and a `grow` on the main child. The dashboard is a grid of
labelled groups with column spans, which `grid@1`, `group@1` and the
column span decoration already say.

The valuable part of the dashboard is the **tile table**: a group whose
blocks are all records draws as a compact table, with columns from the
field keys. Keep it as a dashboard rule, and allow it in any `grid@1`
cell. It does not apply to board lanes, which draw records as cards.

## 5. Proposed model

### 5.1 Kinds after the change

| Family | Kinds |
|---|---|
| Lenses | `board@1`, `timeline@1`, `calendar@1`, `table@1`, `item@1`, `list@1` (was `menu@1`), `dashboard@1`, `thread@1` |
| Blocks | `record@1`, `text@1`, `message@1`, `metric@1`, `chart@1`, `flow@1`, `diff@1`, `log@1`, `steps@1`, `people@1` (was `avatars@1`), `places@1` (was `switch@1`) |
| Markup | `group@1`, `tab@1`, `stack@1`, `grid@1` |
| Links | `depends@1` |
| Action kinds | `open-url@1` |
| Decorations | `surface@1`, `shade@1`, `colspan@1` (was `span@1`), `grow@1` (was `weight@1`), `choice-colors@1` |
| Regions | `sidebar@1`, `flyout@1`, `inspector@1` |

Before: 15 blocks, 8 markup kinds, 2 link kinds, 5 decorations. After:
11 blocks, 4 markup kinds, 1 link kind, 1 action kind, 5 decorations.

### 5.2 `record@1`

Props: `key`, `tone`, `icon`, `badges` (list of `badge`), `fields`,
`text`, `looks` (list of `fieldlook`), `thumb`, `file`, `category`,
`span`, `plan`, `markers`, `color`.

- `badge` is `{label, tone}`. A count is a badge whose label is the
  number. The outline rule still holds: the server also puts the count in
  a field.
- Every prop is optional. A lens uses the props it draws and ignores the
  rest. The outline draws `label`, `fields` and `text`, as before.
- The lens decides the drawing: a card on a board, a row in a table or a
  list, the header as the first record of an item page, a bar or an event
  on a timeline or calendar, an entry in a list.
- Shape checks test props, not types: a timeline needs records with a
  valid `span`.
- Fallback: `entry@1`, as `row@1` does today. The card to row to entry
  chain goes away.

### 5.3 `group@1`

Props: `count`, `tone`, `icon`, `summary`, `collapsed`, `span`.

- A lens gives a group its role by place: a lane on a board, a swimlane
  when it holds groups, a section on an item page, a tile on a
  dashboard, a folding section in a list.
- `collapsed` means "drawn closed until the user opens it". Each lens
  draws closed its own way: a strip for a lane, a twisty for a section.
  The part rule holds for every group: a group whose subtree holds an
  input draws open.
- Fallback: `section@1` with the same label.

### 5.4 `list@1` (was `menu@1`)

A list of records in groups, after a lead. Selecting a record runs its
first navigation action: the first block action that applies, is not a
`submit`, and has `to` or is an `open-url@1`. The `sidebar@1` region
usually shows a list. The phone rules of section 17.1 read main entries
from navigation actions with `weight: main` (section 4.2).

## 6. Migration

### 6.1 Selectors

A merge makes a selector by type or kind match more items. rela does this
today: the board's drop target is `{"kind": "lane@1"}`, and list and
board actions target `{"type": "row@1"}` or `{"type": "card@1"}`. After the
merge a `group@1` drop target also matches swimlanes, and a `record@1`
action also matches the item header and related rows.

- Servers target block and markup actions by id or by class, never by
  type or kind. Vocabulary section 7 already advises this for fallbacks;
  the proposal makes it the rule.
- The board takes drops only on groups that hold blocks, by its depth
  rule, whatever the selector says.

### 6.2 Steps

| Change | Server | Clients | Fixtures |
|---|---|---|---|
| `card`, `row`, `header`, `bar` → `record@1` | Change the type. Retarget actions by class (6.1). Merge the three field lists into `looks`. | One renderer per lens role. Shape checks test props. | Rename; regenerate. |
| `menuitem@1` → `record@1` | `icon` stays. `badge`, `badgeLabel` and `tone` become one badge. `href` becomes an `open-url@1` action. `weight` moves to an id-targeted navigation action. `level` per question 4. Drop `current` unless question 3 says otherwise. | List lens draws records. Phone tab bar reads action weight. | Rename. |
| `lane`, `part`, `tile` → `group@1` | Change the kind. Retarget the drop action (6.1). `tile.width` → `colspan@1`. | Board decides lane or swimlane by depth. | Rename. |
| `split@1` → `stack@1` | Not used by rela. | Drop renderer. | Rewrite the split fixture. |
| `span@1`, `weight@1` → `colspan@1`, `grow@1` | Not used by rela. | Rename. | Rename. |
| `download@1` link → record `file` | Set `file` on attachment and export records. Drop the links. Put name and size in fields. | Draw a download control on a record with a file. Same fetch rules. | Rewrite download fixtures. |
| `menu@1` → `list@1`, `switch@1` → `places@1`, `avatars@1` → `people@1` | Rename. | Rename. | Rename. |
| Lead blocks; drop `header` prop | Send `text@1` before the body. | One lead rule in each lens and in the shape check. | Update lens fixtures. |
| Page form roles | Set `props.role`; `props.lane` becomes `props.into`. | Find forms by role, not by shape. | Update board, table, calendar and thread fixtures. |
| `message.author` → `person` | Send `{name, detail, agent}`. | Draw the name; mark an agent as `people@1` does. | Update. |

rela is the only server. Each row is one PR in halyard-components and one
in rela. The record merge goes first, since the menu change depends on
it.

## 7. Candidates for core

These are not vocabulary questions, but the review found them:

1. **Shared enums in manifests.** The tone list is declared once per type.
   A named enum, like a named struct, would give one `Tone` type in
   generated code.
2. **Markdown display.** Core 6.5.2 has Markdown inputs. The display
   rules (section 12 of the vocabulary) apply to every client. They could
   live in core, with a `format` on `entry@1` `text`.
3. **Place switch.** Core 10 already describes the switch between places
   on a phone. A core shell member or baseline block may fit better than a
   vocabulary block.
4. **Actions on part of a block.** Steps, switch options, chart points
   and flow nodes need their own targets. Marks do this for text
   passages. A similar target in core would remove the paths in props.
5. **Form roles.** If `props.role` proves general, core 6.5 could own it.

## 8. Threat model note

Only changes that affect what a client draws or sends are listed.

- **Wider selectors.** After a merge, an action by type or kind applies
  to more items. An action meant for rows could then run on the item
  header, and a drop could land in a swimlane. The rule in section 6.1
  (id or class only) prevents this. The class check of core 6.3 still
  fails closed. Tests must cover each lens role with a page that holds
  both a header and related rows.
- **Record `file`.** The download control fetches only on a user
  activation, never on load or on a frame. Every current rule stays: the
  core 10.1 path rules, a fetch under the server base with the page
  credentials, never a navigation. The server still sends
  `Content-Disposition: attachment`, `nosniff` and `sandbox`, and checks
  access on each fetch.
- **`open-url@1`.** It sends nothing to the server. A same-origin path
  opens without asking, as a menu `href` does today. Another origin
  follows question 5. The allowed addresses stay as today: `http`,
  `https` and paths that start with exactly one `/` and pass the core
  10.1 path rules. Its manifest `doc` must say that the client opens an
  address outside Halyard (core 6.1.3).
- **`record@1` in every lens.** `thumb`, `looks` with `href`, `file` and
  `category` become legal on records in every lens, including the item
  header and the list. The thumb rule (server path only) and the link
  rules must hold in every renderer, not only in the card and row
  renderers.
- **Lead blocks.** The shape check accepts more pages. It still fails
  closed: only the listed lead types may come before the body, and any
  other block sends the page to the outline. A lead block that does not
  scroll must not cover the body.
- **Main entries from action weight.** The phone tab bar reads
  `weight: main` from id-targeted navigation actions. The checks of
  section 11.1 stay.
- **Form roles.** A role only changes where a form is drawn. The inputs,
  their values and what the form sends stay those of the core form. A
  collapsed group never hides a page form.

Nothing in the proposal adds data that leaves the client.

## 9. Open questions for Jeroen

1. **Record merge scope.** Merge all four into `record@1`, or keep
   `bar@1` apart because a timeline needs its span? Merging moves the
   check from the type to a prop.
2. **Names.** `record@1` or `item@1` (which clashes with the item lens)?
   `list@1` for the menu lens? `places@1` and `people@1`?
3. **`current` prefix.** Does rela need a `current` prefix wider than the
   navigation path anywhere? If not, drop it.
4. **Nested entries.** Should a group carry a navigation action, so a
   parent entry can be both a heading and a link? Or keep `level`?
5. **Other origins.** On the web, a menu entry of another origin opens
   today without asking. Keep that for `open-url@1`, or always show the
   address first?
6. **Dashboard.** Keep the lens with `group@1` tiles, or let any page
   with a `grid@1` of groups be a dashboard and drop the lens?
7. **Unused kinds.** rela uses no layout kinds, `shade@1` or
   `depends@1`. Keep them now, or drop them until a screen needs them?
8. **Core items.** Which of section 7 should go to core before v1?
