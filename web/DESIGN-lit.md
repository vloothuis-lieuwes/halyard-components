# Porting the web renderers from Vue to Lit: design

This document plans the move of `web/` from Vue 3 to Lit, on top of the
web client in halyard core (`ts/lit`, exported as `@sourcehaven/halyard/lit`). It
follows `spec/vocabulary.md` and core 2.1. `ts/lit/DESIGN.md` in halyard
core describes the client it builds on.

## 1. Goal

One web stack. rela and any other app embed `<halyard-app>` from
`@sourcehaven/halyard/lit` and register this package's renderers. The Vue
package is removed once the Lit package passes the behaviours that
`web/test` encodes today. Nothing ships twice.

## 2. Where things live

The Vue package is a whole client: shell and vocabulary renderers. The
port splits it along the line between protocol and vocabulary.

| Part | Goes to | Why |
|---|---|---|
| Regions (10.2), bulk actions (`many@1`), uploads and downloads (`upload@1`), relation inputs, path routing, open modes (drill, replace, reset), unsaved-edit register, hidden-tab pause, delayed pending feedback, keyboard (arrows, Enter, action `key`, palette, `?`), real links for navigation, inline query-form bar, inline form pages, newer-major notice, configurable fetch | `ts/lit` in halyard core | Core protocol behaviour. Every vocabulary needs it. |
| Lenses (board, timeline, table, calendar, dashboard, thread, nav, item), blocks (record, text, metric, chart, message, diff, log, flow, presence, steps, places), markup (group, tab, stack, grid), links (depends, download), decorations (surface, shade), Markdown, icons, theme tokens, lens shape check, `span` optimism | `web/` in this repo, as Lit | Vocabulary. Registered into `Renderers` from `ts/lit`. |

The Lit client's choices stay: light DOM, task screens as a modal dialog,
the stack in `history.state`, toasts for outcomes of screens the user left,
`<bdi>` isolation, `boundedFetch`.

## 3. Renderer API

Lenses need more than the current `Host`. `ts/lit` grows these, all scoped
to one screen and never exposing the client or token:

- `resolver`: read-only `Resolver` of the shown page (drop targets, fill,
  query), so lenses can drive drag and drop and period controls.
- `submit(action, perf)`: returns the outcome, for the thread composer and
  quick add, which clear their input only on `stored`.
- `busy` and `running(action)`: for delayed pending labels.
- `selection`: the selected id, settable (vocabulary 14).
- `chosen`: the bulk selection set, and `manyActions` (core `many@1`).
- `href(path)`: the same-origin URL of a page path, for real links.
- `open(path, mode)`: drill, replace or reset.
- `current`: the path of the current screen, for active menu entries.
- `files`: `upload` and `download` through the app's transport.
- `asset(path)`: the URL of a server path for images.
- `dirty(id, on)`: the unsaved-edit register.

`Renderers` gains `lensCheck(name, fn)`, so a lens whose shape check fails
falls back to the list (vocabulary 6).

## 4. Phases

1. **Core shell parity** (`ts/lit`, halyard core). Section 2's first row,
   the API of section 3, regions, and `many@1` and `upload@1` caps. Tests
   ported from `web/test/shell.test.ts` and `session.test.ts`.
2. **Renderers** (`web/`, this repo). One module per lens or block group,
   as Lit template functions registered by `registerComponents(r)`. Tests
   ported from `rendering.test.ts`, `lenses.test.ts`, `markdown.test.ts`,
   `vocab.test.ts` and `registry.test.ts`, run with happy-dom. The demo
   moves to `<halyard-app>`. Then the Vue sources, `vue`, `@vue/*` and
   `vue-tsc` are removed.
3. **rela** (`internal/halyardui/web` on rela branch
   `jv/charming-ptolemy-f2f3e1`). `App.vue` and `main.ts` become a
   `<halyard-app>` with this package's renderers, a credentialed
   same-origin fetch, and `files` and `asset` hooks. Go code is unchanged:
   path routing keeps `static.go` as it is.

Phase 2 starts after phase 1's API is merged. Within phase 2, lens groups
are independent and can run in parallel.

## 5. Threat model

The trust model of `ts/lit/DESIGN.md` section 5 holds: the server supplies
content but may not run script, send the user elsewhere unasked, or choose
where credentials go. Changes and new paths:

