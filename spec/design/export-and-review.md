# Export menu and review-then-apply dialog (design, awaiting review)

Status: proposal for Jeroen's design review. No code yet.

Source: the OpenVWR DPIA mockup (`dpia-sessie.html`): the "Exporteren"
menu (`exportMenu`), the "Verwerking bijwerken" dialog (`syncFields`,
`renderModal` case `sync`) and the done tag (`syncBtn`).

## A. Action menu with a description per entry

### What the mockup does

A menu button "Exporteren" opens a list. Each entry has a label and an
optional second line, such as "Opgemaakt in de huisstijl van de
gemeente". Choosing PDF opens a preview with a download button. The other
entries download a file at once.

### What exists

| Need | Existing (before this change) | Gap |
|---|---|---|
| One menu button for several actions | `props.menu` (vocabulary 15), drawn by `actionMenu` in `web/src/ui.ts` | None. |
| A description per entry | Core action member `help` ("Longer text", core 6.1) | The web client shows `help` only as a `title` tooltip. |
| A download from a menu entry | `download@1` is a link kind (vocabulary 4), drawn with the file's block | No action can start a download. An action cannot use `download@1`: type names are unique across the set (manifest 3). |
| A PDF preview | Nothing | Vocabulary 4 forbids opening a download in a web view. Out of scope. |

Without spec changes a server can already do this: menu entries of kind
`open` with intent `task` lead to an export page that holds one block per
format, each with a `download@1` link. That costs the user a second click
and a screen.

### Proposal

1. **Descriptions (no new prop).** Vocabulary 15 gets one rule: a client
   that draws an action menu shows the action's `help` as a second, muted
   line under the label. It is plain text on one line; the client removes
   control and bidi characters as for `copy@1`, and shows at most 120
   characters (more is cut with an ellipsis; the full text stays the
   accessible description). Outside a menu, `help` keeps its current use.
   Every client already has `help`, so there is no fallback to define.

