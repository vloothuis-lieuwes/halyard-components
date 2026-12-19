# halyard-components

Halyard components defines eight ways to present a Halyard page. The
board, timeline, item, table, navigation, calendar, dashboard and thread
lenses each specify the blocks, markup and properties they understand.
A client draws the plain outline if the page has no lens or fails the
lens shape check.

`spec/manifest/` defines the types and their props, one file per type.
`spec/vocabulary.md` adds the rules a manifest cannot state.

## Types, caps and fallbacks

The [capability matrix](CAPABILITIES.md) lists the types advertised by
the web, Swift, terminal and demo terminal clients. Run `make capabilities`
on macOS after changing a registry. The web registry test requires support
for every manifest type. Swift and both terminal registries supply their
own columns.

Type names carry a major version, such as `record@1`. Each client sends the
types it draws as caps. The web and TUI clients build their caps from their
registry of renderers. A type a client receives but does not draw shows
its label and an "unsupported" mark.

The demo server builds every page for the client's caps. A type outside the
caps falls back to the Halyard baseline (`entry@1`, `section@1`,
`related@1`), and a lens outside the caps falls back to the outline. Block
ids stay the same. See `spec/vocabulary.md` section 7.

## Generated code

Run the generators from the Go module after editing the manifest or palette.
They update Go, TypeScript and Swift together.

```bash
(cd go && go generate ./vocab ./palette)
```

`go test ./vocab` fails when the generated files are stale, or when
`halyard diff` finds a change against `spec/manifest.released.json` that
breaks readers.

## Layout

| Path                  | Contents                                                        |
| --------------------- | --------------------------------------------------------------- |
| `spec/`               | The vocabulary specification.                                   |
| `fixtures/`           | Example pages, one JSON file each, with the expected outline and lens check result. `fixtures/widgets/` holds the gallery app: one page per kind of widget of the Vue app of rela (`gallery/INVENTORY.md`). |
| `go/vocab`            | Generated types and decoders, prop views, `CheckLens`, the `span` optimistic kind. |
| `go/tui`              | The demo terminal client for board, timeline, table and item.           |
| `go/tuilens` | All eight lenses for the core terminal client, including `cmd/halyard-tui`. |
| `go/demo`             | An in-memory ticket tracker served over Halyard.                |
| `go/cmd/demo-server`  | Runs the demo server.                                           |
| `go/cmd/demo-tui`     | Runs the terminal client against a server.                      |
| `web/`                | `@sourcehaven/halyard-components`: Lit renderers for the web client in `@sourcehaven/halyard/lit`. |
| `web/demo/`           | The Go server demo, fixture browser and in-memory team workshop. |
| `swift/`              | `HalyardComponents`: SwiftUI renderers for the Swift client of halyard core, and `ReferenceApp`, a client for iOS and macOS. Markdown inputs use the Buttermilk editor. |
| `gallery/`            | Every story in every client, with screenshots. See `gallery/README.md`. |

## Development setup

Install Git, Go (see [go.mod](go/go.mod)), Node.js 26 with npm and Make.
The SwiftUI targets require macOS and Xcode. Dependencies are pinned,
so a sibling checkout of Halyard core is optional. Run `npm ci` in
`web/` before starting the web demo.

For local Go development across both repositories, create a workspace
outside the checkout. Run this from the repository root with Halyard in
`../halyard`.

```bash
project="$PWD"
workspace="$(mktemp -d)"
(cd "$workspace" && go work init "$project/go" "$project/go/tuilens" "$project/gallery" \
  "$project/../halyard/go" "$project/../halyard/go/client/tui")
export GOWORK="$workspace/go.work"
(cd go && go test ./...)
unset GOWORK
```

## Running the demos

Start the server:

```bash
cd go
go run ./cmd/demo-server -addr :7710
```

It serves `/board`, `/board?swim=priority`, `/board?limit=5`, `/timeline`,
`/table` and `/item/<id>`.

Start the terminal client in a second terminal. The optional argument is the
first page to open:

```bash
cd go
go run ./cmd/demo-tui -server http://localhost:7710 /board
```

Start the web client in a third terminal (it proxies to `:7710`; set
`VITE_HALYARD_URL` for another server) and open http://localhost:5175:

```bash
cd web
npm run demo
```

The [team workshop](web/demo/workshop.ts) at
[workshop.html](http://localhost:5175/workshop.html#/start) runs without
the Go server. It combines a QR invitation, a process diagram, grouped
ideas, voting and action planning. The gallery includes read-only examples of the
[workshop](fixtures/widgets/workshop.json) and a [QR invitation](fixtures/widgets/qr.json)
across clients.

Simulate another user. Each call changes the status or priority of a random
ticket, and every open client updates:

```bash
curl -X POST localhost:7710/chaos
```

## Gallery

The gallery shows every fixture and demo page in the web, macOS, iOS and
terminal clients side by side. The gallery of `main` is published at
https://vloothuis-lieuwes.github.io/halyard-components/, and every pull
request gets a report of the shots it changes. `cd gallery && go run .
serve` serves all stories to any client. See `gallery/README.md`.

## Keys in the terminal client

| Key                    | Effect                                                  |
| ---------------------- | ------------------------------------------------------- |
| arrows, home, end      | Move the focus.                                         |
| enter                  | Open the focused item, or show its actions.             |
| `.`                    | Show the actions for the focus, its parents and the page. |
| space                  | On a board, pick up a card. Arrows choose the lane, enter drops, esc cancels. |
| `<` `>`, `{` `}`, `[` `]` | On a timeline, move the bar, its start or its end by one day. |
| a letter               | Run the action that the page binds to that key.        |
| tab, shift+tab         | Go to the next or previous view in the navigation.     |
| backspace, esc         | Go back.                                                |
| `L`                    | Show the page as the plain outline.                     |
| ctrl+r                 | Reload the page.                                        |
| `?`                    | Show help.                                              |
| `q`, ctrl+c            | Quit.                                                   |

## Tests

Run `make check` at the repository root. It runs the Go, terminal lens,
gallery and web checks, plus Swift on macOS. Run one part with
`make check-go`, `make check-web` or `make check-swift`. The web target
reinstalls dependencies from the lockfile and tests the built npm archive.

CI additionally runs the review capture tests, app builds and dependency
checks. See [the gallery instructions](gallery/README.md) for screenshot
comparisons.

## Large-page benchmarks

From `go/tuilens`, run the following command to measure validation,
the first frame and keyboard redraws of each lens on 10,000 blocks.

```bash
go test -run '^$' -bench BenchmarkLargePage -benchmem -count 5
```

The first frame includes setting up the terminal harness and loading the page.
Redraws reuse that page at 160 columns by 45 lines. Compare runs on the same
machine. The separate `TestWorstCase` checks time limits on 60,000 blocks.
