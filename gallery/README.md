# Gallery

The gallery shows every halyard-components story in every client: web,
macOS, iOS and the terminal. A story is a fixture page from `fixtures/`, a
screen of the gallery app in `fixtures/widgets/`, or a
page of the demo ticket tracker. The published gallery of `main` is at
https://vloothuis-lieuwes.github.io/halyard-components/.

See `DESIGN.md` for how it works and its threat model.

## Browse the stories in a client

Start the gallery server:

```bash
cd gallery
go run . serve
```

It listens on http://127.0.0.1:7747 and serves:

| Base        | Contents                                              |
| ----------- | ----------------------------------------------------- |
| `/demo`     | The demo ticket tracker, the example app.             |
| `/fixtures` | Every fixture that passes its lens check, with a menu. |
| `/widgets`  | The gallery app: a screen for every kind of widget of the Vue app of rela, with an index at `/w`. |
| `/story/<name>` | One story, as the shots use it.                   |

Point any client at a base:

```bash
cd go/tuilens
go run ./cmd/halyard-tui -server http://127.0.0.1:7747/fixtures
```

In the reference app (debug build), enter `http://127.0.0.1:7747/fixtures` as
the server, or start it with `HALYARD_URL=http://127.0.0.1:7747/fixtures`.

For the web client, run the web demo against the server and open
http://localhost:5175/gallery.html?base=/fixtures:

```bash
cd web
VITE_HALYARD_URL=http://127.0.0.1:7747 npm run demo
```

## Take the shots

Each script writes to `gallery/shots/<client>/<story>.png` by default (the
TUI writes `.svg`).

```bash
cd gallery
go run . tui -out shots/tui
```

```bash
gallery/shoot-web.sh
```

```bash
gallery/shoot-apple.sh
```

`shoot-web.sh` needs `npm ci` and `npx playwright install chromium` in
`web/`. `shoot-apple.sh` needs Xcode, XcodeGen and an iOS simulator runtime;
set `PLATFORMS=macos` or `PLATFORMS=ios` for one platform and `ONLY="board
dashboard"` for some stories. `IOS_SIMS` sets how many simulators take iOS
shots at once (default 1; more only help on a machine with spare cores and
memory, not on the 3-core CI runner). With `BASELINE` set to the folder of an earlier
run, a shot that matches its earlier picture is taken at once.

Build the site, optionally against an earlier site:

```bash
cd gallery
go run . site -shots shots -out site
go run . baseline -url https://vloothuis-lieuwes.github.io/halyard-components -out baseline
go run . site -shots shots -out site -baseline baseline
```

Open `site/index.html`.

## TUI screens in pull requests

`gallery/tui/` holds the terminal screen of every story as plain text. CI
fails when they are stale. After a change to the terminal client or a
fixture, run this and commit the result:

```bash
cd gallery
go run . tui
```

The pull request then shows the change as a text diff.

## Checks on a pull request

The Gallery workflow takes every shot and compares it with the published
gallery of `main`. The job summary lists the changed shots.

A pull request only shoots the clients its changed files can affect: the
`changes` job in `.github/workflows/gallery.yml` maps paths to clients. A
change to `web/` shoots only the web client; a change to the gallery server,
fixtures, spec or shared Go code shoots all of them. The site takes the shots
of a skipped client from the published gallery, and the job summary names
the skipped clients. A push to `main` always shoots every client. The
**gallery-site** artifact holds the site: changed shots have a red border,
and the shot from `main`. A changed PNG of the same size also gets a picture
of the changed pixels. Turn on "Changed
only" to see just those.

The site notes when the toolchain (macOS, Xcode, simulator runtime or
browser) differs from the baseline, because then a change may come from the
toolchain rather than the code.

An iOS shot can show as changed only because its title is large in one run
and inline in the other (see "Known limit" in `DESIGN.md`). A page that keeps
animating, such as a running job, keeps its last web or Apple shot, with a
warning in the log.

GitHub Pages must be set to "GitHub Actions" as its source (repository
Settings, Pages). Until the first `main` build has published, pull requests
have no baseline.

## Add a story

Add a fixture to `fixtures/` (its file name is the story name), or add a demo
page to `demoStories` in `stories.go`. Then update the TUI screens.

## The gallery app

`fixtures/widgets/` holds one page per row of `INVENTORY.md`: every kind of
block or widget of the Vue app of rela. Each file is a fixture with three
more members: `group` (the inventory category), `status` (`covered`,
`built`, `missing` or `needs-core`) and `covers` (the Halyard types that
draw it). It may also have `click`: CSS selectors the web shot clicks in
order once the page has settled, such as an action that opens a region.
Only the web shot clicks; the other clients show the page as it opens.
Its page path is `/w/<file name>`. The story is `w-<file name>`,
in the group "Gallery app: <category>". The gallery builds the index
story `w-index` from these files, and serves all of them together at
`/widgets`.

A "missing" or "needs-core" page describes the intended shape. When a
pull request builds the widget, it replaces the page with the real types,
sets `status` to `built`, and updates the row in `INVENTORY.md`. A test
checks that every story has a row there and every row a story.
