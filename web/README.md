# @sourcehaven/halyard-components

Vue 3 components for the `halyard-components` vocabulary
(`../spec/vocabulary.md`) of Halyard, a server-driven UI protocol. It builds
on the TypeScript runtime `@sourcehaven/halyard` (`../../halyard/ts`).

## Install

The package expects `vue` 3.5 and `@sourcehaven/halyard` as peers. Build the
runtime first (`npm run build` in `halyard/ts`), then:

```bash
npm install
```

## Use

```ts
import { HalyardClient } from "@sourcehaven/halyard";
import { caps, HalyardApp } from "@sourcehaven/halyard-components";
import "@sourcehaven/halyard-components/style.css";

const client = new HalyardClient({ base: "https://example.test/halyard", token, caps: clientCaps() });
const files = fileTransport(base, fetch, (f, signal) => client.upload(f, f.name, signal));
createApp(HalyardApp, { client, files }).mount("#app");
```

`HalyardApp` draws the layout of rela's SPA: the side page (core 10.2) as
the left sidebar, the top screen of the navigation stack (core 10.1) with
its title, page actions and query forms as a filter bar, then the lens.
It has a light, dark or system theme, a command palette (cmd-K), a
shortcuts list (`?`), a progress bar for loads slower than 250 ms and
"Saving…" labels for saves slower than 500 ms. A hidden browser tab closes
its streams and fetches both pages again when shown. `files` handles
`file` inputs and `download@1` links; `asset` resolves Markdown images.
`clientCaps()` adds the core caps (`edit@1`, `nav@1`, `side@1`, `many@1`,
`upload@1`) to the vocabulary caps. The colours come from rela's SPA tokens
(`src/styles/tokens.css`). `demo/fixtures.html` shows every fixture in the
app without a server.