| Threat | Mitigation |
|---|---|
| Markdown becomes HTML or script. | The hand-written parser is kept. Its output is Lit templates; raw HTML stays text. Source is cut at 100,000 characters and inline spans are bounded, so parsing is linear. Tests from `markdown.test.ts` are kept. |
| A Markdown or `nav@1` entry link sends the user to another site. | This is the one deliberate exception to "no server value in `href`". Markdown links go through one helper (`markdown.ts`): a server path passes `validPath` and is resolved by `href(path)` against the base with an origin check; an external `http(s)` URL is never put in `href`, and opens only after a confirm showing the full URL, with `noopener,noreferrer`; control, format and line-separator characters make a target text, also in autolinks. External `nav@1` entries go through a second helper (`paths.ts`, `externalTarget`), as vocabulary 15 says: a same-origin path or URL is rebuilt from this origin; another origin must be `http(s)` and opens in a new tab with `noopener noreferrer`, without a confirm (residual risk, as vocabulary 15 allows); whitespace, backslashes, and control, format and line-separator characters make the entry go nowhere. Both are tested. |
| Markdown images load from another site (tracking). | Images load only from server paths through `asset(path)`, with `referrerpolicy="same-origin"`. Other images become links. |
| Icons inject markup. | Icons are vendored Lucide bodies in a closed map, drawn with Lit's `unsafeSVG` from those constant strings only, after a `hasOwnProperty` check. A name outside the map draws nothing. Server text never reaches the icon path. |
| A download saves under a hostile name or runs in the page. | Downloads pass `validPath`, go to the app's own origin, and save through a blob URL with `download`. The name from `Content-Disposition` is cleaned of path separators and control and format characters and cut to 200 characters. rela sends `attachment` and `nosniff`. |
| An upload is sent to another host. | Uploads go through the app's `files` transport to the configured base only. |
| Cookie credentials enable CSRF. | `credentials` stays `"omit"` by default. An app may pass its own `fetch` (rela: same-origin cookies with `Origin` and `Referer`). Such a server must check the origin of every state-changing request; rela's `guard.go` requires JSON submits and an allowed origin. The `fetch` passed in is still wrapped in `boundedFetch`: no redirects, and 8 MiB for page bodies and stream events. Downloads are not capped, because a file may be larger than a page (residual risk: a large download uses memory until it is saved). |
| Path routing turns a page path into a URL path. | The URL path is the page path only after `validPath` and a same-origin check; backslashes, also as `%5c`, and control characters are refused. A path that fails falls back to home. |
| Theme preference in storage. | The theme choice is stored in `localStorage` under `halyard-theme`: `light` or `dark`, or nothing for system. It is a user preference, holds no personal data, and is listed in the README. |
| Log, diff and chart data exhaust the page. | The limits of vocabulary 13 are kept: 1000 log lines, 2000 diff hunks, 32 series and 1000 points, 500 nodes and 2000 edges, 50 avatars and switch entries, 50 relation choices, 500 bulk subjects. Log lines are cleaned of ANSI, C0, C1 and bidi controls. |
| A renderer submits more than the user meant. | Renderers build submits and navigation in a few places: drag and drop on the board, calendar, timeline and table, the thread composer, table quick add, the calendar's and table's query controls, and the space switcher. They submit only actions the server declared on the page, through the client (`host.submit` or `perform`), with values the server must check (core 7.1). Query paths come from the core `Resolver.query`; switcher paths pass `validPath`. |
| Unsaved edits are lost on navigation. | The dirty register asks before a reset, a side navigation or leaving the page. |

## 6. Design review

Reviewed with Jeroen on 2026-12-04. He approved every proposal below.

| Question | Decision |
|---|---|
| Shell features in core `ts/lit`, vocabulary in this repo? | Yes, as in section 2. |
| Task screens: modal dialog (Lit) or back bar (Vue)? | Modal dialog, as `ts/lit` does now. |
| Remove the Vue package after phase 2? | Yes, in the same PR as the Lit renderers. |
| Default routing of `<halyard-app>`? | `path` for apps that own the origin (rela), `hash` stays available. The default becomes `path`. |
| Credentials? | `omit` by default; apps pass `fetch` for cookie sessions. |

## 7. Outcome of the port

Phase 1 (core shell parity) is halyard PR #23. The core changes phase 2
needed are halyard PR #25: the root package exports the Lit client, link
renderers get the host, `<halyard-app>` has a `footer`, `Renderers.layout`
draws pages no lens draws, and the host draws the bulk bar, the page
notices and single blocks.

Differences from the Vue client:

- A task screen is a modal dialog, not a back bar (section 6).
- `ChoiceStart` (a section action whose first input is a choice, drawn as a
  select) is not ported. Actions carry no form (core 6.5); such an action
  is an ordinary button.
