# Inventory: the Vue app of rela in Halyard

This file lists every kind of block and widget in the legacy Vue app of rela
(`frontend/` in the rela repository) and the Halyard types that draw it. Each
row is a story of the gallery app: the fixture `fixtures/widgets/<name>.json`,
served at `/w/<name>` under `/widgets` by `gallery serve`, and the story
`w-<name>` in the gallery. The index story `w-index` links them all.

Paths in the Vue column are relative to `frontend/`; `pkg/` is
`frontend/packages/rela-components/src/components/`.

A row's status is one of:

- **Covered**: core or this vocabulary already has the types. The story uses
  them with the same data as the Vue widget.
- **Built**: this vocabulary gained the types in a later pull request.
- **Missing**: this vocabulary can add it without a core change. The story
  describes the intended shape.
- **Needs core**: it needs a change in the Halyard core. See "Needs core".

The "rela sends" column says whether rela's Halyard mapping
(`internal/halyardui/pages/`) already sends the types the row needs.

## Summary

| Category | Rows | Covered | Built | Missing | Needs core |
|---|---|---|---|---|---|
| Values | 24 | 20 | 4 | 0 | 0 |
| Inputs | 23 | 17 | 6 | 0 | 0 |
| Board | 8 | 6 | 2 | 0 | 0 |
| Table | 6 | 5 | 1 | 0 | 0 |
| Calendar | 3 | 3 | 0 | 0 | 0 |
| Timeline | 2 | 1 | 1 | 0 | 0 |
| Dashboard | 8 | 7 | 1 | 0 | 0 |
| Thread | 6 | 4 | 2 | 0 | 0 |
| History | 4 | 4 | 0 | 0 | 0 |
| Item | 17 | 11 | 6 | 0 | 0 |
| Navigation | 9 | 7 | 2 | 0 | 0 |
| Overlays | 7 | 6 | 1 | 0 | 0 |
| Feedback | 4 | 4 | 0 | 0 | 0 |
| Toolbar | 2 | 2 | 0 | 0 | 0 |
| **All** | **123** | **97** | **26** | **0** | **0** |

## Rows

### Values

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Text | `src/widgets/TextWidget.vue` | The value as plain text; an empty value draws nothing. | None. | Core: `halyard.field` value. | Covered | yes | `w-value-text` |
| Long text | `src/widgets/TextareaWidget.vue`<br>`src/components/common/PropertyDisplay.vue` | Plain text with its line breaks, full width when longer than 60 characters. | None. | Components: `text@1` `text`. | Covered | yes | `w-value-longtext` |
| Markdown body | `src/components/entity/EntityBody.vue`<br>`src/components/forms/milkdown/entityRefNode.ts` | Rendered Markdown: headings, lists, links, entity references as title links, code. | Links open; the pencil opens the editor (see Markdown editor). | Components: `text@1` `markdown` (vocabulary 12). | Covered | yes | `w-value-markdown` |
| Number | `src/widgets/NumberWidget.vue` | The number as typed, right-aligned in tables. | None. | Core: `halyard.field` with `kind: number` and `raw`. | Covered | yes | `w-value-number` |
| Money | `src/widgets/NumberWidget.vue`<br>`src/utils/format.ts` | An amount in its currency, such as € 3.500,00, with the currency's minor digits. | None. | Core: `halyard.field` with `kind: money`, `raw` and `currency`. | Covered | yes | `w-value-money` |
| Date | `src/widgets/DateWidget.vue` | An absolute medium date, such as Dec 10, 2026, never shifted by a time zone. | None. | Core: `halyard.field` with `kind: date`. | Covered | yes | `w-value-date` |
| Date and time | `src/widgets/DatetimeWidget.vue` | A medium date and short time in the user's time zone. | None. | Core: `halyard.field` with `kind: instant`. | Covered | yes | `w-value-datetime` |
| Boolean | `src/widgets/CheckboxWidget.vue`<br>`src/widgets/viewRouting.ts` | A dimmed ticked or empty box on a detail page; Yes or No in table cells. | None (read only). | Core: `halyard.field` value Yes or No. | Covered | yes | `w-value-boolean` |
| Enum tag | `src/widgets/SelectWidget.vue`<br>`src/components/ui/Badge.vue`<br>`src/utils/styleColors.ts` | A rounded coloured pill per value; colour from the schema styles, grey by default. | None. | Components: `looks@1` swatches on `record@1` (vocabulary 8). | Covered | yes | `w-value-enum` |
| Multi-select tags | `src/widgets/MultiSelectWidget.vue`<br>`src/components/ui/Badge.vue` | One coloured pill per value, each in its own colour; a dash when empty; more than five values as a comma list. | None. | Components: `fieldTags` on `record@1` (vocabulary 2). | Built | no | `w-value-tags` |
| Status with moves | `src/components/forms/StatusControl.vue` | A large coloured status pill with a caret. | Click opens a menu of the allowed moves only, named by the move label. | Components: `looks@1` on the item's `record@1`, field actions grouped by `props.menu` (vocabulary 15). | Covered | yes | `w-value-status` |
| Recurrence | `src/widgets/RruleWidget.vue` | The rule as words, such as every week on Monday. | None. | Core: `halyard.field` value (the server writes the words). | Covered | yes | `w-value-rrule` |
| Rows (sub-table) | `src/widgets/RowsWidget.vue` | A small table with one column per row field, issue lines under rows in error, '{n} rows' in dense cells. | None. | Components: `record@1` blocks in a `group@1` on an item page. | Covered | yes | `w-value-rows` |
| File attachments | `src/widgets/FileWidget.vue`<br>`pkg/task/RlAttachmentList.vue`<br>`pkg/task/RlAttachmentCard.vue`<br>`src/widgets/FileCellWidget.vue` | A card per file: kind icon, name, 'kind · Download'; 'No file attached' when empty. | Download; drop or pick a file to add (see File upload). | Components: `download@1` links to an `entry@1` describing the file. | Covered | yes | `w-value-file` |
| Image | `src/widgets/FileWidget.vue (display.image)` | A large image preview; 'No image' when empty. | Remove; replace by upload. | Components: `text@1` `markdown` with an image from a server path (vocabulary 12). | Covered | yes | `w-value-image` |
| Image thumbnail | `src/widgets/ImageCellWidget.vue` | A 32 by 32 thumbnail in a table cell or card, lazily loaded; the file name when it fails. | None. | Components: `thumb@1` on `record@1` (vocabulary 8). | Built | no | `w-value-thumbnail` |
| URL and email link | `src/widgets/UrlWidget.vue` | An accent link: the link text or the URL cut at 40 characters, full URL on hover; mailto for email. | Opens in a new tab (mailto in the mail app). | Components: `fieldLinks` on `record@1` (vocabulary 2). | Built | partial: sends the URL as text | `w-value-url` |
| External reference | `src/widgets/ExternalRefWidget.vue` | The id of a record in another system, linked when an address is known; '-' when empty. | Opens the other system in a new tab; read only with 'Set by the {system} sync' in forms. | Components: `fieldLinks` on the field that holds the id (vocabulary 2). Core: a `readonly` input with `help` in forms (6.5). | Built | partial | `w-value-external-ref` |
| Relation | `src/components/forms/InlineRelationValue.vue` | Target titles as links, or coloured badges; a dash when empty. | Links open the target; when writable a menu of candidates re-points or toggles the edge. | Components: a field action of kind `open` drawn as the value (vocabulary 5), related rows in a `group@1`. | Covered | yes | `w-value-relation` |
| Inaccessible value | `src/components/common/InaccessibleField.vue` | '🔒 inaccessible' in muted italics; a tooltip gives the reason. | Hover shows the reason. | Core: the server sends the text as the field value. The reason goes in the value text or a `text@1`. | Covered | yes | `w-value-inaccessible` |
| Lease badge | `src/components/common/LeaseBadge.vue` | A small blue box 'Claimed by {user} ({tool})'. | Hover shows the full text. | Components: a claim field on `record@1`. | Covered | yes | `w-value-lease` |
| Busy indicator | `pkg/feedback/RlBusyIndicator.vue` | Three pulsing dots, 'Planning · 3h' and '+N' on a card or row. | None. | Components: `tone@1` `active` and a status field on the record. | Covered | yes | `w-value-busy` |
| Avatars and presence | `pkg/data/RlAvatar.vue`<br>`src/components/entity/PresenceAvatars.vue` | Initial circles coloured by name, '+N' when there are many; the name on hover. | Hover shows the name. | Components: `presence@1`. | Covered | yes | `w-value-avatars` |
| Totals | `pkg/data/RlTotals.vue`<br>`src/components/entity/sectionTotals.ts` | Label and value rows under a table, the last one emphasised; unset values left out. | None. | Core: `halyard.entry@1` fields after the rows. | Covered | yes | `w-value-totals` |

