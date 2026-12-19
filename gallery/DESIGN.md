# Gallery: design and threat model

The gallery shows how each client draws the halyard-components vocabulary.
It serves the same pages to every client, takes a picture of each page in
each client, and builds a static site with the pictures side by side. On a
pull request the site marks the pictures that changed against `main`.

## Terms

- **Story**: one page to show. A story has a name, a group, a server base
  and a page path. Stories come from three sources: each top-level file in
  `fixtures/`, each file in `fixtures/widgets/` (the gallery app, one
  screen per kind of widget of the Vue app of rela, see `INVENTORY.md`),
  and pages of the demo ticket tracker (the example app).
- **Gallery server**: a Halyard server that serves every story. It is the
  storybook for all clients: point a client at it to browse the stories.
- **Shot**: one picture of one story in one client (web, macOS, iOS, TUI).
- **Baseline**: the shots of the gallery that is published from `main`.

## Decisions

- **One server, every client.** `gallery serve` serves the demo app at
  `/demo`, all passing fixtures together at `/fixtures` (for browsing), and
  each story on its own base at `/story/<name>` (for shots, because some
  fixtures share a path). `GET /stories.json` lists the stories. Fixture
  pages are read-only: submits are refused and streams end at once. A
  gallery app fixture may hold `more` pages under its own path, such as the
  create page of a relation input or the source of Markdown suggestions,
  each with an optional fixed `outcome` that answers every submit on that
  page. The server stores nothing. Every
  client draws the real app against this server; no client has gallery-only
  rendering code.
- **The gallery app is generated around its fixtures.** `gallery serve`
  serves the gallery app fixtures together at `/widgets`, with the shell
  nav listing them by category and an index page at `/w` that it builds
  from the files. The index is a story too (`w-index`). Gallery app pages
  stay out of `/fixtures`.
- **Fixtures that fail their lens check are stories too.** They show how
  each client falls back to the outline, in their own group.
- **TUI shots run in process.** `gallery tui` runs the real terminal app
  (`tui.Run` with `tuilens`) with its output in a virtual terminal
  (`charmbracelet/x/vt`) at 140×36, with no input, so the app sends no
  terminal queries. A small writer turns `\n` into `\r\n`, as a terminal
  driver does. The screen is written as SVG for the site and as plain text
  to `gallery/tui/`. The text files are committed; CI fails when they are
  stale, so a TUI change shows as a text diff in the pull request.
- **Apple shots use the reference app.** A debug build of ReferenceApp reads
  `HALYARD_URL`, `HALYARD_PATH` and `HALYARD_NOW`. On macOS the
  `HALYARD_SNAPSHOT` hook draws the window with `cacheDisplay`, without the
  screen recording permission. That cannot draw the translucent sidebar, so
  gallery shots cut it off (`HALYARD_SNAPSHOT_CROP=detail`); the sidebar is
  core Halyard UI, not this vocabulary. On iOS, `simctl` launches the app in
  a fresh simulator with a fixed status bar and takes screenshots. With
  `IOS_SIMS` above 1, that many simulators take the iOS shots at once, each
  a share of the stories. They boot one by one; one that does not boot is
  left out with a warning. CI uses one: on the 3-core runner, four did not
  all boot and two were slower than one.
- **Web shots use Playwright** against `web/demo/gallery.html`, which takes
  the story's base and path from the query string and accepts only the
  gallery's own bases.
  A gallery app story may list `click` selectors; the web shot clicks each
  in turn and waits for a still screen after each, so it can show a state
  that needs a user action, such as an open flyout. A selector that
  matches nothing within 5 seconds stops the run. Apple and TUI shots have
  no input and show the page as it opens.
- **Wait for a still screen.** Web and macOS take pictures until two in a
  row are equal, iOS until the screen has not changed for 2 seconds
  (`IOS_SETTLE`, screenshots every 0.3 seconds), and the TUI waits for
  400 ms without change. A web or Apple page that never settles keeps its
  last picture, with a warning.
- **Or for the last main picture.** The apple job downloads the
  `shots-apple` artifact of the last `main` run. A macOS or iOS picture
  that equals that run's shot byte for byte is taken at once
  (`HALYARD_SNAPSHOT_EXPECT` on macOS). This makes an unchanged story fast.
  A change that appears only after the page first matched the old shot is
  missed.
- **A fixed day, zone and language.** Shots use 2026-12-04, UTC and
  English: `tuilens.Now`, `ComponentsClock.fixed` (set from `HALYARD_NOW`),
  and Playwright's clock, time zone and locale.
- **Pictures are not committed** (except TUI text). They differ by OS and
  Xcode version, so the published ones come from CI. Runner images are not
  pinned. Each client's shots carry an `ENV` line (web: browser version;
  macOS: OS and Xcode; iOS: runtime, device and Xcode; TUI: Go); the site
  says when it differs from the baseline. A runner change outside that
  line, such as new fonts, is not noticed.
- **Comparing.** A shot is the same when its bytes match; a PNG is also the
  same when no pixel differs by more than 24 in any channel. A changed PNG
  of the same size gets a picture of the changed pixels.
- **Publishing.** Only `main` publishes, to GitHub Pages with
  `actions/deploy-pages`. A pull request gets the site as a workflow
  artifact and a list of changed shots in the job summary. The deploy job
  holds `pages: write` and `id-token: write`. Pages must be set by hand to
  "GitHub Actions" as its source.

## Known limit: iOS titles

On iOS the same page can show a large or an inline navigation title,
depending on when its content arrives. The content moves with it, so such a
shot shows as changed although the code did not change. This happens in
core `HalyardUI`; the fix belongs there (set the title display mode).

## Threats

| Threat | Mitigation | Residual risk |
|---|---|---|
| Code from a pull request gets a write token | Pull requests never publish. The only job with write access (`pages: write`) runs on `main` after review. Fork pull requests get a read-only token from GitHub anyway | A collaborator can still change the workflow in a pull request; branch protection and review on `main` guard that |
| Story text injects markup into the site | The site is built with `html/template`; SVG shots are shown with `<img>`, which runs no script | None known |
| A story name walks out of the shot folder | Names are `[a-z0-9-]+`, checked when stories load, in the baseline download and in `gallery.html` | None known |
| A tampered baseline | It is fetched over HTTPS from the project's own Pages site; each shot is checked against the manifest's SHA-256 and capped at 20 MiB | Someone who can publish to Pages can change the baseline, which only changes the comparison |
| A tampered artifact of the last main run | Only artifacts of runs on `main` of this repository are used; the job gets `actions: read`, no write; a shot is only compared byte for byte | Someone who can push to `main` can change it, which only makes a shot be taken early |
| The gallery server is reached from the network | It listens on loopback by default; the scripts use a free loopback port | A user who passes another address exposes the demo data, which is fake |
| A story's `click` selectors act on the page | They come from committed fixtures, reviewed like code, and only click in the shot's own browser against the local gallery server | None known |
| A fixture's fixed outcome sends a client somewhere else | Outcomes come from committed fixtures, reviewed like code; clients follow only paths that pass the core path rules (10.1), as for any outcome | None known |
| A web page in the developer's browser posts to the gallery server | The demo's submit and chaos endpoints at `/demo` take writes; the data is fake and in memory | Such a page can change or reset the demo data while the server runs |
| A third-party action or tool is replaced upstream | Actions pinned by commit; XcodeGen pinned by hash | Playwright's browser comes from the Playwright CDN for the pinned npm version |