2. **Downloads become one action kind, `halyard-components.download@1`.**
   The link kind `download@1` is removed (decided in review: no
   production apps depend on it). Props: `path` (core, path rules of core
   10.1) and `name` (suggested file name, default the server's). The
   fetch rules of vocabulary 4 stay as they are: a GET under the server
   base with the page's credentials, never a navigation, the same server
   headers and access check. Core 6.1.4 applies: it runs only on the
   user's activation of its own control, once per activation. While a
   fetch of a path runs, the client does not fetch it again. On failure
   the client shows "Download failed." in a notice. The
   manifest `doc` names what leaves the client: one GET of `path` to the
   server. Being an action, a download gets placement (toolbar, menu,
   card, row), `help`, `weight`, `key`, `confirm` and fail-closed class
   capabilities for free.
   - A file that is content, such as an attachment, is a block that
     describes it (name, size) with a block action of this kind, drawn on
     its card like any block action. This replaces the link's "Files"
     list.
   - A file made on request, such as an export, is a page action,
     usually in a `props.menu` menu.

3. **Fallback.** A client without the kind in its caps does not offer the
   action (core 6.1.1); the file block, if any, still shows. Web, SwiftUI
   and terminal all implement the kind in this change, since they draw
   download links today. The Go builder is `vocab.Download`.

   Migration: remove `links/download@1.json`, the link renderers in web
   (`register.ts`, `ui.ts` link list and card downloads), SwiftUI
   (`Download.swift`, `Register.swift`, `Item.swift`) and the terminal
   (`go/tuilens`), and rewrite fixtures `item-tabs.json`,
   `fallback/links.json` and `widgets/item-command-output.json`. The
   download code itself (fetch, save, failure note) is kept and moved
   behind the action. `manifest.released.json` is regenerated.

4. **Menu semantics (fixes an existing defect).** The current menu has
   `role="menu"` with plain buttons and no arrow-key handling, which tells a
   screen reader to expect a menu it does not get. Use the disclosure
   pattern instead: `<details>`/`<summary>` with `aria-expanded`, entries as
   buttons in a list, Tab and Shift+Tab move between them, Escape closes
   the menu and returns focus to the button. Each entry's description is
   linked with `aria-describedby`.

Clients: web as above. Terminal: the core action menu already shows the
help of the selected entry. SwiftUI does not group `props.menu` actions
yet, so it draws them as separate actions without descriptions (a
follow-up). All three list `download@1` in their caps.

Limits: `help` shown up to 120 characters in a menu. `name` at most 255
characters; the client removes path separators, control and bidi
characters, and drops a name that is then empty.

Non-goal: the PDF preview. It would need an embedded viewer for
server-made bytes; vocabulary 4 forbids that on purpose. A later design
could add a preview as an image page set, if Jeroen wants it.

## B. Review changes, then apply

### What the mockup does

A button opens a dialog: an intro, then a table with a checkbox, the
field, its current value (struck) and its new value (highlighted), all
rows checked. The confirm button reads "7 wijzigingen naar OpenVWR". After
applying, the button becomes the tag "Verwerking V-0142 bijgewerkt".

### What exists

The core already covers the behaviour:

- An `open` action with intent `task` opens a page with a form; desktop
  draws it as a dialog, a phone as a sheet (core 10.1).
- A `multichoice` input with one choice per field, all in `values`, gives
  the checkboxes, pre-checked.
- Form markup carries `v` tokens per field and the submit action names
  them in `touches`, so the client sends preconditions and the server
  refuses with `stale` when the register or the DPIA changed since the
  review (core 6.5, 7.1).
- One submit applies the selection. The outcome dismisses the task; the
  source page's frame replaces the button with a status block.

What is missing is only the look: the field, current value and new value
on one row with the checkbox. Options I rejected:

- `diff@1` per field: built for text hunks, one block per field, no row
  layout, no tie to the checkbox.
- `record@1` rows in a `table@1` with a bulk action (core 6.8): the
  selection starts empty, a bulk submit may store some subjects and skip
  others, it needs the `many@1` cap, and it reads as a list to work in, not
  a confirmation.
- `help` per `boolean` input ("Nu: … Wordt: …"): works today and is the
  fallback below, but gives no table.

### Proposal

(Changed during implementation: the checkboxes are not drawn inside the table. A control cannot safely read rows from another block, and a mismatch would show wrong values beside a checkbox. The table and the `multichoice` input are drawn one after the other; `input` was dropped.)

A block type `halyard-components.changes@1`:

```json
{"id": "chg", "type": "halyard-components.changes@1", "label": "Wijzigingen in het register",
 "props": {"input": "apply",
           "rows": [{"key": "termijn", "label": "Bewaartermijn", "from": "3 maanden", "to": "30 dagen na afhandeling"},
                    {"key": "grondslag", "label": "Grondslag", "from": "", "to": "Art. 6 lid 1 sub e AVG, voorlopig"}]}}
{"id": "in:apply", "type": "halyard.input@1", "label": "Overnemen",
 "props": {"name": "apply", "input": "multichoice", "values": ["termijn", "grondslag"],
           "choices": [{"value": "termijn", "label": "Bewaartermijn"}, {"value": "grondslag", "label": "Grondslag"}]}}
```

- `rows`: at most 100. `label` at most 200 characters, `from` and `to` at
  most 2000 each, plain text. An empty `from` or `to` is drawn as "leeg"
  (i18n), not as a blank cell.
- `input`: the `name` of a `multichoice` input in the same form, placed
  directly after this block. When it is, the web client draws that input's
  checkboxes in the table's first column, one per row whose `key` is a
  choice value (core 6.5 lets a client replace the `multichoice` control).
  The input stays in block order and keeps its value form, so nothing is
  hidden. Choices without a row are drawn as plain checkboxes under the
  table; rows without a choice have no checkbox. When `input` is empty or
  does not match, block and input are drawn separately.
- Fallback: `entry@1` with one field per row, label `label` and value
  "from → to" (Go servers write it as text). The plain `multichoice` still
  works, so every client can review and apply.
- Drawing: a table with the form label as caption, column headers "Veld",
  "Nu", "Wordt". `from` in `<del>`, `to` in `<ins>`; marks never rely on
  colour alone (strike-through and a tinted background). A header checkbox
  selects all or none (tri-state). On a narrow screen each row becomes a
  stacked card with the same order.
- Confirm label: the server sends a fixed label, such as "Wijzigingen
  overnemen". I do not propose a live count in the label; a client may show
  "3 of 7 selected" under the table instead.
- Done state: the server's frame for the source page replaces the open
  action with a `text@1` or `record@1` in the lead with `tone@1` success.
  No new spec.

Keyboard and screen reader: Tab reaches the header checkbox, then each row
checkbox, then the form actions. Space toggles. Enter on a checkbox does
not submit. Each checkbox's accessible name is the row label; its
description is "Nu: from. Wordt: to." The table has real `th scope="col"`
headers. Escape closes the task dialog (core 10.2).

Generators: Go `vocab.Changes(rows, input)` with the fallback in
`vocab.Fallbacks`; Swift and terminal get the fallback until they draw it.

## Threat model

Assets: register and DPIA data, the user's session credentials, the
integrity of the register.

### Downloads (`download@1` action)

| Threat | Control |
|---|---|
| A path that leaves the server, such as `//evil` or a full URL, sends credentials elsewhere. | Core 10.1 path rules; the client fetches only under the server base, as for `download@1`. A bad path drops the action. |
| A served file runs as a page in the app's origin (stored XSS). | Never a navigation or web view; server sends `Content-Disposition: attachment`, `nosniff`, `CSP: sandbox`. |
| A spoofed file name, such as `rapport\u202Efdp.exe`. | Client strips control and bidi characters and path separators from `name`, and caps its length. |
| A user fetches an export of a DPIA they may not read. | Server checks access on every fetch, not only when it drew the page. |
| Clickjacking or an entry that appears under the pointer starts a download. | Core 6.1.4: only an activation of the entry, at most one per activation, ignore activations within 500 ms of the entry appearing. |
| Export generation is slow and can be abused. | Client: no second fetch of a path while one runs. Server: rate limit and size cap per user. |
| Exported Word or ODT carries active content from user text. | Server: no macros, fields or external references; text is escaped. JSON is generated, not templated. |
| Misleading description text. | `help` is plain text from the server, same trust as `label`; no Markdown, no links. |

### Review then apply (`changes@1` in a task form)

| Threat | Control |
|---|---|
| The register or the DPIA changes between review and apply (TOCTOU). | Form `v` token per row key, derived from both the current and the proposed value; `touches` names them; server refuses `stale` and the client shows the fresh proposal. |
| A client sends values of its own. | The submit carries only the selected keys. The server computes `to` from the DPIA again and never reads `from` or `to` from the request. Unknown or duplicate keys are refused with `invalid`. |
| A user applies changes without the right to edit the register. | Server checks write or propose rights on the processing activity for the submit, not only for showing the dialog. |
| Bypassing the owner's approval. | The server stores the changes as a concept when the mockup's workflow says so; the dialog cannot choose otherwise. |
| Partial apply leaves the register inconsistent. | One submit, all or nothing: `refused` stores nothing. |
| Double submit. | Core queue and busy state; the second submit fails its preconditions. |
| Hidden or spoofed text in values, such as bidi overrides. | `from` and `to` are plain text with bidi isolation (`<bdi>`); caps on length and rows. |
| No record of who changed what. | Server writes an audit entry per field with old and new value and the DPIA version. |

## Questions for the review

1. A: accept `help` as the menu description line? (Downloads as one
   action kind `download@1`, link removed: decided.)
2. A: leave the PDF preview out?
3. B: accept a `changes@1` block tied to a `multichoice` input, or keep B
   at zero spec (checkboxes with `help`) for now?
4. B: a fixed confirm label, or do you want a client-side count?
5. Scope: web renderer, Go builders, fixtures and gallery stories now,
   plus the download action in SwiftUI and the terminal (they lose
   downloads otherwise); `changes@1` and menu descriptions in Swift and
   terminal through fallbacks only?