### Inputs

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Text field | `src/widgets/TextWidget.vue`<br>`pkg/form/RlTextField.vue` | A one-line input. | Typing; Enter submits the form. | Core: `halyard.input@1` `input: text` with hints (6.5.3). | Covered | yes | `w-input-text` |
| Text area | `src/widgets/TextareaWidget.vue`<br>`pkg/form/RlTextarea.vue` | A three-line text area that grows with its content. | Typing; Enter adds a line. | Core: `input: longtext`. | Covered | yes | `w-input-longtext` |
| Markdown editor | `src/components/forms/milkdown/MilkdownEditor.vue`<br>`EditorToolbar.vue`<br>`LinkDialog.vue`<br>`LinkTooltip.vue` | A WYSIWYG editor with a toolbar: bold, italic, strike, code, link, headings, lists, task list, quote, code block, table, undo. | Toolbar commands; the link dialog checks the scheme; the body is kept on leave. | Core: `input: longtext` with `format: markdown` (6.5.2). | Covered | yes | `w-input-markdown` |
| Markdown editor in a modal | `src/components/forms/InlineCreateFormModal.vue`<br>`src/components/forms/milkdown/EditorToolbar.vue` | The Markdown editor with its toolbar on a form over the page, as for editing a description. | Toolbar buttons and arrow keys; Escape closes the dialog; focus stays in it. | Core: `input: longtext` with `format: markdown` on a page opened with `intent: task` (6.5.2, 10.1). | Covered | yes | `w-input-markdown-modal` |
| @-mention menu | `src/components/forms/milkdown/MentionMenu.vue`<br>`src/composables/useMentionMenu.ts` | A floating list of types and entities while typing @ in the editor, title and id per row. | @ opens it; arrows and Enter pick; Backspace clears the scope chip. | Core: `input: longtext` with `format: markdown` and `suggest`; the source page's blocks carry `props.insert` (6.5.2). | Covered | no | `w-input-mention` |
| Number field | `src/widgets/NumberWidget.vue`<br>`pkg/form/RlNumberField.vue` | A number input with min, max and step from the schema scale. | Typing; arrows step. | Core: `input: number` with `min`, `max`, `step` (6.5.3). | Covered | yes | `w-input-number` |
| Date field | `src/widgets/DateWidget.vue`<br>`src/utils/naturalDate.ts` | A date picker plus a 'Date in words' box (e.g. next friday) with a live preview. | Pick a date or type a phrase; Enter settles it. | Core: `input: date`. Parsing words is client sugar. Web: a field in the shell's language with a calendar (`hyc-date-field`, core 6.5), also in toolbar filters and inline cell edits. | Covered | yes | `w-input-date` |
| Date and time field | `src/widgets/DatetimeWidget.vue` | A date-time input with 'Times shown in Europe/Amsterdam' under it. | Pick; the local time is sent as UTC. | Components: input type `halyard-components.datetime` (vocabulary 18). | Built | no | `w-input-datetime` |
| Select | `src/widgets/SelectWidget.vue`<br>`pkg/form/RlSelect.vue` | A native select with 'Select...' first. | Pick a value. | Core: `input: choice`. | Covered | yes | `w-input-choice` |
| Coloured select | `src/widgets/SelectWidget.vue`<br>`pkg/form/RlSelect.vue` | The chosen status as a coloured badge, as in field views. | Pick a value; the colour follows the pick. | Components: decoration `halyard-components.looks@1` on the input (vocabulary 8.1, core 20.5). | Built | no | `w-input-choice-colors` |
| Inline option picker | `src/components/forms/InlinePropertyValue.vue`<br>`pkg/form/RlOptionSelect.vue` | The value bare until hover; a list of options drawn as badges; 'Empty' for no value. | Arrows, Home, End, Enter; picking is the edit, saved at once. | Core: autosave form (6.5.4) with a `choice` input. | Covered | yes | `w-input-inline-choice` |
| Multi-select | `src/widgets/MultiSelectWidget.vue`<br>`src/components/ui/TagSelect.vue`<br>`pkg/form/RlMultiSelect.vue` | Chips with a search box; inline as a checkbox list of badges. | Tick or untick; search; no new values. | Core: `input: multichoice`. Web: five or more choices open as a list (`hyc-multi-choice`, core 6.5); a short toggle set, such as weekdays, stays checkboxes. | Covered | yes | `w-input-multichoice` |
| Checkbox and switch | `src/widgets/CheckboxWidget.vue`<br>`pkg/form/RlCheckbox.vue`<br>`pkg/form/RlSwitch.vue` | An 18 px box with a tick, or a switch in settings. | Toggle; saved at once inline. | Core: `input: boolean`. | Covered | yes | `w-input-boolean` |
| Relation picker | `src/components/forms/RelationPicker.vue`<br>`src/components/forms/EntityPickerModal.vue` | Chips 'title (id)' with a lock or remove button; a search list of candidates with type and id. | Search from 2 characters; arrows and Enter pick; remove a chip. | Core: `input: relation` with `source` (6.5.2). | Covered | yes | `w-input-relation` |
| Create from a relation picker | `src/components/forms/RelationPicker.vue`<br>`src/components/forms/InlineCreateFormModal.vue` | '+ New {type}' under the picker's results. | Opens a create form; the new item becomes the value. | Core: `input: relation` with `create`; the create page's stored outcome names the item in `choice` (6.5.2, 7.2). | Covered | no | `w-input-relation-create` |
| Relation cards | `src/components/forms/RelationCards.vue` | A card per link with title, type, inline meta fields, a History button and remove; tints for added or changed. | Drag to reorder; search to add; edit meta fields; remove. | Components: `record@1` per link in a `group@1` with a manual-order `drop` (vocabulary 3), block actions, and an autosave form per link. | Covered | partial | `w-input-relation-cards` |
| File upload | `src/widgets/FileWidget.vue`<br>`pkg/form/RlFileField.vue` | A dashed drop zone 'Add file' or 'Replace', 'n / max', a progress bar while uploading. | Drop or pick; confirm before delete. | Core: `input: file` with `upload@1` (6.5.2, 11.1). | Covered | yes | `w-input-file` |
| Recurrence builder | `src/widgets/RruleBuilder.vue` | 'Every [n] [freq]', day toggles for weekly, a start date, a preview '↻ every …'. | Live preview; toggles. | Core: an autosave form of `number`, `choice`, `multichoice` and `date` inputs; the server writes the preview. | Covered | partial | `w-input-rrule` |
| Rows editor | `src/widgets/RowsWidget.vue`<br>`src/components/entity/EditableRowCells.vue` | A table with an input per cell, ↑ ↓ ✕ per row, '+ Add row', '{n} of {max} rows'. | Edit cells in place; move, remove, add. | Components: `table@1` with field actions whose `props.edit` makes the cell an input (vocabulary 5.2); manual order, a Remove row action and the quick add form. | Built | no | `w-input-rows` |
| Click to edit with autosave | `pkg/common/RlInlineEdit.vue`<br>`src/components/forms/AutoSaveIndicator.vue` | The read view in a button, muted 'Empty' when blank; a spinner, tick or warning per field while saving. | Click or Enter opens; Enter or leaving saves; Escape restores. | Core: autosave forms (6.5.4): bare inputs and per-input save state. | Covered | yes | `w-input-inline-edit` |
| Colour field | `src/views/SettingsView.vue`<br>`src/views/SettingsView.palette.ts` | Colour inputs in the palette editor of the settings page. | Pick a colour; derive the dark palette. | Components: input type `halyard-components.color` (vocabulary 18). | Built | no | `w-input-colour` |
| Segmented control and radio group | `pkg/data/RlSegmentedControl.vue`<br>`pkg/form/RlRadioGroup.vue` | Mutually exclusive options side by side. | Arrow keys move the choice. | Core: `input: choice`. The look is the client's choice. | Covered | yes | `w-input-segmented` |
| Order field | None: for a practice-test app | Choices to put in order: the placed ones numbered, the rest as buttons under them. | Click or Enter places a choice at the end; on a placed one it takes it back. | Components: input type `halyard-components.order` (vocabulary 18). | Built | no | `w-input-order` |
| Keys field | None: for a practice-test app | A one-line text field with a row of buttons under it, one per character such as é or ç. | A button puts its character at the cursor or over the selection; the field keeps focus. | Components: input type `halyard-components.keys` (vocabulary 18). | Built | no | `w-input-keys` |
| Radio field | None: for a practice-test app | Every choice in a bordered row with a radio button; one taken. | A click or Space takes a choice and keeps it; arrow keys move and keep on leaving. | Components: input type `halyard-components.radio` (vocabulary 18). | Built | no | `w-input-radio` |
| Graded radio field | None: for a practice-test app | The read-only answer after grading: the chosen choice and the right one tinted, with a check or a cross. | None. | Components: decoration `halyard-components.verdict@1` on a `halyard-components.radio` input (vocabulary 8.3). | Built | no | `w-input-radio-verdict` |

