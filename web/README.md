# @sourcehaven/halyard-components

Lit renderers for the `halyard-components` vocabulary
(`../spec/vocabulary.md`) of Halyard, a server-driven UI protocol. They
plug into the web client of halyard core, `<halyard-app>` from
`@sourcehaven/halyard/lit`, which does the protocol work: shell, regions,
screen stack, forms, bulk actions, uploads, streams and keyboard.
`DESIGN-lit.md` describes the move from Vue and its threat model.

## Install

The package expects `lit` 3 and `@sourcehaven/halyard` as peers. A Git
install of halyard core builds and exports the Lit client.

```bash
npm install
```

## Use

```ts
import { Renderers } from "@sourcehaven/halyard/lit";
import "@sourcehaven/halyard/lit/app";
import { registerComponents } from "@sourcehaven/halyard-components";
import "@sourcehaven/halyard-components/style.css";
import { html } from "lit";

const app = document.querySelector("halyard-app")!;
app.renderers = registerComponents(new Renderers());
app.footer = () => html`<hyc-theme-switch></hyc-theme-switch>`;
app.server = "/api/halyard";
```

`registerComponents` registers a Milkdown editor for `longtext` inputs
with `format: markdown`, through the core input hook
(`Renderers.input("longtext", render, { format: "markdown" })`, core 6.5).
The thread composer uses the same editor. Other inputs keep the core
controls, and read-only inputs keep the core display. The editor loads on
first use; until it has loaded, and when it cannot load, a plain textarea
takes its place.

- It sets the draft only for the user's edits, never when it loads a
  value. Top-level blocks the user did not change keep their original
  text; only the changed blocks are written in the editor's style.
- Cmd or Ctrl Enter keeps the input in an autosave form, or runs the
  form's main action. Escape drops the draft in an autosave form.
- For an input with `suggest`, a typed trigger opens the list of
  suggestions. Arrows move in it, Enter or Tab picks, Escape closes it.
  A pick replaces the query with its `insert`, read as inline Markdown.
- A Markdown input has a formatting toolbar with rela's buttons in rela's
  order: bold, italic, strikethrough, inline code, link; headings 1 to 3,
  bullet, numbered and task list, quote, code block, divider; undo and
  redo. It is one tab stop; arrow keys, Home and End move between the
  buttons. Each button has a name and a tooltip with its shortcut, shows
  with `aria-pressed` whether its formatting is on at the caret, and is
  `aria-disabled` where it would do nothing. The link button opens an
  address field that takes only http, https and mailto addresses, and
  `https://` plus a host name; Escape closes the field only. The thread
  composer has no toolbar.
- Raw HTML, images and links show as text, so the editor fetches nothing
  and offers no clickable link. An HTML comment shows as a faint hint with its
  inner text; it cannot be edited, only deleted, and is saved back
  unchanged.

Load this package's stylesheet instead of the client's own `style.css`.
Both use the same class names; this one also styles the client's shell in
the look of rela's SPA, from its tokens (`src/styles/tokens.css`), in
light, dark or system theme.

`registerComponents(r)` registers the manifest, every lens, block, markup
kind, link kind and decoration of the vocabulary, the `span` optimistic
kind, and a layout for tabbed pages. The client builds its caps from the
registry, so the server sends nothing this client does not draw.

## What it draws

| Module | Types |
|---|---|
| `register.ts` | The card family (`entry`, `record`, `text`), markup headings (`section`, `group`, `tab`, `stack`, `grid`), `depends` and `download` links, layout and `surface` decorations. |
| `board.ts` | `board@1` with `group@1` lanes: drag and drop onto allowed lanes, manual order, wall layout, collapsed lanes, bulk choice. |
| `table.ts` | `table@1` with `record@1` rows: columns, sortable headers, quick add, select-all, manual order, cell field actions. |
| `item.ts` | `item@1`: the lead record, sections and groups, click-to-edit fields, related links and downloads. |
| `tabs-view.ts` | `tab@1` and tabbed pages: a tab bar and the open tab; choosing a closed tab runs its navigation action. |
| `timeline.ts` | `timeline@1`: bars on a day axis, drag to move and resize, zoom, `depends` arrows, a detail pane. |
| `calendar-view.ts` | `calendar@1`: month, week and day views, period controls, drag to a day or a 15-minute slot. |
| `dashboard.ts` | `dashboard@1` with `group@1` tiles: a grid of tiles, records as a compact table, a corner link. |
| `menu-view.ts` | `nav@1` with nested `group@1` and `record@1` entries: the sidebar with the active entry, external entries and the space switcher. |
| `thread.ts` | `thread@1` and `message@1`: messages with Markdown and reactions, and a composer. |
| `mdeditor.ts` | The control of `longtext` inputs with `format: markdown` and of the composer (Milkdown, `milkdown.ts`), with the toolbar of `mdtoolbar.ts` and `mdcommands.ts`. |
| `blocks.ts` | `metric@1`, `chart@1`, `diff@1`, `log@1`, `flow@1`, `presence@1`, `steps@1`, `places@1`, and the `icon@1` decoration. |

Renderers share a `ViewContext` (`view.ts`) over the client's renderer
host: the page, its resolver and index, problems, selection, pending state,
the bulk choice, and the ways to run actions and follow links. It never
gives the client, the session or the token. The client draws a new host on
every redraw, so state that must survive a redraw lives in small light-DOM
elements (`hyc-*`, `StateElement` in `draw.ts`).

