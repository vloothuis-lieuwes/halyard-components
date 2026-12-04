package tuilens

import (
	"strings"

	"charm.land/lipgloss/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// table draws table@1 as the web client does: a Title column with the
// row's key and label, then the page's columns; headings pinned on top,
// one line per row, group headings between.
type table struct {
	listLens
	cols   []vocab.Column
	widths []int // natural widths, measured per change; 0 is the title
}

func newTable(env tui.LensEnv) tui.LensView {
	t := &table{}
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
	if manifest.SameType(b.Type, vocab.TypeRowV1) {
		p, _, _ := vocab.DecodeRowV1(b.Props)
		return one(p.Key), p.Tone
	}
	return "", ""
}

// rowFields returns the fields of a row@1 or entry@1 block.
func rowFields(b *halyard.Block) []baseline.Field {
	if manifest.SameType(b.Type, vocab.TypeRowV1) {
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
	var colors []vocab.Fieldcolor
	if manifest.SameType(b.Type, vocab.TypeRowV1) {
		p, _, _ := vocab.DecodeRowV1(b.Props)
		tone, colors = p.Tone, p.FieldColors
	}
	key, _ := rowKey(b)
	title := b.Name()
	if key != "" {
		title = stKey.Render(key) + " " + title
	}
	parts := []string{fit(title, ws[0])}
	for i, c := range t.cols {
		w := ws[i+1]
		v := one(fieldValue(fs, c.Field))
		if c.Align == "end" || c.Align == "right" {
			v = strings.Repeat(" ", max(0, w-lipgloss.Width(v))) + v
		}
		if col := colorOf(colors, c.Field); col != "" && v != "" {
			short := cut(v, w-2)
			v = tag(short, col) + strings.Repeat(" ", max(0, w-lipgloss.Width(short)-2))
		}
		parts = append(parts, fit(v, w))
	}
	text := strings.Join(parts, "  ")
	g := "  "
	if marked {
		g = stMarked.Render("◆ ")
	}
	if t.p.Problems[b.ID] {
		g = tui.Styles.Problem.Render("⚠ ")
	}
	return highlight(g+toneDot(tone)+" "+text, sel, width)
}