### Board

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Kanban columns | `src/views/KanbanView.vue`<br>`pkg/board/RlBoard.vue`<br>`pkg/board/RlBoardColumn.vue`<br>`pkg/layout/RlSectionHeading.vue` | Columns with a status dot, title, count and summary, and a list of cards. | Drag cards between and within columns; keyboard move; open a card. | Components: `board@1` with `group@1` lanes (`count`, `summary`, `tone@1`), `drop` gesture. | Covered | yes | `w-board-columns` |
| Collapsed column | `pkg/board/RlBoardColumnCollapsed.vue` | A narrow vertical strip with the column title. | Click to expand. | Components: `group@1` `collapsed` on a lane. | Covered | yes | `w-board-collapsed` |
| Swimlanes | `pkg/board/RlSwimlaneBoard.vue`<br>`pkg/board/RlSwimlane.vue`<br>`pkg/board/RlSwimlaneColumn.vue` | Horizontal lanes (such as assignee) by column, column headings once on top. | Drag across cells and lanes; fold a lane. | Components: `board@1` root `group@1` rows holding `group@1` lanes. | Covered | yes | `w-board-swimlanes` |
| Wall | `src/views/KanbanView.vue (wall`<br>grouping wall) | Lanes wrapped as a grid of panels, each with a list of cards and a count; group names editable in place. | Rename a group; drag between panels. | Components: `board@1` `layout: wall`; a markup action renames. | Covered | yes | `w-board-wall` |
| Board card | `pkg/board/RlBoardCard.vue`<br>`src/components/common/CardFieldList.vue`<br>`src/components/ui/WorldBadge.vue` | Id, title, stand-in world badge, claim badge and field lines 'Label: value'; note cards tinted. | Open (new tab with cmd); keyboard grab and place. | Components: `record@1` (`key`, `fields`) with `looks@1` and `tone@1`; `shade@1` for note tint. | Covered | yes | `w-board-card` |
| Quick add in a column | `src/components/kanban/KanbanQuickAdd.vue` | An input at the foot of a column or swimlane cell. | Enter creates the card in that column, clears, keeps focus; busy and error states. | Components: `board@1` lane form: a page form with one `text` input and a `submit` form action whose `props.lane` is the lane id (vocabulary 5.1). | Built | no | `w-board-quick-add` |
| Add column | `src/components/kanban/KanbanAddColumn.vue` | 'Add column' after the last column. | Type a name and press Enter; it adds a value to the field. | Components: `board@1` add-column form: a page form with one `text` input and a `submit` form action whose `props.lane` is the empty string (vocabulary 5.1). | Built | no | `w-board-add-column` |
| Truncated column and view text | `src/views/KanbanView.vue (kanban.truncated`<br>lead and footer) | '+12 more' under a column, a truncation banner, a text lead and footer Markdown. | Load more. | Components: `group@1` `count` on a lane with a `more` markup action; a `text@1` lead block and the `footer` page prop. | Covered | yes | `w-board-more` |

### Table

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Grouped table | `src/views/ListView.vue`<br>`src/components/lists/EntityList.vue`<br>`pkg/table/RlTable.vue`<br>`RlTableSection.vue`<br>`RlTableRow.vue` | Sections of rows with a title column and configured columns; collapse and 'show more' per section. | Sort by header (shift for more keys); j/k, Enter opens; select rows. | Components: `table@1` with `group@1`, toolbar sort form (vocabulary 5.1), `count`. | Covered | yes | `w-table-grouped` |
| Toggle cell | `src/components/lists/ListToggleCell.vue` | A checkbox or switch in a cell. | Click flips the value at once; it reverts on error. | Components: a field action drawn as the cell value (vocabulary 5) with `optimistic: set`. | Covered | yes | `w-table-toggle-cell` |
| Bulk action bar | `pkg/data/RlBulkActionBar.vue` | The selected count, actions (add to pile, export, delete) and Clear. | Select rows; run an action for all; Escape clears. | Core: bulk actions (`many: true`, 6.8). | Covered | yes | `w-table-bulk` |
| Pagination | `src/components/lists/Pagination.vue`<br>`pkg/data/RlPagination.vue` | Page numbers with an ellipsis, previous and next. | Click a page, previous or next. | Components: page actions with `intent: replace` and the page number in `footer`. | Covered | yes | `w-table-pagination` |
| Spreadsheet grid | `src/views/GridView.vue` | Rows per owner, one column per weekday, row and day totals, an add-row form. | Edit cells in place; arrow keys; paste a block; save on leave; previous and next week. | Components: `table@1` whose day cells are `number` inline edits (`props.edit`, vocabulary 5.2); a totals row without the edit class; page actions for the weeks. | Built | no | `w-table-grid` |
| Section table with totals | `src/components/entity/EntityDetail.vue (display: table)`<br>`SectionTableRowCells.vue`<br>`OrderedSectionRow.vue` | A table of related rows on a detail page with link cells, row actions and a subtotal block. | Reorder by handle or arrows; per-row actions. | Components: `record@1` in a `group@1` with manual order and an `entry@1` of totals. | Covered | yes | `w-table-section` |

### Calendar

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Calendar month | `src/views/CalendarView.vue`<br>`src/components/calendar/CalendarGrid.vue`<br>`CalendarEventChip.vue`<br>`CalendarLegend.vue` | A weekday header and a cell per day with event chips in the source colour, '+N more', and a legend of sources. | Drag a chip to another day; prev, today, next; month or week; toggle a source. | Components: `calendar@1` with `record@1`, period controls and source toggles (vocabulary 11.2, 5.1). | Covered | yes | `w-calendar-month` |
| Calendar week | `src/components/calendar/CalendarGrid.vue (week)` | Seven day columns with all-day and timed events. | As the month view. | Components: `calendar@1` `view: week`. | Covered | yes | `w-calendar-week` |
| Event preview | `src/components/calendar/EntityPreviewModal.vue` | A read-first detail of the clicked event over the calendar. | Open in full, edit, close. | Components: the `inspector@1` region (vocabulary 17), or `intent: task`. | Covered | yes | `w-calendar-preview` |

### Timeline

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Gantt | `src/views/GanttView.vue`<br>`src/composables/useGanttDrag.ts` | A tree gutter with names next to a time axis with ticks, a today line, bars with progress and roll-up bars for parents. | Drag or arrow-key the start and end; drill into a bar; zoom; earlier, now, later; tooltip. | Components: `timeline@1` with `record@1`, `group@1` summary spans, `drag` gestures, `depends@1`. | Covered | yes | `w-timeline-gantt` |
| Planned window and markers | `src/views/GanttView.vue (planned window`<br>overrun<br>breach<br>commit flag<br>past-commit hatch) | A faint planned window behind the bar, overrun segments past it, a breach mark, and a commit flag at a date. | Hover explains each mark. | Components: `plan` and `markers` on `record@1` (vocabulary 2). | Built | no | `w-timeline-plan` |

### Dashboard

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Count card | `src/views/DashboardView.vue (display: count`<br>sum<br>avg<br>min<br>max) | One big number with the card title and a link to the list. | The card link opens the list. | Components: `metric@1` in a `group@1`, a markup action for the link. | Covered | yes | `w-dashboard-count` |
| Breakdown card | `src/views/DashboardView.vue (display: breakdown)` | A row per group: label or enum badge, a horizontal bar, and the count. | None. | Components: `chart@1` with `shows: compare` and the counts in `fields`. | Covered | yes | `w-dashboard-breakdown` |
| Table card | `src/views/DashboardView.vue (display: table)` | A small table with link cells; label and value pairs on a phone. | Cell links. | Components: `record@1` blocks in a `group@1` (a card table, vocabulary 11.3); field actions make cells links. | Covered | yes | `w-dashboard-table` |
| Matrix card | `src/components/dashboard/DashboardMatrix.vue` | Rows by columns of counts, cells coloured by tone or shaded by count. | Each non-empty cell opens the list filtered on both values. | Components: `record@1` blocks in a `group@1` (a card table, vocabulary 11.3) with the counts as fields and `looks@1` scales as the shade; an `open` field action per cell, gated by the row class's `edit` (vocabulary 5). | Built | no | `w-dashboard-matrix` |
| Ratio card | `src/components/dashboard/DashboardRatio.vue` | 'matched / total (pct)' overall and per group. | None. | Components: `metric@1` and `record@1` in a `group@1`. | Covered | yes | `w-dashboard-ratio` |
| Line chart | `src/components/dashboard/DashboardRecordsChart.vue` | An SVG line per owner over time buckets, a legend and a fallback table. | None. | Components: `chart@1` with `shows: trend`. | Covered | yes | `w-dashboard-line` |
| Validation card | `src/views/DashboardView.vue (showValidation)` | Error and warning counts as badges, or a success message, with a link to the analysis. | Link to /analyze. | Components: `metric@1` with `tone@1` and a markup action. | Covered | yes | `w-dashboard-validation` |
| Sankey | `src/views/SankeyView.vue`<br>`src/utils/sankeyLayout.ts` | Column headings, bands between nodes, node labels, entity pips with '+N'. | Hover or focus a node highlights its paths; select a node. | Components: `flow@1`. | Covered | yes | `w-dashboard-sankey` |

