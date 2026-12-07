package tuilens

import (
	"strings"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// table draws table@1 as the web client does: a Title column with the
// row's key and label, then the page's columns; headings pinned on top,
// one line per row, group headings between. Left and right move a cell
// cursor between the inline edits of the selected row (vocabulary 5.2);
// Enter runs the cell's field action.
type table struct {
	listLens
	grid
	cells cellCursor
}

func newTable(env tui.LensEnv) tui.LensView {
	t := &table{}
	t.cells = cellCursor{col: -1, cols: func(string) []vocab.Column { return t.cols }, at: t.cellEdit}
	t.env = env
	t.build = t.rows
	t.head = t.heading
	return t
}

func (t *table) rows() []item {
	cols, _ := vocab.PageColumns(t.page())
	t.grid = newGrid(cols)
	var items []item
	measured := 0
	var walk func(n *halyard.Node, depth int)
	walk = func(n *halyard.Node, depth int) {
		for _, c := range n.Children {
			if c.Markup != nil {
				items = append(items, t.markupItem(c.Markup, depth, ""))
				walk(c, depth+1)
				continue
			}
			blk := c.Block
			// Widths come from the first rows; other rows decode when drawn.
			if measured < 300 {
				measured++
				t.measure(blk)
			}
			items = append(items, item{id: blk.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
				return []string{t.line(blk, w, marked, t.p.Problems[blk.ID], sel, t.cells.on(blk.ID))}
			}})
		}
	}
	walk(t.root(), 0)
	return items
}

// rowKey returns the key and tone of a row@1 block.
func rowKey(b *halyard.Block) (key, tone string) {
	if b.Type == vocab.TypeRowV1 {
		p, _, _ := vocab.DecodeRowV1(b.Props)
		return one(p.Key), p.Tone
	}
	return "", ""
}

// rowFields returns the fields of a row@1 or entry@1 block.
func rowFields(b *halyard.Block) []baseline.Field {
	if b.Type == vocab.TypeRowV1 {
		p, _, _ := vocab.DecodeRowV1(b.Props)
		return p.Fields
	}
	p, _, _ := baseline.DecodeEntryV1(b.Props)
	return p.Fields
}

func fieldValue(fs []baseline.Field, key string) string {
	for _, f := range fs {
		if f.Field == key {
			return f.Value
		}
	}
	return ""
}

// grid lays out rows as a Title column and field columns, one line per
// row: table@1 and the tile tables of dashboard@1 (vocabulary 11.3).
type grid struct {
	cols   []vocab.Column
	widths []int // natural widths, measured per change; 0 is the title
}

func newGrid(cols []vocab.Column) grid {
	g := grid{cols: cols, widths: make([]int, len(cols)+1)}
	g.widths[0] = 5
	for i, c := range cols {
		g.widths[i+1] = lipgloss.Width(one(c.Label))
	}
	return g
}

// measure widens the columns to fit row blk.
func (g *grid) measure(blk *halyard.Block) {
	fs := rowFields(blk)
	key, _ := rowKey(blk)
	var colors []vocab.Fieldcolor
	if blk.Type == vocab.TypeRowV1 {
		p, _, _ := vocab.DecodeRowV1(blk.Props)
		colors = p.FieldColors
	}
	g.widths[0] = max(g.widths[0], min(60, lipgloss.Width(key)+1+lipgloss.Width(blk.Name())))
	for i, col := range g.cols {
		if v := fieldValue(fs, col.Field); v != "" {
			w := lipgloss.Width(one(v))
			if colorOf(colors, col.Field) != "" {
				w += 2 // a tag's padding (look.cell)
			}
			g.widths[i+1] = max(g.widths[i+1], min(40, w))
		}
	}
}

