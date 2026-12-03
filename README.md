# halyard-components

Halyard components is a vocabulary on top of the Halyard core protocol. It
names the lenses a client can use to show a page (list, board, timeline,
item and table), the block types, markup kinds and props each lens reads,
and the shape a page must have before a client may use that lens. A page
that fails the check still renders as the plain outline.

The specification is in `spec/`.

## Layout

| Path                  | Contents                                                        |
| --------------------- | --------------------------------------------------------------- |
| `spec/`               | The vocabulary specification.                                   |
| `fixtures/`           | Example pages, one JSON file each, with the expected outline and lens check result. |
| `go/vocab`            | Typed accessors for the vocabulary props and `CheckLens`.       |
| `go/tui`              | A reusable Bubble Tea client that renders every lens.           |
| `go/demo`             | An in-memory ticket tracker served over Halyard.                |
| `go/cmd/demo-server`  | Runs the demo server.                                           |
| `go/cmd/demo-tui`     | Runs the terminal client against a server.                      |
| `web/`                | `@sourcehaven/halyard-components`: Vue 3 lenses, `HalyardApp`, `checkLens`. |
| `web/demo/`           | The web demo app.                                               |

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
go test -race ./...
```