### Thread

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Comments panel | `src/components/entity/CommentsPanel.vue`<br>`pkg/comment/RlCommentComposerBox.vue` | A header with open and total counts, comments with author, date, anchor or 'detached', and a composer. | Add, edit, delete, resolve, reopen; accept a suggestion. | Components: `thread@1` with `message@1`, a composer form (vocabulary 5.1) and message actions. | Covered | yes | `w-thread-comments` |
| Field comment badge | `src/components/entity/CommentIndicator.vue` | A count badge beside a field label; a popover with the field's thread and a composer. | Click opens the thread; Cmd+Enter posts. | Components: a field action labelled with the count that opens the thread in the `inspector@1` region. | Covered | partial | `w-thread-field-comment` |
| Comments on a text selection or a picture | `src/components/entity/TextSelectionComment.vue`<br>`TextCommentPopover.vue`<br>`BlockCommentOverlay.vue` | A floating 'Comment' button over selected text, highlights that open their thread, badges over images and diagrams. | Select text and comment; click a highlight or badge. | Core: block `marks`, the `quote` gesture and mark actions (3.1, 6.4). Components: marks on `text@1` Markdown (vocabulary 12.2). | Built | no | `w-thread-anchored-comment` |
| Channel messages | `src/components/entity/channels/OpenChannel.vue`<br>`pkg/channel/RlChannel.vue`<br>`RlChannelMessage.vue`<br>`RlChannelDecisions.vue` | A message log of prose or typed cards with properties, and buttons for pending decisions. | Reply, edit, remove with a reason; decide. | Components: `thread@1` with `message@1`; decisions are message actions. | Covered | yes | `w-thread-channel` |
| Inbox | `src/views/InboxView.vue`<br>`pkg/channel/RlInbox.vue`<br>`src/components/entity/channels/inbox/InboxWaitingItem.vue` | Sections for waiting sessions, unread mentions and replies, and unread channels; an empty state per section. | Open, mark read, answer inline. | Components: nav-entry-like rows: `record@1` in sections of a `table@1`, with actions. | Covered | yes | `w-thread-inbox` |
| Session stepper | `pkg/channel/RlChannelSession.vue` | The session's states in order, the current one marked, the next ones hinted. | None. | Components: `thread@1` with `steps@1` in the lead (vocabulary 1, 11.4, 11.7). | Built | no | `w-thread-session` |

### History

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Version history | `src/views/HistoryView.vue`<br>`src/views/RelationHistoryView.vue` | A version list (operation, vN, who, when), a compare bar, property rows before→after and a content diff. | Pick versions to compare; swap; restore. | Components: `diff@1` per change in sections per version, a query form for the compare pair, a restore action. | Covered | yes | `w-history-versions` |
| Rendered Markdown diff | `pkg/doc/RlRenderedDiff.vue`<br>`src/components/entity/SuggestionDiff.vue` | Both sides rendered, changed blocks tinted, changed words marked, unchanged runs folded. | Expand folds; step to the previous or next change; accept a suggestion. | Components: `diff@1` `format: markdown` (vocabulary 11.6). | Covered | yes | `w-history-rendered-diff` |
| Changes and audit log | `src/components/entity/ChangesPanel.vue`<br>`src/views/AuditView.vue`<br>`pkg/feedback/RlTimeline.vue` | A list or table of changes: operation, subject, summary, user, time, trigger. | Load more. | Components: `table@1` rows with `kind: instant` fields and a `more` action. | Covered | yes | `w-history-changes` |
| Conflict resolution | `src/views/ConflictsView.vue`<br>`src/views/RemoteConflictsView.vue` | A choice per conflicting property (ours or theirs), a side-by-side content compare and a manual edit. | Choose a side; edit by hand; apply. | Core: a form with a `choice` per property and a `longtext`; components: `diff@1` for the compare. | Covered | yes | `w-history-conflicts` |

### Item

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Detail header | `src/components/entity/EntityDetail.vue (.detail-header)`<br>`EntityTitle.vue`<br>`FaceToggle.vue`<br>`src/components/piles/PileToggles.vue` | Owner link, the title (editable in place), face links, pile toggles, presence avatars and actions. | Edit the title; switch face; toggle a pile; E edits, Del deletes, P and N step. | Core: page facts, page actions with keys. Components: `item@1` with the item's `record@1`, `presence@1`. | Covered | yes | `w-item-header` |
| Fields section | `src/components/common/PropertyDisplay.vue`<br>`src/components/forms/SectionEditForm.vue` | A label and value list, edited in place, with a save state per field. | Inline edit; autosave. | Components: `item@1` sections; core autosave form (6.5.4). | Covered | yes | `w-item-fields` |
| Content section | `src/components/entity/EntityBody.vue (display: content)` | Rendered Markdown with a sticky pencil button and an 'x/y done' count of task boxes. | The pencil opens the editor in place. | Components: `text@1` `markdown`; the block's edit action (`props.icon` `edit`, vocabulary 5.4) is a sticky pen in the block's top-right corner and opens the editor form as a task. | Covered | yes | `w-item-body` |
| Tick a task in Markdown | `src/components/entity/EntityBody.vue (task checkboxes)` | Task list boxes in the rendered body. | Click a box to tick it; the body is saved. | Components: `text@1` `markdown` with a block action of kind `submit` and `props.tick` (vocabulary 5.3): the task items (vocabulary 12.1) are checkboxes, and a click sends `values.task`, `values.done` and `values.text`. | Built | no | `w-item-task-ticks` |
| Cards section | `src/components/entity/EntityDetail.vue (display: cards)` | A grid of related cards with fields. | Click opens the item. | Components: `record@1` in a `group@1` on an item page. | Covered | yes | `w-item-cards` |
| Related list | `src/components/entity/RelatedSectionRows.vue`<br>`pkg/data/RlRelatedRow.vue`<br>`src/components/entity/MentionedByPanel.vue` | One line per related item: a glyph, the title and trailing values; '+ New' in the section header. | Open; create a related item. | Components: `record@1` in `group@1`, `related@1` links, a markup action. | Covered | yes | `w-item-related` |
| Nested tree | `src/components/entity/EntityDetail.vue (display: nested)` | A containment tree with twisties, values per node and a truncation note. | Expand and collapse nodes; open a node. | Components: nested `group@1` with `collapsed` and `count` (vocabulary 2), a `record@1` per node. | Built | partial | `w-item-nested-tree` |
| Accordion and disclosure | `pkg/data/RlAccordion.vue`<br>`pkg/common/RlDisclosure.vue`<br>`src/components/forms/SidePanel.vue` | Headed panels that open and close (+ and −), such as the side panel of a form or a folded comments panel. | Click a header to open or close it. | Components: `group@1` with `collapsed` (vocabulary 2). | Built | no | `w-item-accordion` |
| Detail side panel | `src/components/entity/EntityDetailPanel.vue`<br>`pkg/task/RlDetailPanel.vue`<br>`pkg/overlay/RlDrawer.vue` | The item beside the list (?selected=), with expand and close. | Expand to the full page; close. | Components: the `inspector@1` region (vocabulary 17). | Covered | yes | `w-item-inspector` |
| Aside with forms | `src/components/forms/SidePanel.vue` | A main form beside an aside that holds its Save button, two small forms of their own and the item's buttons. | Fill a form and send it with its button, wherever that is drawn; press an aside button. | Core: form actions name their form and their scope places them (6.5). Components: `stack@1` and `group@1` for the aside. | Covered | no | `w-item-aside-forms` |
| Implied labels and field icons | None: for a review request form | A request form with buttons but no visible heading, and a card whose reviewer and version have an icon in place of the label. | None. | Components: decoration `halyard-components.implied@1` (vocabulary 8.4); `icon` in `halyard-components.looks@1` (vocabulary 8). | Built | no | `w-item-implied-labels` |
| Comments on a section | None: for a review of a register entry | A speech bubble with the number of comments beside a section's heading. | Click opens the comments. | Components: the comment action, a markup action with `props.icon` `comment` (vocabulary 5.5). | Built | no | `w-item-comments` |
| Flow run | `src/components/flows/FlowRunCard.vue`<br>`src/views/FlowRunView.vue`<br>`src/components/flows/FlowWaiting.vue`<br>`FlowStepForm.vue` | State pill, wait reason (roles, timers), the step form, events newest first, lifecycle buttons. | Cancel, retry; fill and complete the step. | Components: `item@1` with the item's `record@1`, `log@1` for events, a core form for the step. | Covered | yes | `w-item-flow-run` |
| Flow state diagram | `src/components/flows/FlowDiagram.vue` | A Mermaid state diagram of the flow, the current state marked. | None. | Components: `steps@1` with the states in order, the current one marked (vocabulary 11.7); loops and branches as a field of the item's record. | Built | no | `w-item-flow-diagram` |
| Document view | `src/components/entity/DocumentsPanel.vue`<br>`src/views/DocumentView.vue` | A rendered document, a document picker, a 'cached' badge, an export menu. | Pick a document; refresh; export. | Components: `text@1` `markdown`, a query form with a `choice`, `download@1`. | Covered | yes | `w-item-document` |
| Proposed changes | `src/components/entity/LLMProposalDialog.vue`<br>`LLMBatchProposalDialog.vue` | Proposed property changes with checkboxes, grouped per item in the batch version, all unticked. | Tick changes or a whole item, then Apply. | Core: a form of `boolean` inputs and a submit. | Covered | yes | `w-item-proposal` |
| Review changes, then apply | (none; OpenVWR register sync) | Fields with the value now and the value they would get, then a choice of which to apply. | Untick changes, then Apply; one submit with preconditions. | Components: block `changes@1` and a `multichoice` input (vocabulary 11.13). | Built | no | `w-item-review-changes` |
| Command output | `src/components/entity/CommandModal.vue`<br>`src/components/common/ScriptErrorPanel.vue` | Streaming output lines, a status, files to download; a script error with message, file:line and stack. | Download; copy; close. | Components: `log@1`, `download@1`, `text@1`. | Covered | yes | `w-item-command-output` |
| Flashcard | None: for a practice-test app | A card with a front and a back, such as a word and its translation, and an optional picture on the back. | Click, Space or Enter flips it; Knew it and Not yet show once the back shows. | Components: `flashcard@1` with block actions (vocabulary 11.10). | Built | no | `w-flashcard` |
| QR code | Event invitation | A QR code with a readable address. | Scan the code or copy the link. | `qr@1` (vocabulary 11.12). | Built | no | `w-qr` |
| Team workshop | Team retrospective example | Grouped ideas, priorities and process diagram. | Review placements and the steps in the process. | `steps@1`, `clusters@1`, `matrix@1` and `diagram@1` (vocabulary 11.11). | Built | no | `w-workshop` |
| Assignment by drop | OpenVWR DPIA mockup: people onto questions, measures onto risks | A pool of people beside questions, each with its assigned people; measures beside risks. | Drag a person onto several questions (the person stays); remove one with its button; drag a measure onto a risk. The block's twin picks the target by keyboard. | Core `drop` gesture on the item lens with `props.keep` (vocabulary 3), `group@1` targets, a block action to remove. | Built | no | `w-assign` |