`HalyardApp` loads the shell, shows its navigation, opens the page in
`location.hash` (or the shell's home), and keeps it live with a
`PageSession`, which follows the stream and reconnects with backoff. When
the page is `gone` it shows the problem and stops streaming. After an
outcome it selects the outcome's `focus`. Set `hash: false` to route in
memory and pass `path` for the first page.

`caps()` lists the types the renderer registry draws, so the server sends
nothing else. Without caps the server sends only the baseline.

To host pages in your own shell, use `PageView` with a `PageSession`. Pass
`OPTIMISTIC_KINDS` so timeline drags show the `span` optimistic kind, and
`CATALOG.propTypes` so `set` changes apply to this vocabulary's blocks:

```vue
<PageView :page="session.page" :problems="session.problems" :warnings="session.warnings"
          :pending="session.pending.length > 0" :focus="focus"
          :submit="(a, perf) => session.submit(a, perf)" :navigate="go" />
```

`session` is `new PageSession(client, path, { kinds: OPTIMISTIC_KINDS, types: CATALOG.propTypes })`;
set `focus` to a new `{ id }` when `session.takeFocus()` returns one.

`PageView` picks the lens with `effectiveLens(page, renders)` and draws it
with `lensRenderer`. A page without a lens, with a lens the registry does
not draw, or that fails `checkLens` is drawn as the outline. The
`data-lens` (`outline` or the lens name) and `data-lens-problem` attributes
on its root say which lens was drawn and why.

## Registry

`src/registry.ts` maps type names to renderers:

- `lensRenderer(name)` returns the lens component, or null.
- `blockRenderer(name)` returns the block component, or `Unsupported`.
- `renders(name)` reports whether a lens, block, markup or link type is
  drawn.
- `caps()` lists the drawn types that are not in the baseline. It includes
  the decorations `surface@1` and `shade@1`.

Every lens draws the baseline types: `entry@1` blocks, `section@1` markup
and `related@1` links. A block of a type the registry does not draw shows
as `Unsupported`: its label, its type and its actions. Markup and links of
an unknown kind show their label with an "unsupported" mark.

## Components

| Component | What it draws |
|---|---|
| `HalyardApp` | Shell navigation, the current page, stream state. |
| `PageView` | Toolbar with page actions, problems, the chosen lens, the form dialog. |
| `BoardLens` | Lanes and swimlane groups of cards. Dragging a card highlights only the lanes `Resolver.dropTargets` allows. |
| `TimelineLens` | Bars on a day axis, group summary bars from `props.span`, `depends` arrows, zoom. Bars with a `drag` action move or resize; with `optimistic: "span"` the bar keeps its new place until the outcome arrives. |
| `ItemLens` | Header block, sections and parts, related links. |
| `TableLens` | Rows under `props.columns`, group headings, cell field actions, row menu. |
| `ListLens` | The outline with tones, badges, actions, links. |
| `BlockNode` | One block, with the renderer the registry has for its type, inside its decorations. |
| `DecorBox` | One box per decoration around its content, outermost first. Lenses use it around lanes, groups and sections. |
| `BlockCard` | The renderer of every block type this vocabulary and the baseline define. |
| `Unsupported` | The placeholder for a block type the registry does not draw. |
| `ActionBar` | Buttons for actions, styled by `weight`, with key hints. |
| `FormDialog` | A modal for an action's `form`, for every core input type. |
| `ProblemList` | Refusals or warnings. |

Actions are placed as in vocabulary section 5. Gesture actions are also
offered as ordinary actions: the drop twin asks for the target lane, the drag
twin shows the form with the bar's dates.

Keyboard: cards, bars and rows are focusable. Arrow up and down move between
them. Enter opens the block's first navigation action. An action's `key`
runs it while its scope is selected: the focused block's block and field
actions, then the enclosing markup's actions, then the page's actions.

Markdown in `props.markdown` is rendered by a small parser into Vue nodes.
It supports paragraphs, headings, lists, quotes, fenced code, emphasis,
inline code and links. HTML is never interpreted, and only `http`, `https`,
`mailto` and relative links become links.

## Vocabulary helpers

`src/vocab.gen.ts` is generated from `../spec/manifest.json` (run
`go generate ./vocab` in `../go`). It has a type, a decoder and an encoder
per type, plus `manifest` and `names`. `src/vocab.ts` adds:

- `CATALOG` (the baseline and this vocabulary) and `T` (type names);
- `blockProps` and `markupProps`, which decode props by type;
- `period`, `blockPeriod`, `markupPeriod`, `columns` and `actionDrag`;
- `checkLens`, `effectiveLens` and `knownLens`;
- `optimisticSpan` and `OPTIMISTIC_KINDS`.

## Theming

All colours are CSS custom properties on `:root`. Tones use
`--hy-tone-<tone>` (stroke) and `--hy-tone-<tone>-bg` (fill) for `neutral`,
`attention`, `active`, `waiting` and `done`. Override them in your own
stylesheet:

```css
:root { --hy-tone-attention: #c2410c; --hy-accent: #7c3aed; }
```

## Demo

The demo in `demo/` runs `HalyardApp` against the Go demo server.

```bash
(cd ../go && go run ./cmd/demo-server)   # serves :7710
npm run demo                             # http://localhost:5175
```

The Vite dev server proxies `/halyard/*` to `VITE_HALYARD_URL` (default
`http://localhost:7710`), so the browser makes same-origin requests:

```bash
VITE_HALYARD_URL=http://localhost:7711 npm run demo
```

The Chaos button asks the demo server to change a ticket as another user,
which shows the live stream at work.

## Scripts

| Script | Does |
|---|---|
| `npm run build` | Library build to `dist/` plus type declarations. |
| `npm test` | Vitest with jsdom: fixtures, lenses, the registry, optimistic changes and rollback. |
| `npm run typecheck` | `vue-tsc` over sources, tests and demo. |
| `npm run demo` | The demo dev server. |

The tests read the shared fixtures in `../fixtures`.
