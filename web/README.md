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
import { HalyardApp } from "@sourcehaven/halyard-components";
import "@sourcehaven/halyard-components/style.css";

const client = new HalyardClient({ base: "https://example.test/halyard", token });
createApp(HalyardApp, { client }).mount("#app");
```

`HalyardApp` loads the shell, shows its navigation, opens the page in
`location.hash` (or the shell's home), and keeps it live with a
`PageSession`, which follows the stream and reconnects with backoff. When
the page is `gone` it shows the problem and stops streaming. After an
outcome it selects the outcome's `focus`. Set `hash: false` to route in
memory and pass `path` for the first page.

To host pages in your own shell, use `PageView` with a `PageSession`. Pass
`OPTIMISTIC_KINDS` so timeline drags show the `span` optimistic kind:

```vue
<PageView :page="session.page" :problems="session.problems" :warnings="session.warnings"
          :pending="session.pending.length > 0" :focus="focus"
          :submit="(a, perf) => session.submit(a, perf)" :navigate="go" />
```

`session` is `new PageSession(client, path, { kinds: OPTIMISTIC_KINDS })`;
set `focus` to a new `{ id }` when `session.takeFocus()` returns one.

`PageView` picks the lens with `effectiveLens(page)`. A page that does not
use this vocabulary, names an unknown lens or fails `checkLens` is drawn with
the `list` lens. The `data-lens` and `data-lens-problem` attributes on its
root say which lens was drawn and why.

## Components

| Component | What it draws |
|---|---|
| `HalyardApp` | Shell navigation, the current page, stream state. |
| `PageView` | Toolbar with page actions, problems, the chosen lens, the form dialog. |
| `BoardLens` | Lanes and swimlane groups of cards. Dragging a card highlights only the lanes `Resolver.dropTargets` allows. |
| `TimelineLens` | Bars on a day axis, group summary bars from `props.span`, `depends` arrows, zoom. Bars with a `drag` action move or resize; with `optimistic: "span"` the bar keeps its new place until the outcome arrives. |
| `ItemLens` | Header block, sections and parts, related links. |
| `TableLens` | Rows under `facets.columns`, group headings, cell field actions, row menu. |
| `ListLens` | The outline with tones, badges, actions, links. |
| `ActionBar` | Buttons for actions, styled by `weight`, with key hints. |
| `FormDialog` | A modal for an action's `form`, for every core input type. |
| `ProblemList` | Refusals or warnings. |

Actions are placed as in vocabulary section 6. Gesture actions are also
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

`checkLens`, `effectiveLens`, `knownLens`, `usesVocabulary`, and typed
accessors: `tone`, `badges`, `key`, `markdown`, `count`, `progress`,
`blockSpan`, `markupSpan`, `parseSpan`, `category`, `columns`, `dragFacet`.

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
| `npm test` | Vitest with jsdom: fixtures, lenses, optimistic changes and rollback. |
| `npm run typecheck` | `vue-tsc` over sources, tests and demo. |
| `npm run demo` | The demo dev server. |

The tests read the shared fixtures in `../fixtures`.