### Navigation

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Sidebar | `src/components/sidebar/Sidebar.vue`<br>`pkg/layout/RlSidebar.vue`<br>`RlSidebarGroup.vue`<br>`RlSidebarNavItem.vue`<br>`RlSidebarBadge.vue`<br>`RlNavStatus.vue` | Pinned entries, groups with icons, status markers with counts, pile rows, indented branches. | Navigate; expand a branch; group add button. | Components: `nav@1` with `group@1` and `record@1` entries (`icon@1`, badges from `fields`, `tone@1`, nested `group@1`; the current entry is derived). | Covered | yes | `w-nav-sidebar` |
| Space and world switcher | `src/components/sidebar/SpaceSwitcher.vue`<br>`pkg/layout/RlWorkspaceSwitcher.vue`<br>`src/components/sidebar/WorldSwitcher.vue`<br>`ProjectSwitcher.vue`<br>`AsOfPicker.vue` | The current space with a menu of the others; a world choice; a date to read at. | Pick a space; pick a world; pick a date. | Components: `places@1` at the top of a `nav@1`; a page form for the date. | Covered | yes | `w-nav-switcher` |
| Sidebar flyout | `src/components/flyout/SidebarFlyout.vue`<br>`FlyoutList.vue`<br>`pkg/layout/RlSlidePanelStack.vue`<br>`RlPanelListRow.vue` | A slide-out list beside the sidebar, and next to it the detail of the opened row. | Open a row into the next panel; expand to the full list; Escape closes. | Components: the `flyout@1` region (vocabulary 17). | Covered | partial | `w-nav-flyout` |
| View tabs | `pkg/layout/RlViewTabs.vue`<br>`src/views/PageView.vue` | A tab bar of views of one page, with counts. | Click a tab; arrow keys. | Components: `tab@1` (vocabulary 11.5). | Covered | yes | `w-nav-tabs` |
| Page header and back bar | `pkg/layout/RlPageHeader.vue`<br>`src/components/common/PageLayout.vue`<br>`BackButton.vue`<br>`pkg/layout/RlBackButton.vue` | Title, back to the list, previous and next with P and N, a '3/12' position. | Back; previous; next. | Core: page title and navigation (10.1); page actions with `key`. | Covered | yes | `w-nav-page-header` |
| Step bar | `src/components/pages/PageSteps.vue`<br>`PageWalk.vue` | A numbered step bar with Back and Next and a prompt; walk mode steps through rows 'n of N'. | Step links; back; next. | Components: `steps@1` with `numbered` and a `path` per step (vocabulary 11.7); core: Back and Next as page actions, 'n of N' as a field of the item's record. | Built | partial | `w-nav-page-steps` |
| Pile panel | `src/components/piles/PilePanel.vue`<br>`AddToPileMenu.vue`<br>`NewPileDialog.vue` | Pile items grouped by type, with checkboxes and a menu: step through, export, actions, remove. | Tick rows; menu actions; rename. | Components: `table@1` with bulk actions and an action menu (`props.menu`). | Covered | yes | `w-nav-pile` |
| Sidebar footer | `src/components/sidebar/SidebarFooter.vue`<br>`pkg/layout/RlSidebarFooterLink.vue` | Branch and sync status dot, a next-action chip, settings, remotes and conflicts links. | Click to sync; open links. | Components: `record@1` entries on a `nav@1` page with `tone@1` and a field for the badge. | Covered | yes | `w-nav-footer` |
| Top bar | None: the OpenVWR design | One row at the top: the app's name or switcher, labelled sections as dropdowns, loose entries, then the app's own controls; one Menu dropdown when the row does not fit. | Open a section; choose an entry; Escape closes. | Components: `nav@1` with `placement: top` (vocabulary 11.1); core: a menu lens's placement. | Built | no | `w-nav-topbar` |

### Overlays

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Action menus | `src/components/entity/EntityActionsMenu.vue`<br>`ExportMenu.vue`<br>`CopyMenu.vue`<br>`ConversionMenu.vue`<br>`FaceMenu.vue`<br>`src/components/common/SpaceCreateMenu.vue`<br>`pkg/overlay/RlMenu.vue` | Menus of sectioned actions: ⋯, Export, Copy, Convert, Create. | Arrow keys, Home, End, Escape. | Components: actions grouped by `props.menu` (vocabulary 15). | Covered | yes | `w-overlay-menu` |
| Copy a link or text | `src/components/entity/CopyMenu.vue` | Copy actions: the address of the page, or a text such as its number. | Copy; a notice says what was copied. | Components: action kind `copy@1` (vocabulary 19). | Built | no | `w-overlay-copy` |
| Export menu | `src/components/entity/ExportMenu.vue` | Export formats as a menu; each entry has a line saying what the format is for. | Choose a format; the file is saved. | Components: action kind `download@1` (vocabulary 19.2) in a `props.menu` menu with `help`. | Built | no | `w-overlay-export-menu` |
| Command palette | `src/components/ui/CommandPaletteModal.vue`<br>`pkg/overlay/RlCommandPalette.vue` | A quick-jump search over items with a spinner. | Cmd+K; type; arrows; Enter; Escape. | Core: shell `search` (10.5); the client draws the palette. This story shows the search page it reads. | Covered | yes | `w-overlay-palette` |
| Keyboard shortcuts | `src/components/ui/KeyboardShortcutsModal.vue`<br>`pkg/data/RlKbd.vue` | Groups of shortcuts: global, navigation, list, detail, form. | ? opens it; Escape closes. | Core: action `key` hints; the client lists them in its help. | Covered | yes | `w-overlay-shortcuts` |
| Confirm dialog | `src/components/ui/ConfirmModal.vue`<br>`pkg/common/RlConfirmDialog.vue` | A destructive question with Cancel focused. | Confirm; Cancel; Escape. | Core: action `confirm` (6.1.5). | Covered | yes | `w-overlay-confirm` |
| Modal form | `src/components/forms/InlineCreateFormModal.vue`<br>`src/views/QuickEntryView.vue`<br>`src/components/entity/ConversionModal.vue`<br>`DuplicateModal.vue`<br>`pkg/overlay/RlModal.vue` | A create, convert or duplicate form over the page. | Cmd+Enter submits; Escape cancels; add another. | Core: a form page opened with `intent: task` (10.1). | Covered | yes | `w-overlay-modal` |
| Text prompt | `src/components/entity/channels/ChannelTextDialog.vue` | A one-line or paragraph prompt, such as a removal reason. | Submit; cancel. | Core: a submit answered with `needs_input` (7.2) or a task form. | Covered | yes | `w-overlay-text-dialog` |

### Feedback

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Empty state | `pkg/feedback/RlEmptyState.vue`<br>`src/components/feedback/NotFoundState.vue`<br>`src/views/NotFoundView.vue` | 'Nothing yet' or 'No match' with an action; not found with a home link. | Create; clear filters; go home. | Components: `text@1` in a `surface@1` well, with actions. | Covered | yes | `w-feedback-empty` |
| Banners and callouts | `src/components/common/AsOfBanner.vue`<br>`ReadOnlyBanner.vue`<br>`WorldBanner.vue`<br>`pkg/feedback/RlBanner.vue`<br>`RlCallout.vue` | Strips such as 'Showing the state at Dec 1' with a way back, 'Read only', a world note; quiet asides. | Back to the present; open the writable face. | Components: `text@1` with `surface@1` tones; core page `warnings` (8). | Covered | yes | `w-feedback-banner` |
| Next action suggestion | `src/components/NextActionCard.vue`<br>`NextActionOffers.vue` | One suggestion with its action row; snooze, dismiss and mute behind one control. | Accept; snooze; dismiss. | Components: `text@1` with `surface@1` and block actions grouped by `props.menu`. | Covered | yes | `w-feedback-next-action` |
| Running job | `pkg/feedback/RlProgressBar.vue`<br>`src/components/entity/CommandModal.vue (status)` | A job's progress and status while it runs. | Cancel. | Components: `log@1` (`state`), `metric@1` for a percentage. | Covered | yes | `w-feedback-job` |

