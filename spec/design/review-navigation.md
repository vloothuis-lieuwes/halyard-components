# Design: review navigation on item pages

Status: accepted by Jeroen on 2026-12-07

Long, dense item pages, such as rela's review and version screen, need
two aids: a list of the page's sections, and a stepper over the changes
in its `diff@1` blocks ("Wijziging 3 van 22"). This design adds one
`item@1` lens prop, `navigate`. The server says which aids the page
offers. Each client draws them in its own chrome and builds them from the
page it already holds.

It also depends on the layout kinds of section 16 (`stack@1`,
`grid@1`) being drawn in their wide form. Today every client draws them
as one column (`web/src/register.ts`, "drawn in their narrow form for
now"). Section 4 covers that work.

## 1. Problem

The server could send the sections as menu entries. That list duplicates
the page, drifts from it after a frame, and cannot know which section is
in view. The client holds every label and every hunk, so the client
should build both aids.

A first draft made them blocks (`contents@1`, `changes@1`). The review
showed that blocks cannot work: a block is drawn in block order, so on a
phone, and on every client today, it lands after the whole document. A
block also cannot fall back to nothing: core 13 prints every entry.

## 2. Design

### 2.1 The prop

`Page.props.navigate` on an `item@1` page: a list holding `contents`,
`changes`, or both. Unknown values are ignored. Other lenses ignore the
prop. A client without support ignores it too; the page stays complete,
because both aids only move the view.

### 2.2 What counts

Both aids read the page body as the client draws it:

- Only drawn children count: the open tab's children, not those of
  closed tabs. A collapsed `part@1` counts; jumping into it opens it.
- They recompute after every frame that changes the body (full page,
  patch and edit frames, core 9) and when the user opens another tab.
  Recomputing is debounced to at most once per 250 ms.

### 2.3 Contents

- Entries are `section@1` and `part@1` markup with a label that is not
  blank after trimming, two levels deep. `tab@1`, `group@1`, forms and
  unlabelled layout markup add no entry; the children of unlabelled
  layout count at their parent's level.
- A first-level entry with children is a heading over its children, as
  "Basis gegevens" over "Naam verwerking" in the mock. A heading can be
  chosen too.
- An entry is **changed** when its markup holds a `diff@1` with an
  `insert` or `delete` hunk. The client stresses it, for example in bold,
  and tells assistive technology. The terminal adds a marker such as `•`.
- The current entry is the deepest entry whose heading is the last one
  above the top of the view. Swift and the terminal use the entry the
  user last chose.
- Choosing an entry moves the view and the focus to its heading.

### 2.4 Changes

- A **change** is a run of `insert` and `delete` hunks with no `equal`
  hunk between them, in one `diff@1` block, in page order. An empty
  `equal` hunk does not end a run. A replaced word is one change.
- The client shows "n of m" in its language, previous and next, and a
  list of changes. A list item shows the label of the section that holds
  the change and the start of its text.
- Before the first move, n is empty ("22 changes"). A move marks the
  current change in the diff, moves the view to it and announces "n of m"
  politely. The announcement is debounced with the recount.
- After a recount the client keeps the current change when the same
  block still holds a change with the same text at the same position
  among changes with that text. Otherwise it clears n. It never moves the
  view on a frame.
- With m = 0 it says "No changes" and previous and next are off.
- When a `diff@1` in the page was cut at its hunk limit, the stepper says
  the count is incomplete.

**Drawing while stepping.** Each change needs a place on screen to move
to. While `changes` is offered:

- Web draws each `diff@1` as its hunks come, with one element per
  change, instead of its own word diff of the rebuilt texts (section
  11.6 allows both). Markdown diffs keep their own diff and mark the
  rendered block that holds the change.
- Swift splits a diff into one `Text` per paragraph, each with an id, so
  `ScrollViewReader` can move to the paragraph that holds the change.
- The terminal opens the diff block in its detail view, scrolled to the
  line of the change.

The versions to compare stay a server concern: a query form `choice`,
as today.

### 2.5 Per client

| Client | Contents | Changes |
|---|---|---|
| Web | A `nav` column at the end side of the page when the area is `expanded` or wider; a "Contents" button with a popover below that. | Previous and next buttons and a popover list in the page toolbar. |
| Swift | A list in the inspector column on macOS and iPad; a "Contents" toolbar button with a sheet on iPhone. | Toolbar buttons and a menu. |
| Terminal | A jump list behind the `g` prefix (core 10.4). | `g n` and `g N` through the same prefix, so no bare keys clash with action keys (section 5). The status line shows "n of m". |

## 3. Threat model

The aids read the page and send nothing to the server, so there is no
new privacy or authorization risk. The risks are in what they draw and
how much work they do.

| Threat | Mitigation |
|---|---|
| A label holds markup or script (XSS). | Labels and hunk text are drawn as text, never as HTML. |
| Server ids used as DOM ids clobber globals or collide. | The client makes its own anchor ids or keeps element references. |
| Many sections, hunks or frames make the client slow. | At most 200 entries and 2000 changes per page; past a cap the aid says the list is incomplete. Counting is linear in the hunks. Recounts and announcements are debounced (2.2). The caps go in the section 13 table. |
| The page moves the view without consent, for example to pull the reader away from a change. | The view moves only on a user action in an aid. Frames never move it. |
| A server hides a change from the stepper. | The stepper is a reading aid, not an audit control. A cut diff is reported as incomplete (2.4). Servers must not present the count as proof of review. Residual risk: changes in closed tabs are not counted, and the stepper does not say so. |
| Closed tabs leak into the list. | Only drawn children count (2.2). |
| A section label imitates the aids' own text, such as "Wijziging 3 van 22". | The aids sit in client chrome, apart from page content, with their own heading. Section labels in the list are drawn as list items, never as the stepper's status text. |
| Terminal keys clash with action keys or cannot be turned off. | Only the `g` prefix is used, which core 10.4 already lets the user turn off. |

## 4. Layout kinds in their wide form

The mock puts the review card and the contents list beside the document.
This needs a `stack@1` whose axis is `row` from `expanded` up: the main area
beside the aside when the area is `expanded` or `wide`, stacked below
that. Web, Swift and the terminal do not do this yet. The same work
draws `stack@1` with `axis: row` and `grid@1` in their wide forms. This
is components work with no spec change.

## 5. Open questions

1. Should "changed" also cover blocks with open comment marks? The
   review advises deferring this: marks count Markdown source (section
   12.2), which makes mapping them harder.
2. Should a contents entry show the number of changes instead of bold
   alone?

## 6. Review

One design review by a fresh agent, on the block-based draft. Changes:

- Replaced `contents@1` and `changes@1` blocks with the `navigate` lens
  prop. Blocks are drawn in block order and cannot fall back to nothing
  (core 13).
- Defined how each client draws a diff while stepping, so "n of m"
  matches what the user sees.
- Named the markup kinds that make entries, blank labels, heading entries
  and the current entry.
- Recount on every kind of frame and on tab changes, debounced.
- Terminal keys use the `g` prefix instead of bare `n`.
- Added the cut-diff case, label spoofing and key clashes to the threat
  model.
- Added section 4: a main area beside an aside is not drawn side by side on any client yet.