// layout fits the title and the columns into width. The title shrinks
// first, to no less than 16 cells.
func (g *grid) layout(width int) []int {
	ws := make([]int, len(g.widths))
	total := 0
	for i, w := range g.widths {
		ws[i] = max(3, w)
		total += ws[i] + 2
	}
	avail := width - 4
	for total > avail {
		// Shrink the widest column.
		wi := 0
		if ws[0] <= 16 {
			for i := range ws {
				if ws[i] > ws[wi] {
					wi = i
				}
			}
		}
		if ws[wi] <= 3 {
			break
		}
		ws[wi]--
		total--
	}
	return ws
}

// headings returns the column headings, joined, in width.
func (g *grid) headings(width int) string {
	ws := g.layout(width)
	parts := []string{fit("Title", ws[0])}
	for i, c := range g.cols {
		parts = append(parts, fit(one(c.Label), ws[i+1]))
	}
	return stBold.Render(strings.Join(parts, "  "))
}

func (t *table) heading(width int) []string {
	return []string{"    " + t.headings(width), stDim.Render(strings.Repeat("─", width))}
}

// line draws row b in width. cursor is the column of the cell cursor,
// drawn between brackets, or -1.
func (g *grid) line(b *halyard.Block, width int, marked, problem, sel bool, cursor int) string {
	ws := g.layout(width)
	fs := rowFields(b)
	tone := ""
	var lk look
	if b.Type == vocab.TypeRowV1 {
		p, _, _ := vocab.DecodeRowV1(b.Props)
		tone, lk = p.Tone, look{p.FieldColors, p.FieldLinks, p.FieldTags}
	}
	key, _ := rowKey(b)
	title := b.Name()
	if key != "" {
		title = stKey.Render(key) + " " + title
	}
	parts := []string{fit(title, ws[0])}
	for i, c := range g.cols {
		w := ws[i+1]
		parts = append(parts, fit(lk.cell(fs, c.Field, w, c.Align == "end" || c.Align == "right"), w))
	}
	lead := "  "
	if marked {
		lead = stMarked.Render("◆ ")
	}
	if problem {
		lead = tui.Styles.Problem.Render("⚠ ")
	}
	lead += toneDot(tone) + " "
	if sel && cursor >= 0 && cursor < len(g.cols) {
		// The cursor cell stands between brackets in the column gaps, not reversed.
		k := cursor + 1
		left := lead + strings.Join(parts[:k], "  ") + " ["
		mid := parts[k]
		right := "] " + strings.Join(parts[k+1:], "  ")
		rest := max(0, width-lipgloss.Width(left)-lipgloss.Width(mid))
		return stSel.Render(ansi.Strip(left)) + stCell.Render(ansi.Strip(mid)) + stSel.Render(ansi.Strip(fit(right, rest)))
	}
	return highlight(lead+strings.Join(parts, "  "), sel, width)
}

// cellEdit returns the field action of block id's field when it is an
// inline edit (vocabulary 5.2): the field's first field action, offered
// where the block's class lists the field.
func (t *table) cellEdit(id, field string) *halyard.Action {
	as := t.p.Res.FieldActions(id, field)
	if len(as) == 0 {
		return nil
	}
	if _, ok := vocab.ActionEdit(as[0]); !ok {
		return nil
	}
	return as[0]
}

func (t *table) Key(k string) (bool, tea.Cmd) {
	if k == "right" || k == "left" {
		return t.cells.key(&t.l, k), nil
	}
	ok, cmd := t.listLens.Key(k)
	if ok && t.cells.col >= 0 {
		// The cursor keeps its column on another row.
		t.l.cache = map[cacheKey][]string{}
	}
	return ok, cmd
}

// Activate runs the field action of the cell under the cursor. The core
// terminal gives a lens no way to send values, so it sends none and the
// server asks for the value (vocabulary 5.2).
func (t *table) Activate() (bool, tea.Cmd) {
	if id := t.l.selected(); id != "" {
		if a := t.cells.action(id); a != nil {
			return true, t.env.Perform(a, id)
		}
	}
	return t.listLens.Activate()
}