### Toolbar

| Kind | Vue component | What it shows | Interactions | Halyard | Status | rela sends | Story |
|---|---|---|---|---|---|---|---|
| Filter bar, chips and sort | `src/components/lists/FilterBar.vue`<br>`AdHocFilterMenu.vue`<br>`SortMenu.vue`<br>`SearchBox.vue` | A search box, '+ Filter' with a popover of controls, removable chips, a sort menu. | Type (250 ms); pick; remove a chip; sort. | Components: the toolbar form of `table@1`, `board@1`, `timeline@1` (vocabulary 5.1). | Covered | yes | `w-toolbar-filter` |
| Search view | `src/views/SearchView.vue` | A search input, filter chips, a result count and result rows (type, id, title, owner). | / focuses; filter; add results to a pile. | Components: `table@1` with a toolbar form; core search page (10.5). | Covered | yes | `w-toolbar-search` |

## Missing, by family

Each family was one pull request: the types or props in `spec/manifest/` and
`spec/vocabulary.md`, the web, Swift and TUI clients, tests, and the stories.
Every family is built, so no row is missing.

### Field links and tags

Built: `fieldLinks` and `fieldTags` on `record@1` (vocabulary 2 and 13).

- **Multi-select tags** (`w-value-tags`, built): `fieldTags`, a list of `{field, label, color}`. The client draws a field's tags in order as coloured pills in place of the value; more than five draw as the value text. The field value still holds the comma-joined labels for the outline.
- **URL and email link** (`w-value-url`, built): `fieldLinks`, a list of `{field, href}`. Only `http`, `https` and `mailto` are allowed. The client shows the full address and asks before it opens it (vocabulary 2, as section 12).
- **External reference** (`w-value-external-ref`, built): `fieldLinks` on the field that holds the id. In forms: a core `readonly` input with `help` 'Set by the Jira sync'.

### Thumbnails

Built: `thumb@1` on `record@1` (vocabulary 8 and 13).

- **Image thumbnail** (`w-value-thumbnail`, built): the decoration `thumb@1` with `path`, a server path (core 10.1 rules) of an image. The web client loads it through the app's image URL, as a Markdown image (vocabulary 12), and draws it 32 by 32 before the label in table rows and on cards. It ignores any other value and hides the image when it fails to load. Swift draws it the same way with HalyardUI's `ServerImage`, which fetches only paths that pass the core path rules, with the user's credentials, and draws nothing while it loads or when it fails. The terminal draws no thumbnail. A record that falls back to `entry@1` drops it.

### Board quick add

Built: lane forms and the add-column form on `board@1` (vocabulary 5.1). No manifest change: `props.lane` is a prop of a core `submit` action, which core 6.1 leaves free-form.

- **Quick add in a column** (`w-board-quick-add`, built): a page form (core 6.5) with one `text` input and a `submit` form action whose `props.lane` is a lane id is that lane's quick add. The web and Swift boards draw its input at the lane foot, also in swimlane cells. Enter sends it; a stored outcome clears it and the input keeps focus; a refusal keeps the text and shows the problem under the input; the web input is read-only while the submit waits. The first form per lane counts; any other is drawn above the lanes. The terminal board claims its lane forms and draws each quick add as a hint at the lane foot; `n` opens the focused lane's form box and `+` the add-column form.
- **Add column** (`w-board-add-column`, built): the same form with `props.lane` set to the empty string is the add-column control: a button with the action label after the last lane (after the first row with swimlanes) that opens the input, with Cancel.

### Steps

Built: the `steps@1` block (vocabulary 11.7), and `steps@1` in the lead of every lens (vocabulary 1, 6, 11.4).

- **Session stepper** (`w-thread-session`, built): `steps@1` with `steps`, a list of `{label, state, path}` with state `done`, `current`, `next` or `todo`. Web and Swift draw a bar: done steps ticked, the current one emphasised, next steps with a dashed marker. The terminal draws one line, `✓ Proposed → ● Discussing → ○ Decided`. In a thread, the lead stays above the conversation. The fallback is an `entry@1` with one field per step and its state.
- **Flow state diagram** (`w-item-flow-diagram`, built): `steps@1` on the item page with the flow's states in order and the current one marked. Loops and branches are not drawn; a `Transitions` field of the item's record lists them.
- **Step bar** (`w-nav-page-steps`, built): `steps@1` with `numbered` set. A step with a `path` is a link that opens it as Halyard navigation (core 10.1 path rules; a terminal offers it with `o`). Back and Next are core page actions. Walk mode's 'n of N' is a field of the item's record.

### Timeline plan and markers

Built: `plan` and `markers` on `record@1` (vocabulary 2, 3 and 13).

- **Planned window and markers** (`w-timeline-plan`, built): `plan`, a span of the same kind as `span` (dates or date-times; its progress is ignored), and `markers`, a list of `{at, label, tone}` with `at` a date or date-time, at most 20 per bar. Web and Swift draw the plan faint behind the bar with accent edges, the part of the bar outside it as amber dots (overrun), and each marker as a flag in its tone with a line through the row, at the end of its day. Hover shows the planned dates, the overrun in days and each marker's label and date. The terminal draws the plan as `░`, overrun as `▒` and a marker as `▼`, and puts the same text under the chart for the selected bar. A plan or marker with a bad date is not drawn. A drag moves the span only. The calendar ignores both. Not built: the past-commit hatch under the bar; hover says how far the bar ends after the plan.

### Collapsible groups

Built: `collapsed` and `count` on `group@1` (vocabulary 2).

- **Nested tree** (`w-item-nested-tree`, built): nested `group@1` markup is the tree, one group per node with the node's `record@1` (its values) first and its children after it. `collapsed` draws a group closed: the item lens shows its heading with a twisty and its count, and hides its children until the user opens it. When one group of a level has `collapsed`, every group of that level has a twisty. The user's choice holds for the life of the screen; a frame changes it only when it changes the prop. `count` larger than the blocks in the group shows '+N more' (the truncation note). Web: the heading is a button with `aria-expanded`. Swift: a `DisclosureGroup`. Terminal: `▸` and `▾`; Enter toggles, right opens, left closes. A group that holds an input block never folds (core 6.5). Not built: the section-wide note that the tree hit its size limit.
- **Accordion and disclosure** (`w-item-accordion`, built): sibling groups with `collapsed`, the first open and the others closed. Each opens on its own; there is no "one open at a time" mode.

### Comments on a section

Built: the comment action (vocabulary 5.5). No manifest change: `props.icon` and `props.count` are props of a core `open` action, which core 6.1 leaves free-form.

- **Comments on a section** (`w-item-comments`, built): web and Swift draw the bubble and its count in the heading row. Terminal: a plain markup action with its label, which states the count.

### Implied labels and label icons

Built: `implied@1` on markup (vocabulary 8.4) and `icon` in `look` (vocabulary 8).

- **Implied labels and field icons** (`w-item-implied-labels`, built): the decoration `implied@1` on a form and on a group in it, built with `vocab.Implied`, leaves their labels out and keeps them as headings for assistive technology. An `icon` in a `look` of `looks@1` stands for the label of a record field, which stays as the name and tooltip of the icon. Web and Swift draw both. Terminal: it draws every label, since it has no separate text for assistive technology.

### Inline cell edit

Built: inline edits in `table@1` cells (vocabulary 5.2 and 13). `props.edit` is a prop of a core `submit` action, which core 6.1 leaves free-form; `spec/manifest/structs/edit.json` declares the struct for documentation and decoders only, as `drag.json` does.

- **Rows editor** (`w-input-rows`, built): a field action of kind `submit` with `props.edit`, a struct `{input, choices, min, max, step}` with `input` one of `text`, `number`, `date`, `choice` and `boolean`. It applies where the class lists the field in `edit` (fail closed). The table draws the cell as an input that starts from the field's `raw`, else its `value` (a choice by value or label). A keep, as core 6.5.4 (Enter or leaving for text, number and date, a pick, a toggle; Escape drops the draft), sends the action with `values.value`; `optimistic: set` shows it at once. A number is checked against `min`, `max` and `step` first. The web cell shows saving, saved and failed with an icon and text, and a refusal's problems under the cell. Swift draws `TextField`, `Picker` and `Toggle`, shows saving, saved and not saved, and shows refusals at the cell. The terminal edits the cell under its cursor with Enter: a prompt for text, number and date (a number that fails its hints asks again), a menu for a choice, a toggle for a boolean; the cell shows a saving, saved or failed mark. An unknown input, a `confirm`, or a client that does not know `props.edit` gets the plain field action, which the server answers with `needs_input`. Not built: the Vue editor's ↑ ↓ buttons (the drag handle and the Move twin stand in) and the '{n} of {max}' limit, which the page footer states.
- **Spreadsheet grid** (`w-table-grid`, built): each day cell is a `number` inline edit with `min` 0, `max` 24 and `step` 0.25. In the web grid, up and down move to the same column, left and right at the ends of the text to the next cell, and Enter keeps and moves down. The terminal moves a cell cursor with left and right, marks it with brackets, and Enter edits the cell in a prompt. Not built: pasting a block of cells, the conflict view of a cell that another user changed (a `stale` refusal drops the draft and the page shows the new value) and Swift arrow keys between cells.

