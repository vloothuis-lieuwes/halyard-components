package tuilens

import (
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// table draws table@1 as the web client does: a Title column with the
// row's key and label, then the page's columns; headings pinned on top,
// one line per row, group headings between. Left and right move a cell
// cursor between the inline edits of the selected row (vocabulary 5.2);
// Enter edits the cell in place and sends the field action with the value.
type table struct {
	listLens
	grid
	cells cellCursor
	// edits holds the state of the cells whose edit was kept, by cell.
	edits map[cellID]cellEdit
}

// cellID names one cell: a row id and a field key.
type cellID struct{ row, field string }

// cellEdit is a kept inline edit: the value sent and where it stands.
type cellEdit struct {
	value string
	state editState
	// since is when the value was sent; slow is set once it waits long.
	since time.Time
	slow  bool
}

type editState int

const (
	editSaving editState = iota
	editFailed
)

// slowSave is how long a change waits before its cell says that it is
// being saved (core 6.5.4).
var slowSave = 2 * time.Second

// slowSaveMsg makes the app draw again once a change has waited slowSave.
type slowSaveMsg struct{}

func newTable(env tui.LensEnv) tui.LensView {
	t := &table{edits: map[cellID]cellEdit{}}
	t.cells = cellCursor{col: -1, cols: func(string) []vocab.Column { return t.cols }, at: t.cellEdit}
	t.env = env
	t.build = t.rows
	t.head = t.heading
	return t
}

func (t *table) rows() []item {
	cols, _ := vocab.PageColumns(t.page())
	t.grid = newGrid(cols)
	t.grid.shown = t.shown
	var items []item
	measured := 0
	var walk func(n *page.Node, depth int)
	walk = func(n *page.Node, depth int) {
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

// rowKey returns the key and tone of a record@1 block.
func rowKey(b *halyard.Block) (key, tone string) {
	if b.Type == vocab.TypeRecordV1 {
		p, _, _ := vocab.DecodeRecordV1(b.Props)
		return one(recordKey(p.Key)), vocab.DecorTone(b.Decor)
	}
	return "", ""
}

// rowFields returns the fields of a record@1 or entry@1 block.
func rowFields(b *halyard.Block) []baseline.Field {
	if b.Type == vocab.TypeRecordV1 {
		p, _, _ := vocab.DecodeRecordV1(b.Props)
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
	minWidths []int // optional tile width thresholds, one per field
	cols      []vocab.Column
	widths    []int // natural widths, measured per change; 0 is the title
	// shown, when set, gives the text of a cell with a kept edit and a
	// mark of where it stands.
	shown func(row, field string) (text string, ok bool)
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
	var lk look
	if blk.Type == vocab.TypeRecordV1 {
		lk = look{looks: vocab.DecorLooks(blk.Decor)}
	}
	g.widths[0] = max(g.widths[0], min(60, lipgloss.Width(key)+1+lipgloss.Width(blk.Label)))
	for i, col := range g.cols {
		if v := fieldValue(fs, col.Field); v != "" {
			w := lipgloss.Width(one(v))
			w += lk.extra(col.Field) // a tag's padding or a tone's icon (look.cell)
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
		if i > 0 && g.minWidths != nil && width < g.minWidths[i-1] {
			continue
		}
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
	// The title column has no heading: the server sends none, and its
	// values name the rows.
	parts := []string{fit("", ws[0])}
	for i, c := range g.cols {
		if ws[i+1] > 0 {
			parts = append(parts, fit(one(c.Label), ws[i+1]))
		}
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
	if b.Type == vocab.TypeRecordV1 {
		p, _, _ := vocab.DecodeRecordV1(b.Props)
		tone, lk = vocab.DecorTone(b.Decor), recordLook(b, p)
	}
	key, _ := rowKey(b)
	title := itemName(b)
	if key != "" {
		title = stKey.Render(key) + " " + title
	}
	parts := []string{fit(title, ws[0])}
	for i, c := range g.cols {
		w := ws[i+1]
		if w == 0 {
			continue
		}
		if g.shown != nil {
			if v, ok := g.shown(b.ID, c.Field); ok {
				parts = append(parts, fit(v, w))
				continue
			}
		}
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
		k := 1
		for _, w := range ws[1 : cursor+1] {
			if w > 0 {
				k++
			}
		}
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

// Activate edits the cell under the cursor (vocabulary 5.2): a text,
// number or date in a one-line prompt, a choice in a menu, a boolean by
// toggling it. A kept value that differs from the cell's is sent with the
// field action as values.value. A cell without an inline edit runs the
// plain field action, and the server asks for the value.
func (t *table) Activate() (bool, tea.Cmd) {
	id := t.l.selected()
	if id == "" {
		return t.listLens.Activate()
	}
	a := t.cells.action(id)
	if a == nil {
		return t.listLens.Activate()
	}
	e, ok := vocab.ActionEdit(a)
	if !ok {
		return true, t.env.Perform(a, id)
	}
	field := a.Scope.Field
	start := vocab.EditStart(e, t.field(id, field))
	if ed, ok := t.edits[cellID{id, field}]; ok && ed.state == editFailed {
		start = ed.value
	}
	label := t.cellLabel(id, field)
	switch e.Input {
	case vocab.EditInputBoolean:
		v := "true"
		if start == "true" {
			v = "false"
		}
		return true, t.keep(a, id, field, v)
	case vocab.EditInputChoice:
		cs := make([]tui.Choice, 0, len(e.Choices))
		for _, c := range e.Choices {
			text := c.Label
			if text == "" {
				text = c.Value
			}
			mark := "  "
			if c.Value == start {
				mark = "● "
			}
			cs = append(cs, tui.Choice{Label: mark + tui.Line(text), Run: func() tea.Cmd {
				if c.Value == vocab.EditStart(e, t.field(id, field)) {
					// The value the cell has: nothing to send (core 6.5.4).
					delete(t.edits, cellID{id, field})
					t.redraw()
					return nil
				}
				return t.keep(a, id, field, c.Value)
			}})
		}
		return true, t.env.Choose(label, cs)
	}
	return true, t.prompt(a, e, id, field, label, start)
}

// prompt asks for a text, number or date cell's value; a number that
// breaks the hints asks again with the problem in the label.
func (t *table) prompt(a *halyard.Action, e vocab.Edit, id, field, label, value string) tea.Cmd {
	return t.env.Prompt(label, value, func(v string) tea.Cmd {
		if e.Input == vocab.EditInputNumber {
			v = strings.TrimSpace(v)
			if p := vocab.NumberProblem(e, v); p != "" {
				return t.prompt(a, e, id, field, label+" ("+p+")", v)
			}
		}
		if v == vocab.EditStart(e, t.field(id, field)) {
			delete(t.edits, cellID{id, field})
			t.redraw()
			return nil
		}
		return t.keep(a, id, field, v)
	})
}

// keep sends value v for the cell and shows it as saving until the
// outcome: saved when stored, failed (keeping v) when refused or not sent.
func (t *table) keep(a *halyard.Action, id, field, v string) tea.Cmd {
	c := cellID{id, field}
	t.edits[c] = cellEdit{value: v, state: editSaving, since: time.Now()}
	t.redraw()
	slow := tea.Tick(slowSave, func(time.Time) tea.Msg { return slowSaveMsg{} })
	return tea.Batch(slow, t.env.Submit(a, id, map[string]any{"value": v}, func(out *halyard.Outcome) tea.Cmd {
		if cur, ok := t.edits[c]; !ok || cur.value != v {
			return nil // a newer edit of the cell is under way
		}
		switch {
		case out == nil || out.Outcome == halyard.Refused:
			t.edits[c] = cellEdit{value: v, state: editFailed}
		default:
			delete(t.edits, c)
		}
		t.redraw()
		return nil
	}))
}

// View draws the table. A cell whose change takes long gets its mark.
func (t *table) View(width, height int, st tui.LensState) string {
	for c, ed := range t.edits {
		if ed.state == editSaving && !ed.slow && time.Since(ed.since) >= slowSave {
			ed.slow = true
			t.edits[c] = ed
			t.redraw()
		}
	}
	return t.listLens.View(width, height, st)
}

// shown is the text of a cell with a kept edit: the value sent while it
// saves or after it failed, with a mark when it takes long or failed.
func (t *table) shown(row, field string) (string, bool) {
	ed, ok := t.edits[cellID{row, field}]
	if !ok {
		return "", false
	}
	switch ed.state {
	case editSaving:
		mark := ""
		if ed.slow {
			mark = " …"
		}
		return stDim.Render(tui.Line(ed.value) + mark), true
	}
	return tui.Line(ed.value) + tui.Styles.Problem.Render(" ⚠"), true
}

func (t *table) redraw() { t.l.cache = map[cacheKey][]string{} }

// field returns field key of row id, for the value an edit starts from.
func (t *table) field(id, key string) baseline.Field {
	if b := t.block(id); b != nil {
		for _, f := range rowFields(b) {
			if f.Field == key {
				return f
			}
		}
	}
	return baseline.Field{}
}

// cellLabel names a cell for the prompt: the row's label and the column's.
func (t *table) cellLabel(id, field string) string {
	label := field
	for _, c := range t.cols {
		if c.Field == field && c.Label != "" {
			label = one(c.Label)
		}
	}
	if b := t.block(id); b != nil {
		return itemName(b) + " · " + label
	}
	return label
}
