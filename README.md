# halyard-components

Halyard components is a vocabulary on top of the Halyard core protocol. It
names the lenses a client can use to show a page (board, timeline, item
and table), the block types, markup kinds and props each lens reads, the
decorations (`surface@1`, `shade@1`, `tone@1`, `color@1`, `thumb@1`,
`looks@1`, `verdict@1`, `implied@1`), the action kind `copy@1`, and the shape a page must have before a client may use that
lens. A page without a lens, or one that
fails the check, renders as the plain outline.

`spec/manifest/` defines the types and their props, one file per type.
`spec/vocabulary.md` adds the rules a manifest cannot state.

## Types, caps and fallbacks

Type names carry a major version, such as `record@1`. Each client sends the
types it draws as caps. The web and TUI clients build their caps from their
registry of renderers. A type a client receives but does not draw shows
its label and an "unsupported" mark.

The demo server builds every page for the client's caps. A type outside the
caps falls back to the Halyard baseline (`entry@1`, `section@1`,
`related@1`), and a lens outside the caps falls back to the outline. Block
ids stay the same. See `spec/vocabulary.md` section 7.

## Generated code

`go/vocab/vocab_gen.go` and `web/src/vocab.gen.ts` are generated from
`spec/manifest/` by the `halyard` tool in the core repository. After a
change to the manifest, run:

```bash
cd go
go generate ./vocab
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
| `go/tui`              | A reusable Bubble Tea client that renders every lens.           |
| `go/demo`             | An in-memory ticket tracker served over Halyard.                |
| `go/cmd/demo-server`  | Runs the demo server.                                           |
| `go/cmd/demo-tui`     | Runs the terminal client against a server.                      |
| `web/`                | `@sourcehaven/halyard-components`: Lit renderers for the web client in `@sourcehaven/halyard/lit`. |
| `web/demo/`           | The web demos: against the Go demo server, and every fixture without a server. |
| `swift/`              | `HalyardComponents`: SwiftUI renderers for the Swift client of halyard core, and `RelaApp`, a client for iOS and macOS. Markdown inputs use the Buttermilk editor. |
| `gallery/`            | Every story in every client, with screenshots. See `gallery/README.md`. |

The Go module expects the Halyard core next to this repository, at
`../halyard`.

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

```bash
cd go
go vet ./... && go test -race ./...
cd ../web
npm run typecheck && npm test && npm run build
```