- Forms are page blocks (core 6.5). A lens draws the page forms of
  vocabulary 5.1 in its own controls, through `Resolver.query` and
  `Resolver.formValues` with the form id as subject, and leaves every other
  page form to the core client's `host.tree`, above the lens.
- Tabbed pages work without a lens and with the board, table and item
  lenses. The timeline, calendar, dashboard, thread and menu lenses draw
  the whole page.
- The unlabelled last section of a side menu is drawn at the end of the
  menu, not in a separate sidebar footer.
- "Saving…" appears after 500 ms but has no minimum display time.
- The client builds a new renderer host on every redraw, so state that must
  survive a redraw (drag, zoom, open tab, composer text) lives in light-DOM
  elements (`hyc-*`).
- One stylesheet: this package's `style.css` styles the client's shell and
  the renderers. It replaces the client's own `style.css`.

Threat model additions, beyond section 5:

| Threat | Mitigation |
|---|---|
| A download link fetches a path the client may not follow. | `download@1` links with a path that fails `validPath` are left out, and the download helper refuses such a path whatever the transport does. The core transport also refuses dot segments and paths that leave the base. |
| The theme choice is personal data. | It is `light` or `dark` under `halyard-theme`, or nothing; no personal data. |


## 8. App themes

### Goal

An app built on this package can give the client its own look, such as
its brand colour, type, radii and page background, without forking
`style.css`. Light and dark keep working. The default look and the Atlas
theme do not change.

### Design

A theme is a stylesheet that the embedding app imports after this
package's `style.css`. It sets custom properties on a root class that the
app chooses, for example `:root.hy-coral`, and on that class with `.dark`
and `prefers-color-scheme: dark`. It may add selectors where no property
reaches, as `atlas.css` does.

- **The contract.** A theme sets the `--rl-*` tokens of
  `src/styles/tokens.css` and the `--hy-*` properties that the README lists.
  Other class names and properties are internal and may change.
- **New properties.** A few values are fixed in the rules today. They
  become properties with a fallback to today's value, so a page without a
  theme draws exactly as before:

  | Property | Used by | Fallback |
  |---|---|---|
  | `--hy-page-bg` | the main area behind the page | `--rl-color-bg` |
  | `--hy-accent-text` | links, title links and other accent text | `--rl-color-accent` |
  | `--hy-card-radius`, `--hy-card-padding` | cards (`.hy-block`) and dashboard tiles | `--rl-radius-lg`; today's padding |
  | `--hy-tag-radius` | tags and badges | `--rl-radius-sm` |
  | `--hy-main-weight` | main action buttons and main form buttons | today's weight |

  `--hy-accent-text` exists because a bright brand colour often fails
  4.5:1 as text on white, while it is fine as a fill behind large or bold
  text.
- **The example.** `demo/themes/coral.css` is an example app theme. It is
  not part of the package build. It sets a coral accent, a grey page
  behind white cards, the system font at 14 px, 8 px controls, 12 px cards
  with 16 px padding, pill tags and bold main buttons, with a dark variant.
  Its main text and background pairs keep WCAG AA contrast in light and
  dark.
- **The demo.** The demo, gallery, fixtures and workshop pages take a
  theme name from `VITE_HALYARD_THEME` or, except the demo page, from
  `?theme=`. The name must be `atlas` or a file in `demo/themes/`. The page
  sets class `hy-<name>` on the root element. `gallery/shoot-web.sh` takes
  `HALYARD_THEME` and passes it on.
- **Tests.** A test checks that the example sets only properties that
  the package defines or reads, so a typo in a theme fails. It also checks
  the dark variant and the contrast of the main text and background pairs.

### Threat model

The server never sends CSS, colours or a theme name. The theme is code of
the embedding app, loaded like the app's other code.

| Threat | Mitigation |
|---|---|
| A server restyles the client, for example to hide a warning or to imitate a confirm dialog. | No protocol field sets a colour, a theme property, a class on the root element or a stylesheet. Layout data sets only numeric values of fixed properties, such as grid spans. Themes come only from the app's own imports. This holds as in section 5. |
| A theme name in the demo URL loads an arbitrary stylesheet or class. | The demo only. The name is checked against a closed list built at build time (`atlas` and the files in `demo/themes/`); any other name is ignored. Stylesheets are bundled, never fetched by name. |
| A theme hides required UI or breaks contrast. | A theme is the app's choice and responsibility. The README asks for AA contrast and the example meets it; `--hy-accent-text` makes that possible with bright brands. |
| Theme preference in storage. | Nothing new is stored. The light and dark choice stays as in section 5. |