### Markdown task ticks

Built: task ticks on `text@1` (vocabulary 5.3) and one rule for task items (vocabulary 12.1). `props.tick` is a prop of a core `submit` action, which core 6.1 leaves free-form, so the manifest gains no type; the `text@1` doc names it. `fixtures/tasks/tasks.json` holds test vectors that the Go, web and Swift libraries run.

- **Tick a task in Markdown** (`w-item-task-ticks`, built): a block action of kind `submit` on `text@1` with `props.tick: true`, applied where the block's class lists it (fail closed). Task items are counted line by line: list items with a box, nested lists and lists in block quotes included, fenced code left out, numbered from 0 in line order. A click sends the tick with `values.task` (the index in decimal), `values.done` (`true` or `false`, the new state) and `values.text` (the item's text, so the server can refuse with `stale` when the source moved). The web client draws the boxes as checkboxes wherever it draws `text@1`, shows the new state at once, rolls it back on a refusal, and updates its 'x/y' count. Swift draws each task item as a button with a box and the count wherever it draws `text@1` without marks (the item lens and the block view), shows the new state at once and rolls it back on a refusal. A box the web parser draws but the rule does not count, such as in a `~~~` fence, stays read-only, and so does every box of a cut source. A task item in a block quote counts but the web client draws it as quote text; a task item in an HTML comment counts and is not drawn. The terminal draws every task item with ☐ or ☑; `x` on the block lists them, and picking one sends the tick, shown at once and rolled back on a refusal. Its block menu keeps the plain tick. The Go package has `Tasks`, `TickTask`, `TickValues` and `TickAction` for servers. Not built: the convert button per task item of the Vue editor.

### Dashboard cell actions

Built: field actions in the cells of a card table (vocabulary 5, 11.3 and 13). No manifest type changes; the `dashboard@1` doc names the card.

- **Matrix card** (`w-dashboard-matrix`, built): a card (a root `group@1`) whose blocks are all `record@1` is a card table: a title column, then one column per field key in first-seen order (at most 50). A field action applies to the cell of its field where the row's class lists the field in `edit` (fail closed), and its first one is drawn as the cell value, as in `table@1`. The server sends one `open` field action per column whose `to` fills the row's value with `{id}` (or one per cell targeting the row id), lists only the non-empty cells in each class's `edit`, and shades the cells with `looks@1` scales (step 0 for an empty cell). Web: the cell value is a link (a button under memory routing) named such as 'High, Ready: 3'; a path that breaks the core path rules is not offered. Swift: a `Grid` whose cells are `FieldValue` buttons, falling back to row lines when it does not fit. Terminal: the card table is drawn as lines; left and right move a cell cursor between the cells with an action, and Enter runs it. Not built: the axis titles over the columns and beside the rows (the card label names both), and the unplaced and truncated notes (a `text@1` in the card can say them).

### Marks on Markdown

Built: marks on the Markdown of `text@1` (vocabulary 12.2), on core marks, the `quote` gesture and mark actions (core 3.1, 6.4). No manifest change.

- **Comments on a text selection or a picture** (`w-thread-anchored-comment`, built): the server sends `marks` on the `text@1` body, one per comment it can still find, with `text` equal to `markdown` so the offsets count the source; a `quote` gesture action with `touches`, listed in the block's class; a mark-level `open` that shows the thread in the `inspector@1` region; and `resolve` on the marks whose class lists it. A comment whose passage is gone gets no mark and shows as detached in the thread. Web: marks are highlights over the rendered Markdown, a click (or Enter) runs the mark's only action or offers a choice, and selecting text in the body shows the core's floating Comment button. Swift: marks are a background on the Markdown, a tap runs the action or asks; quotes go through the twin. Terminal: marks are underlined; the block menu lists them; `v` (or the twin in the block menu) opens a selection view of the displayed text that sends the quote. Not built: badges over pictures and diagrams (a mark on a picture's source is not drawn), and marks on a body whose task boxes the Swift item lens draws.

### Input types

Built: app input types (core 6.5, vocabulary 18). The core gains no input type: a vocabulary names its own, and a client without a control draws it as `text`.

- **Date and time field** (`w-input-datetime`, built): `halyard-components.datetime`, a wall-clock time `YYYY-MM-DDTHH:MM` in the shell's time zone. The server converts it to and from an instant with the Go `vocab` helpers `ParseLocal` and `FormatLocal`: an untouched value keeps the stored instant, a skipped time is refused, a repeated time reads as the earlier one. It names the zone in `help` and in the field's version token. Web: a `datetime-local` input. Swift: a `DatePicker` read in UTC, with Add and Clear. Terminal: text with a placeholder. Not built: the Vue app's live preview of the zone note, which the server's `help` stands in for.
- **Order field** (`w-input-order`, built): `halyard-components.order`, the choice values in the chosen order joined by commas, such as `c,a,b`. The server lists the values with their labels in `help` and checks the value with `ParseOrder`. Web: the placed choices as a numbered list and the others as buttons (`hyc-order`). Swift: the same two lists, with a tap. Terminal: one list in which each placed choice shows its number.
- **Keys field** (`w-input-keys`, built): `halyard-components.keys`, one line of free text. The server lists the characters in `choices` and checks them with `CheckKeys`. Web: the text field with a button per character under it. Swift and terminal: text, because their keyboards have the characters.
- **Radio field** (`w-input-radio`, built): `halyard-components.radio`, one choice value with every choice in view. The server lists the values with their labels in `help` and checks the value with `ParseRadio`. Web: a native radio per choice in a bordered row (`hyc-radio`); a read-only radio is a list with the chosen value marked. Swift: a button per choice in a bordered row with a circle that fills when chosen; a tap chooses and keeps; a read-only radio shows the rows with the chosen one marked. Terminal: text, as for any app type without a control.
- **Graded radio field** (`w-input-radio-verdict`, built): the decoration `verdict@1` on a read-only `halyard-components.radio` input marks choices as `correct` or `incorrect` by choice value. The server sends it only once the answer is final, builds it with `vocab.Verdict`, and also puts the verdict in text, such as a `text@1` with `tone@1`. Web: a marked row is tinted in the success or danger tone and ends in a text glyph (✓ or ✗) hidden from assistive technology, which reads "correct" or "incorrect" instead. Swift: the same tint with `checkmark.circle.fill` or `xmark.circle.fill`, and the mark in the row's accessibility value. Terminal: no control, so no marks; the text carries the verdict.
- **Colour field** (`w-input-colour`, built): `halyard-components.color`, `#rrggbb`. Web: the core `colorInput` (hex text with a picker dialog). Swift: hex text with a `ColorPicker`. Terminal: hex text with a colour block. The server checks it with `ParseColor`. Not built: deriving the dark palette, which is server work.

## Needs core

No row needs a change in the Halyard core (`spec/core.md`). This
repository does not change the core; a row that needs one lists it here
with the reason and the smallest core addition.

## What rela would need to send

rela already sends every type of this vocabulary that the covered rows use.
For the other rows, rela would need to start sending:

