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
	cols   []vocab.Column
	widths []int // natural widths, measured per change; 0 is the title
	// col is the column of the cell cursor, or -1 for the whole row.
	col int
}

func newTable(env tui.LensEnv) tui.LensView {
	t := &table{col: -1}
	t.env = env
	t.build = t.rows
	t.head = t.heading
	return t
}

func (t *table) rows() []item {
	t.cols, _ = vocab.PageColumns(t.page())
	t.widths = make([]int, len(t.cols)+1)
	t.widths[0] = 5
	for i, c := range t.cols {
		t.widths[i+1] = lipgloss.Width(one(c.Label))
	}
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
				fs := rowFields(blk)
				key, _ := rowKey(blk)
				t.widths[0] = max(t.widths[0], min(60, lipgloss.Width(key)+1+lipgloss.Width(blk.Name())))
				for i, col := range t.cols {
					if v := fieldValue(fs, col.Field); v != "" {
						t.widths[i+1] = max(t.widths[i+1], min(40, lipgloss.Width(one(v))))
					}
				}
			}
			items = append(items, item{id: blk.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
				return []string{t.line(blk, rowFields(blk), w, sel, marked)}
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

// layout fits the title and the columns into width. The title shrinks
// first, to no less than 16 cells.
func (t *table) layout(width int) []int {
	ws := make([]int, len(t.widths))
	total := 0
	for i, w := range t.widths {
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

func (t *table) heading(width int) []string {
	ws := t.layout(width)
	parts := []string{fit("Title", ws[0])}
	for i, c := range t.cols {
		parts = append(parts, fit(one(c.Label), ws[i+1]))
	}
	return []string{"    " + stBold.Render(strings.Join(parts, "  ")), stDim.Render(strings.Repeat("─", width))}
}

func (t *table) line(b *halyard.Block, fs []baseline.Field, width int, sel, marked bool) string {
	ws := t.layout(width)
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
	for i, c := range t.cols {
		w := ws[i+1]
		parts = append(parts, fit(lk.cell(fs, c.Field, w, c.Align == "end" || c.Align == "right"), w))
	}
	g := "  "
	if marked {
		g = stMarked.Render("◆ ")
	}
	if t.p.Problems[b.ID] {
		g = tui.Styles.Problem.Render("⚠ ")
	}
	lead := g + toneDot(tone) + " "
	if sel && t.col >= 0 && t.col < len(t.cols) && t.cellEdit(b.ID, t.cols[t.col].Field) != nil {
		// The cursor cell stands between brackets in the column gaps, not reversed.
		k := t.col + 1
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

// moveCell moves the cell cursor to the next inline edit of the selected
// row in direction d. Left from the first one leaves the cells.
func (t *table) moveCell(d int) bool {
	id := t.l.selected()
	if id == "" {
		return false
	}
	from := t.col
	if from < 0 && d < 0 {
		return false
	}
	for i := from + d; i >= 0 && i < len(t.cols); i += d {
		if t.cellEdit(id, t.cols[i].Field) != nil {
			t.setCol(i)
			return true
		}
	}
	if d < 0 && t.col >= 0 {
		t.setCol(-1)
		return true
	}
	return false
}

func (t *table) setCol(c int) {
	t.col = c
	t.l.cache = map[cacheKey][]string{}
}

func (t *table) Key(k string) (bool, tea.Cmd) {
	switch k {
	case "right":
		if t.moveCell(1) {
			return true, nil
		}
		return false, nil
	case "left":
		if t.moveCell(-1) {
			return true, nil
		}
		return false, nil
	}
	ok, cmd := t.listLens.Key(k)
	if ok && t.col >= 0 {
		// The cursor keeps its column on another row.
		t.l.cache = map[cacheKey][]string{}
	}
	return ok, cmd
}

// Activate runs the field action of the cell under the cursor. The core
// terminal gives a lens no way to send values, so it sends none and the
// server asks for the value (vocabulary 5.2).
func (t *table) Activate() (bool, tea.Cmd) {
	if id := t.l.selected(); id != "" && t.col >= 0 && t.col < len(t.cols) {
		if a := t.cellEdit(id, t.cols[t.col].Field); a != nil {
			return true, t.env.Perform(a, id)
		}
	}
	return t.listLens.Activate()
}
