package tuilens

import (
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// newThread draws thread@1: messages oldest first, day groups as
// headings, starting at the end and following new messages while the user
// is at the end (vocabulary 11.4).
func newThread(env tui.LensEnv) tui.LensView {
	t := &listLens{}
	t.env = env
	t.l.follow = true
	t.l.cur = 1 << 30
	t.build = func() []item {
		var items []item
		for _, c := range t.root().Children {
			if c.Markup != nil {
				items = append(items, t.markupItem(c.Markup, 0, ""))
				for _, m := range c.Children {
					if m.Block != nil {
						items = append(items, t.messageItem(m.Block))
					}
				}
				continue
			}
			if slices.Contains(vocab.LeadTypes, c.Block.Type) {
				// The lead comes first, such as the session's steps (vocabulary 15).
				items = append(items, t.blockItem(c.Block, ""), blank())
				continue
			}
			items = append(items, t.messageItem(c.Block))
		}
		return items
	}
	return t
}

func (b *base) messageItem(blk *halyard.Block) item {
	p, _, ok := vocab.DecodeMessageV1(blk.Props)
	if !ok {
		return b.blockItem(blk, "")
	}
	return item{id: blk.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
		lines := messageLines(blk.Name(), p, vocab.DecorTone(blk.Decor), w-4)
		out := make([]string, 0, len(lines)+1)
		for i, l := range lines {
			g := "  "
			if sel {
				g = tui.Styles.Marker.Render("▌ ")
			} else if i == 0 && marked {
				g = stMarked.Render("◆ ")
			}
			out = append(out, g+l)
		}
		return append(out, "")
	}}
}

// dashboard draws dashboard@1 in one column, as the vocabulary says a
// terminal does: each tile a header, then its blocks. A tile of rows only
// is a tile table: headings, then a line per row. Left and right move a
// cell cursor between the cells of the selected row that have a field
// action; Enter runs it (vocabulary 11.3).
type dashboard struct {
	listLens
	// grids holds the tile table of each row in one, by row id.
	grids map[string]*grid
	cells cellCursor
}

func newDashboard(env tui.LensEnv) tui.LensView {
	d := &dashboard{}
	d.env = env
	d.cells = cellCursor{col: -1, cols: d.colsOf, at: d.cellAction}
	d.build = d.items
	return d
}

func (d *dashboard) items() []item {
	d.grids = map[string]*grid{}
	var items []item
	for i, c := range d.root().Children {
		if c.Markup == nil {
			items = append(items, d.blockItem(c.Block, ""))
			continue
		}
		if i > 0 {
			items = append(items, blank())
		}
		items = append(items, d.tileItem(c.Markup))
		var blocks []*halyard.Block
		for _, b := range c.Children {
			if b.Block != nil {
				blocks = append(blocks, b.Block)
			}
		}
		if cols, ok := vocab.TileColumns(blocks); ok {
			items = append(items, d.tileTable(cols, blocks)...)
			continue
		}
		for _, b := range blocks {
			it := d.blockItem(b, "  ")
			if b.Name() == c.Markup.Name() {
				it = withoutHead(it, b.Name())
			}
			items = append(items, it)
		}
	}
	return items
}

// withoutHead drops the block's label line when it repeats the tile
// header just above it.
func withoutHead(it item, label string) item {
	draw := it.draw
	it.draw = func(w int, sel, marked bool) []string {
		lines := draw(w, sel, marked)
		if len(lines) < 2 || strings.TrimSpace(ansi.Strip(ansi.TruncateLeft(lines[0], 2, ""))) != label {
			return lines
		}
		// The first line holds the selection and bulk marks: keep its gutter.
		lines[1] = ansi.Truncate(lines[0], 2, "") + ansi.TruncateLeft(lines[1], 2, "")
		return lines[1:]
	}
	return it
}

// tileTable returns the heading and the row lines of a tile table,
// indented under the tile header.
func (d *dashboard) tileTable(cols []vocab.Column, blocks []*halyard.Block) []item {
	g := newGrid(cols)
	for i, b := range blocks {
		if i < 300 {
			g.measure(b)
		}
		d.grids[b.ID] = &g
	}
	items := []item{{draw: func(w int, _, _ bool) []string {
		return []string{"      " + g.headings(w-2)}
	}}}
	for _, b := range blocks {
		items = append(items, item{id: b.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
			// The selection marker stays in the gutter; the row is indented under the tile.
			line := g.line(b, w-2, marked, d.p.Problems[b.ID], sel, d.cells.on(b.ID))
			if sel {
				return []string{tui.Styles.Marker.Render("▌ ") + line}
			}
			return []string{"  " + line}
		}})
	}
	return items
}

// colsOf returns the columns of row id's tile table, or none.
func (d *dashboard) colsOf(id string) []vocab.Column {
	if g := d.grids[id]; g != nil {
		return g.cols
	}
	return nil
}

// cellAction returns the first field action of row id's field, offered
// where the row's class lists the field (vocabulary 11.3).
func (d *dashboard) cellAction(id, field string) *halyard.Action {
	if as := d.p.Res.FieldActions(id, field); len(as) > 0 {
		return as[0]
	}
	return nil
}

func (d *dashboard) Key(k string) (bool, tea.Cmd) {
	if k == "right" || k == "left" {
		return d.cells.key(&d.l, k), nil
	}
	prev := d.grids[d.l.selected()]
	ok, cmd := d.listLens.Key(k)
	if ok && d.cells.col >= 0 {
		// The cursor keeps its column within a tile table and leaves it on another tile.
		if d.grids[d.l.selected()] != prev {
			d.cells.col = -1
		}
		d.l.cache = map[cacheKey][]string{}
	}
	return ok, cmd
}

// Activate runs the field action of the cell under the cursor.
func (d *dashboard) Activate() (bool, tea.Cmd) {
	if id := d.l.selected(); id != "" {
		if a := d.cells.action(id); a != nil {
			return true, d.env.Perform(a, id)
		}
	}
	return d.listLens.Activate()
}

func (b *base) tileItem(m *halyard.Markup) item {
	r := b.env.Renderers
	return item{id: m.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
		title := strings.ReplaceAll(r.DrawMarkup(m, w-4, 0), "\n", " ")
		rule := strings.Repeat("─", max(0, w-4-len([]rune(m.Name()))))
		g := "  "
		if sel {
			g = tui.Styles.Marker.Render("▌ ")
		}
		return []string{g + cut(title+" "+stDim.Render(rule), w-2)}
	}}
}