- **Multi-select tags** (`w-value-tags`): on the `record@1` that shows a multi-select field, `fieldTags` with one `{field, label, color}` per value, in order, with the option's swatch (its slot in the option list, or the slot a user picked); the field `value` stays the labels joined by `, `.
- **Image thumbnail** (`w-value-thumbnail`): on the `record@1` of an item with an image property, a `thumb@1` decoration whose `path` is the server path of the image's download route (one leading `/`), such as `/files/DOC-8/floor.png`. The label and the file field stay as they are; the web app must set `asset` on `halyard-app` so the path loads with the page's credentials.
- **URL and email link** (`w-value-url`): on the block that shows a URL or email field, `fieldLinks` with `{field, href}`: the URL as `href` when it is `http` or `https`, and `mailto:` plus the address for an email. The field `value` stays the link text (the property's link text, or the URL).
- **External reference** (`w-value-external-ref`): `fieldLinks` with `{field, href}` on the block that shows the external id, when the other system's address is known; in forms, the input with `readonly: true` and `help` 'Set by the {system} sync'.
- **@-mention menu** (`w-input-mention`): on a Markdown `longtext` input, `suggest: [{"trigger": "@", "source": "/pick/mention"}]`. The mention page reads `q` (the text after @; it may parse a `type:` prefix itself) and sends one block per item the user may see, labelled with the item's title (the id first, as the Vue menu shows it), with `props.insert` the Markdown to insert, such as `` `TKT-1` ``.
- **Create from a relation picker** (`w-input-relation-create`): on a `relation` input, one `create` entry `{label, to}` per target type the user may create, such as `{"label": "New epic", "to": "/epic/new"}`. The create page reads `q` to prefill the title; its form submit answers `halyard.Created(id, title)` (`{"outcome": "stored", "dismiss": true, "choice": {"value", "label"}}`).
- **Comments on a text selection or a picture** (`w-thread-anchored-comment`): on the item body `text@1`, `text` equal to `markdown` and one mark per comment the server finds again in the current body (`{id, start, end, label: "Comment by {author}", class}`, code point offsets into the source, rela's `applyHighlights` anchors mapped to offsets); a mark class per comment the user may resolve, listing `resolve`. Actions: a `quote` gesture submit (scope `{level: gesture, gesture: quote, target: <body id>}`, `touches: ["text"]`, listed in the body's class) that reads `values.quote`, `prefix` and `suffix`, finds the passage (tolerating white space) and refuses one it cannot find or that changed (`stale`); a mark-level `open` to the comment thread with `region` the inspector; and `resolve` at mark level. Comments whose passage is gone stay in the thread, marked as detached.
- **Rows editor** (`w-input-rows`): on a table of rows (such as a rows property), one field action per editable column: kind `submit`, scope `{level: field, field: <key>}` targeting the rows, `optimistic: set`, `touches: [<key>]`, and `props.edit` with `input` from the property type (`number` with `min`, `max`, `step` from its validation; `choice` with `choices` `{value, label}` of its options; `text`, `date`, `boolean`), and the field in each row class's `edit` when the user may change it. Each row field carries `raw` (with `kind`) for numbers, money and dates. The submit reads `values.value` and answers `needs_input` when it is absent. Order with the manual-order `drop` action, remove with a block action of weight `danger`, add with the table's quick add form.
- **Quick add in a column** (`w-board-quick-add`): on a board page with quick add on, one page form per lane (and per swimlane cell): a `halyard.form@1` root markup labelled such as 'Add a card to Ready', holding one `halyard.input@1` with `input: text` (name such as `title`, label 'Add a card…'), and a `submit` action of weight `main` scoped to that form with `props.lane` set to the lane's markup id. The submit creates the item in that lane and answers with a frame that holds the new card.
- **Add column** (`w-board-add-column`): for a user who may configure the board, one page form labelled 'Name of the new column' with one `text` input (label 'Column name…') and a `submit` action of weight `main` labelled 'Add column' with `props.lane` set to the empty string. The submit adds the value to the board's field and answers with a frame or `reload`; a name that exists or has no letter is refused with a `/values/<name>` problem.
- **Spreadsheet grid** (`w-table-grid`): a `table@1` page per week with one `record@1` per owner, one column per day and a read-only Total column; a `number` inline edit per day (field action with `props.edit` `{input: number, min, max, step}` from the value field, `optimistic: set`, `touches` the day), listed in the class `edit` only for cells with at most one record and an open week; a totals row without that class; page actions Previous week, This week and Next week that open the page with another `week` query. A save that meets a newer revision is refused with `stale`.
- **Planned window and markers** (`w-timeline-plan`): on each gantt `record@1` (with a valid `span`) of an item with a baseline, `plan` with the planned start and end (dates as `YYYY-MM-DD`, the same kind as `span`); on a bar with a committed date, `markers` with `{at: "<date>", label: "Commit", tone: "warning"}`. The same dates also go in fields, such as `Planned` and `Commit`, so every client and the outline show them.
- **Matrix card** (`w-dashboard-matrix`): for a card with `display: matrix`, a root `group@1` labelled with the card title holding one `record@1` per row value (id the value's key, label its label) with one field per column value (`field` the column value's key, `label` its label, `value` the count, `kind: number`, `raw` the count), and a `looks@1` decoration with one entry per field: a tone when the card colours cells by state (`tone_by`, mapped to tones by meaning), else one scale per column from `neutral` to `info` over count bands (step 0 for an empty cell). Per column, an `open` field action targeting the card's rows (selector `{class: …}`) with `to` the card's list path filtered on the column value and on the row value through `{id}` (core 6.6), plus `world` when the card was counted in another world; when a row value cannot be a block id, one action per cell targeting the row id instead; and per row a class whose `edit` lists the fields of non-empty cells. On an entity dashboard (`unlinked`), send no field actions. The card's own link stays a markup action on the group.
- **Session stepper** (`w-thread-session`): on the channel page, a `thread@1` page whose lead is a `steps@1` labelled such as 'Session: {name}', with one step per declared state in order: `state` `current` for the session's state, `next` for the states a transition out of it leads to, `todo` for the others (`done` only for states the session has passed, never by position). A paused, final or stranded session keeps its notice in a message or a page fact.
- **Tick a task in Markdown** (`w-item-task-ticks`): on the `text@1` of an item's body, a `class` whose `actions` lists a block action of kind `submit` with `props: {tick: true}` (label such as 'Tick a task', scope the body block), when the user may edit the body. The submit reads `values.task` and `values.done` with `vocab.TickValues`, refuses with `stale` when `values.text` differs from the item's text in the current body, sets the box with `vocab.TickTask` (the same lines as vocabulary 12.1, not the Vue toggle's own parser), saves the body and answers with a frame that holds the new `markdown` and `text`. A submit without values answers `needs_input`.
- **Nested tree** (`w-item-nested-tree`): for a section with `display: nested`, one `group@1` per node, labelled with the node's title, holding first the node's `record@1` (key, values as fields, and an `open` block action) and then a nested group per child that has children, or the child's `record@1` for a leaf. `collapsed: true` on nodes the user should open first, and `count` with the number of the node's items the user may see when the server cut its children (`hasMoreChildren`).
- **Accordion and disclosure** (`w-item-accordion`): each panel of a side panel or folded list as a `group@1` in a `halyard.section@1`, with `collapsed: true` on the panels that start closed. A panel that holds form inputs stays open: send no `collapsed` there.
- **Flow state diagram** (`w-item-flow-diagram`): on the flow's item page, a `steps@1` block labelled 'States' with one step per state in declaration order and `state` `current` on the run's state; and a `Transitions` field on the `record@1` that lists each transition as 'From to To', so loops and branches show in every client.
- **Step bar** (`w-nav-page-steps`): on a page with `mode: steps`, a `steps@1` block with `numbered: true` and one step per page step: `label`, `state` `current` for the open step, `done` for a step whose `done_when` holds, and `path` the step's page path; page actions Back and Next (`open`, Next with `weight: main`) to the previous and next step, left out at the ends; the step's prompt as a `text@1`; for walk mode, a 'n of N' field on the item's record.

## Client chrome, not page content

These Vue components draw the client itself, not a page, so they have no
story. The Halyard clients in core draw their own versions.

| Kind | Vue component | Where it lives in Halyard |
|---|---|---|
| App shell | `pkg/layout/RlAppShell.vue`, `src/App.vue` | The core client's shell (core 10). |
| Activity bar, spinner, skeleton, status region | `src/components/common/ActivityBar.vue`, `pkg/common/RlSpinner.vue`, `pkg/feedback/RlSkeleton.vue`, `pkg/feedback/RlStatusRegion.vue` | The core client's loading and error states. |
| Toast | `pkg/feedback/RlToastHost.vue`, `pkg/feedback/RlToast.vue` | The core client shows outcomes and problems (core 7.2, 8). |
| Theme toggle | `pkg/layout/RlThemeToggle.vue` | A client setting; the server does not send it. |
| Account menu | `src/components/sidebar/AccountMenu.vue` | The client's account and sign-in UI. |
| Workspace access screen | `src/components/common/WorkspaceAccessScreen.vue` | The client's sign-in flow. |
| Resizer, tooltip, popover | `pkg/layout/RlResizer.vue`, `pkg/overlay/RlTooltip.vue`, `pkg/overlay/RlPopover.vue` | Client primitives. |
| Configure screens | `src/views/configure/*`, `src/components/configure/*` | Out of scope: the app's own settings editors, built from the same blocks. |

## Not in the Vue app

The Vue app has no widget for these, so they have no row: a percentage
value, a relative time ("3 days ago"), a colour property, a progress
property, a separate email widget (mailto goes through the URL widget), a
person picker for properties, a day view in the calendar, dependency arrows
in the gantt, and bar or pie dashboard cards (the breakdown card is a bar
list).

These library components exist in `pkg/` but the app does not use them:
RlAccordion, RlActivityBar, RlAvatarGroup, most of `pkg/channel/`, RlCodeBlock,
RlCommandPalette, RlComment, RlCommentThread, RlCommentComposer, RlFilterChip,
RlProgressBar, RlSkeleton, RlTooltip, RlResizer, RlTaskDetail, RlTaskCard,
RlSubtaskRow, RlRelatedList, RlDocEditor, RlDocToolbar, RlMarkdownEditor,
RlEditorToolbar, RlBlockIcon, RlTagList, RlPerson, RlPersonField,
RlDateRangeField. Rows above name them where the app uses a copy of its own.
