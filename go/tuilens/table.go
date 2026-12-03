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

// table draws table@1: column headings pinned on top, one line per row,
// group headings between.
type table struct {
	listLens
	cols   []vocab.Column
	widths []int // natural widths, measured per change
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
	t.widths = make([]int, len(t.cols))
	for i, c := range t.cols {
		t.widths[i] = lipgloss.Width(one(c.Label))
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
				for i, col := range t.cols {
					if v := fieldValue(fs, col.Field); v != "" {
						t.widths[i] = max(t.widths[i], min(40, lipgloss.Width(one(v))))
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

// layout fits the columns into width.
func (t *table) layout(width int) []int {
	ws := make([]int, len(t.cols))
	total := 0
	for i, w := range t.widths {
		ws[i] = max(3, w)
		total += ws[i] + 2
	}
	avail := width - 4
	for total > avail {
		// Shrink the widest column.
		wi := 0
		for i := range ws {
			if ws[i] > ws[wi] {
				wi = i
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
	if len(t.cols) == 0 {
		return nil
	}
	ws := t.layout(width)
	var parts []string
	for i, c := range t.cols {
		parts = append(parts, fit(one(c.Label), ws[i]))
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
	var parts []string
	any := false
	for i, c := range t.cols {
		v := one(fieldValue(fs, c.Field))
		any = any || v != ""
		if c.Align == "end" || c.Align == "right" {
			v = strings.Repeat(" ", max(0, ws[i]-lipgloss.Width(v))) + v
		}
		v = fit(v, ws[i])
		if c := colorOf(colors, c.Field); c != "" && strings.TrimSpace(v) != "" {
			v = tag(cut(strings.TrimSpace(v), ws[i]-2), c) + strings.Repeat(" ", max(0, ws[i]-lipgloss.Width(cut(strings.TrimSpace(v), ws[i]-2))-2))
		}
		parts = append(parts, v)
	}
	text := strings.Join(parts, "  ")
	if !any {
		text = b.Name()
	}
	g := "  "
	if marked {
		g = stMarked.Render("◆ ")
	}
	if t.p.Problems[b.ID] {
		g = tui.Styles.Problem.Render("⚠ ")
	}
	return highlight(g+toneDot(tone)+" "+text, sel, width)
}