Server text reaches the DOM only through Lit text bindings. Links to page
paths go only through the host's `link`, `href` or `actionHref`; Markdown
and external menu entries follow vocabulary 12 and 15 (`markdown.ts`,
`paths.ts`). Icons come from a closed map of vendored Lucide artwork
(`icons.ts`, ISC, see `THIRD_PARTY_NOTICES.md`).

## Theme

`<hyc-theme-switch>` offers system, light and dark. It stores the choice in
`localStorage` under `halyard-theme` and sets class `light` or `dark` on
the root element. Override colours with the `--hy-*` and `--rl-*` custom
properties.

Class `hy-atlas` on the root element draws the Atlas design: Inter at
14 px, 12 px grey labels over square fields, light-blue main buttons and a
flat sidebar. It changes looks only.

### Your own theme

An app can give the client its own look. Write a stylesheet, import it
after this package's `style.css`, and put its class on the root element:

```ts
import "@sourcehaven/halyard-components/style.css";
import "./my-theme.css";
document.documentElement.classList.add("my-theme");
```

In the stylesheet, set the `--rl-*` tokens of `src/styles/tokens.css`
(colours, font, sizes, radii, shadows) and the `--hy-*` properties below on
`:root.my-theme`. Repeat the colours for dark on `:root.my-theme.dark` and,
inside `@media (prefers-color-scheme: dark)`, on
`:root.my-theme:not(.light)`, so light, dark and system keep working. Add
selectors only where no property reaches; other class names may change.

| Property | What it styles | Without a theme |
|---|---|---|
| `--hy-font` | the client's font shorthand | `--rl-font-size-md` / normal line height, `--rl-font-family` |
| `--hy-page-bg` | the main area behind the page | `--rl-color-bg` |
| `--hy-accent-text` | links and other text in the accent colour | `--rl-color-accent` |
| `--hy-card-radius`, `--hy-card-padding` | cards and dashboard tiles | `--rl-radius-lg`, 12 px by 16 px (tiles 16 px) |
| `--hy-tag-radius` | tags and badges | `--rl-radius-sm` |
| `--hy-main-weight` | the text of main action buttons and main form buttons (not header actions or header menus) | 500 (form buttons 400) |

Keep WCAG AA contrast: 4.5:1 for text on its background, in light and
dark. A bright brand colour often fails as text on white; set it as
`--rl-color-accent` for fills and a darker shade as `--hy-accent-text`.

The theme is the app's choice. The server never sends styles, colours or a
theme name.

`demo/themes/coral.css` is an example: a coral accent, a grey page behind
white cards, the system font, 8 px controls, 12 px cards, pill tags, and
a dark variant. `test/themes.test.ts` checks every file in `demo/themes/`:
it sets only properties the package reads, has a dark variant and keeps
4.5:1 contrast for the main text and background pairs.

The demo pages take a theme with `VITE_HALYARD_THEME=<name>`, and the
gallery, fixtures and workshop pages also with `?theme=<name>`, where the
name is `atlas` or a file in `demo/themes/`. `gallery/shoot-web.sh` takes
`HALYARD_THEME=<name>` and `HALYARD_COLOR_SCHEME=dark`.

## Demo

`npm run demo` serves three pages on http://localhost:5175:

- `/` runs the client against the Go demo server. The dev server proxies
  `/halyard/*` to `VITE_HALYARD_URL` (default `http://localhost:7710`).
- `/fixtures.html` shows every passing fixture without a server. Submits
  are refused.
- `/workshop.html` runs a team retrospective in memory. Open
  `/workshop.html#/ideas` to add a note, then choose **Next** to group
  notes, vote on priorities and assign actions. Reloading resets the session.
  [The example](demo/workshop.ts) builds pages and handles submissions
  through a local fetch adapter.

The [QR block](../spec/vocabulary.md#1112-qr-code) on
`/workshop.html#/start` encodes the discussion URL locally. To scan it
from a phone, open the demo using a host the phone can reach. The demo
opens a separate in-memory session on each device.

For a [workshop](../spec/vocabulary.md#1111-workshop), wrap a facilitator
panel, a shared board and an optional participant form in a `stack@1` with
`props.workshop` set to true. A board can also stand alone. For example,
these `clusters@1` props start with one note waiting for assignment.

```json
{
  "groups": [{"id": "briefs", "label": "Clearer briefs"}],
  "items": [{"id": "note-1", "label": "Start each project with one clear goal"}],
  "move": "place"
}
```

Allow `place` in the block class and provide a block-scoped submit action
with that id. Dragging or selecting the group submits
`{"item":"note-1","destination":"briefs"}` as values. Return the updated
item with `destination` set to `briefs` in the next frame.

```bash
(cd ../go && go run ./cmd/demo-server)   # serves :7710
npm run demo
VITE_HALYARD_URL=http://localhost:7711 npm run demo   # another server
```

## Scripts

| Script | Does |
|---|---|
| `npm run build` | Library build to `dist/` plus type declarations. |
| `npm test` | Vitest with happy-dom: the fixtures, every lens and block, Markdown, the vocabulary helpers and the registry. |
| `npm run typecheck` | `tsc` over sources, tests and demo. |
| `npm run demo` | The demos. |

The tests read the shared fixtures in `../fixtures`.

## Working in tables

Focus a row and press F2 to start its first available inline edit. Enter
keeps the value and moves down, Shift+Enter moves up. A title field with
an inline edit keeps its open action next to the input.

Space toggles an eligible row for bulk actions. Shift+Space extends the
selection. The header selects visible rows of the same selection key.
Quick add ignores duplicate submissions while waiting for the server and
preserves a newer draft.

With `data-table-preferences` on a parent, use the column button in the
header to hide or restore columns. **Reset columns** also resets widths.
These settings apply to the page path across filter changes.
