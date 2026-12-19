package tuilens

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// board draws board@1: lanes as columns of cards, groups as swimlane
// rows, or with layout wall, lanes as a grid of panels. Arrows move
// between lanes and cards. Only the lanes and cards on screen are drawn.
type board struct {
	base
	rows  []brow
	wall  bool
	focus string
	cards map[cardKey][]string
	where map[string][3]int // id → row, lane, card (-1 for the lane)
	// forms are the lane forms the board draws (vocabulary 5.1); the app
	// draws the page as a list unless the board claims every page form.
	forms vocab.LaneForms
	// lineBase is the line of the output where the lanes being drawn
	// start; selFirst and selCount are the focused item's lines in the
	// last View (tui.LensLines).
	lineBase, selFirst, selCount int
	// folds holds the user's choice to open or close a lane, kept while
	// the lane's `collapsed` prop is unchanged (vocabulary 2).
	folds map[string]fold
	// foldable: some lane has `collapsed` set, so every lane has a twisty.
	foldable bool
}

type brow struct {
	group *halyard.Markup
	lanes []blane
}

type blane struct {
	m     *halyard.Markup
	props vocab.GroupV1
	cards []*halyard.Block
}

type cardKey struct {
	id               string
	width            int
	selected, marked bool
}

func newBoard(env tui.LensEnv) tui.LensView {
	return &board{base: base{env: env}, folds: map[string]fold{}}
}

// closed reports whether lane ln is drawn closed: the user's choice while
// its `collapsed` prop is unchanged, else the prop.
func (b *board) closed(ln blane) bool {
	f, ok := b.folds[ln.m.ID]
	if !ok {
		return ln.props.Collapsed
	}
	if f.prop != ln.props.Collapsed {
		delete(b.folds, ln.m.ID)
		return ln.props.Collapsed
	}
	return f.closed
}

// shown returns the cards of lane ln the board draws: none while it is
// closed.
func (b *board) shown(ln blane) []*halyard.Block {
	if b.closed(ln) {
		return nil
	}
	return ln.cards
}

// focusedLane returns the lane whose heading has the focus.
func (b *board) focusedLane() (blane, bool) {
	r, c, i := b.pos()
	if i >= 0 || r >= len(b.rows) || c >= len(b.rows[r].lanes) || b.rows[r].lanes[c].m.ID != b.focus {
		return blane{}, false
	}
	return b.rows[r].lanes[c], true
}

// fold opens or closes the lane whose heading has the focus, and reports
// whether there was one to change.
func (b *board) fold(closed bool) bool {
	ln, ok := b.focusedLane()
	if !ok || !b.foldable || b.closed(ln) == closed {
		return false
	}
	b.folds[ln.m.ID] = fold{prop: ln.props.Collapsed, closed: closed}
	return true
}

// Activate opens or closes the lane whose heading has the focus.
func (b *board) Activate() (bool, tea.Cmd) {
	if ln, ok := b.focusedLane(); ok && b.foldable {
		return b.fold(!b.closed(ln)), nil
	}
	return false, nil
}

func (b *board) SetPage(p *tui.LensPage) {
	b.setPage(p)
	bp, _, _ := vocab.DecodeBoardV1(p.Page.Props)
	b.wall = bp.Layout == vocab.BoardV1LayoutWall
	b.rows, b.cards, b.where = nil, map[cardKey][]string{}, map[string][3]int{}
	lanes := func(n *page.Node) []blane {
		var out []blane
		for _, l := range n.Children {
			if l.Markup == nil || l.Markup.Kind == baseline.TypeFormV1 {
				continue
			}
			lp, _, _ := vocab.DecodeGroupV1(l.Markup.Props)
			ln := blane{m: l.Markup, props: lp}
			for _, c := range l.Children {
				if c.Block != nil {
					ln.cards = append(ln.cards, c.Block)
				}
			}
			out = append(out, ln)
		}
		return out
	}
	b.forms = vocab.BoardLaneForms(p.Res)
	b.foldable = false
	root := b.root()
	if vocab.Swimlanes(root) {
		for _, g := range root.Children {
			if isKind(g, vocab.TypeGroupV1) {
				b.rows = append(b.rows, brow{group: g.Markup, lanes: lanes(g)})
			}
		}
	} else {
		b.rows = []brow{{lanes: lanes(root)}}
	}
	for r, row := range b.rows {
		if row.group != nil {
			b.where[row.group.ID] = [3]int{r, -1, -1}
		}
		for c, ln := range row.lanes {
			b.foldable = b.foldable || ln.props.Collapsed
			b.where[ln.m.ID] = [3]int{r, c, -1}
			for i, card := range ln.cards {
				b.where[card.ID] = [3]int{r, c, i}
			}
		}
	}
	w, ok := b.where[b.focus]
	switch {
	case !ok:
		b.focus = b.first()
	case w[1] >= 0 && w[2] >= 0 && b.closed(b.rows[w[0]].lanes[w[1]]):
		// A card of a lane the server closed: the focus moves to its
		// heading.
		b.focus = b.rows[w[0]].lanes[w[1]].m.ID
	}
}

func (b *board) first() string {
	for _, row := range b.rows {
		for _, ln := range row.lanes {
			if cs := b.shown(ln); len(cs) > 0 {
				return cs[0].ID
			}
		}
		if len(row.lanes) > 0 {
			return row.lanes[0].m.ID
		}
	}
	return ""
}

func (b *board) Selected() string { return b.focus }

// SelectedLines gives the focused card's or lane's lines in the last View
// (tui.LensLines).
func (b *board) SelectedLines() (first, count int, ok bool) {
	return b.selFirst, b.selCount, b.selCount > 0
}

func (b *board) Select(id string) bool {
	if _, ok := b.where[id]; ok {
		b.focus = id
		return true
	}
	return false
}

func (b *board) pos() (r, c, i int) {
	w, ok := b.where[b.focus]
	if !ok {
		return 0, 0, -1
	}
	return w[0], max(w[1], 0), w[2]
}

// formLabel returns the label of the one input of lane form id.
func (b *board) formLabel(id string) string {
	if ins := b.p.Res.FormInputs(id); len(ins) == 1 {
		if ins[0].Label == "" {
			return tui.T("Field")
		}
		return one(ins[0].Label)
	}
	return ""
}

// addColumnLabel returns the label of the add-column form's submit action.
func (b *board) addColumnLabel() string {
	for _, a := range b.p.Res.FormActions(b.forms.AddColumn) {
		if a.Kind == halyard.KindSubmit {
			return one(a.Label)
		}
	}
	return ""
}

func (b *board) Key(k string) (bool, tea.Cmd) {
	switch k {
	case "n":
		// The quick add of the focused lane opens the app's form box.
		if r, c, _ := b.pos(); r < len(b.rows) && c < len(b.rows[r].lanes) {
			if f := b.forms.ByLane[b.rows[r].lanes[c].m.ID]; f != "" {
				return true, b.env.EditForm(f)
			}
		}
		return false, nil
	case "+":
		if b.forms.AddColumn != "" {
			return true, b.env.EditForm(b.forms.AddColumn)
		}
		return false, nil
	}
	if k == "o" {
		if cs := b.links(b.focus); len(cs) > 0 {
			return true, b.env.Choose("Links", cs)
		}
		return false, nil
	}
	if len(b.rows) == 0 {
		return false, nil
	}
	r, c, i := b.pos()
	lanes := b.rows[r].lanes
	if len(lanes) == 0 {
		return false, nil
	}
	cards := func(c int) int { return len(b.shown(lanes[c])) }
	// On a lane heading, left closes an open lane and right opens a
	// closed one; otherwise they move to the next lane.
	switch k {
	case "left", "h":
		if b.fold(true) {
			return true, nil
		}
	case "right", "l":
		if b.fold(false) {
			return true, nil
		}
	}
	switch k {
	case "left", "h":
		c = max(c-1, 0)
		i = min(i, cards(c)-1)
	case "right", "l":
		c = min(c+1, len(lanes)-1)
		i = min(i, cards(c)-1)
	case "up", "k":
		switch {
		case i >= 0:
			i--
		case r > 0:
			r--
			lanes = b.rows[r].lanes
			if len(lanes) == 0 {
				b.focus = b.rows[r].group.ID
				return true, nil
			}
			c = min(c, len(lanes)-1)
			i = cards(c) - 1
		}
	case "down", "j":
		switch {
		case i < cards(c)-1:
			i++
		case r < len(b.rows)-1:
			r++
			lanes = b.rows[r].lanes
			if len(lanes) == 0 {
				b.focus = b.rows[r].group.ID
				return true, nil
			}
			c = min(c, len(lanes)-1)
			i = -1
		}
	case "g", "home":
		i = -1
	case "G", "end":
		i = cards(c) - 1
	default:
		return false, nil
	}
	if i < 0 || cards(c) == 0 {
		b.focus = lanes[c].m.ID
	} else {
		b.focus = lanes[c].cards[i].ID
	}
	return true, nil
}

func (b *board) View(width, height int, st tui.LensState) string {
	return idle(b.view(width, height, st), st.Focused)
}

func (b *board) view(width, height int, st tui.LensState) string {
	b.selCount = 0
	if len(b.rows) == 0 {
		return stDim.Render("  No lanes.")
	}
	fr, fc, _ := b.pos()
	var out []string
	b.selCount, b.lineBase = 0, 0
	foot := b.addColumnLine(width)
	if foot != "" {
		height--
	}
	if len(b.rows) == 1 {
		out = b.rowLines(b.rows[0], width, height, fc, st)
		return b.withFoot(joinLines(out, height), foot)
	}
	// Swimlanes: draw the focused row and those after it that fit.
	rowH := max(8, height/len(b.rows))
	for r := fr; r < len(b.rows) && len(out) < height; r++ {
		row := b.rows[r]
		gp, _, _ := vocab.DecodeGroupV1(row.group.Props)
		head := "▸ " + row.group.Name()
		if gp.Count >= 0 {
			head += fmt.Sprintf(" (%d)", gp.Count)
		}
		if b.focus == row.group.ID {
			b.selFirst, b.selCount = len(out), 1
		}
		out = append(out, highlight(stBold.Render(head), b.focus == row.group.ID, width))
		b.lineBase = len(out)
		c := 0
		if r == fr {
			c = fc
		}
		out = append(out, b.rowLines(row, width, min(rowH, height-len(out))-1, c, st)...)
	}
	if fr > 0 {
		out = append([]string{stDim.Render(fmt.Sprintf("  ↑ %d swimlanes", fr))}, out...)
		b.selFirst++
	}
	if b.selFirst >= min(len(out), height) {
		b.selCount = 0
	}
	return b.withFoot(joinLines(out, height), foot)
}

// addColumnLine is the hint for the add-column form, or "".
func (b *board) addColumnLine(width int) string {
	if b.forms.AddColumn == "" {
		return ""
	}
	label := b.addColumnLabel()
	if label == "" {
		label = b.formLabel(b.forms.AddColumn)
	}
	return stDim.Render(cut("  + "+label, width))
}

func (b *board) withFoot(s, foot string) string {
	if foot == "" {
		return s
	}
	return s + "\n" + foot
}

// rowLines draws the lanes of one row: as columns, or as a wall.
func (b *board) rowLines(row brow, width, height, fc int, st tui.LensState) []string {
	n := len(row.lanes)
	if n == 0 {
		return []string{stDim.Render("  (no lanes)")}
	}
	if b.wall {
		return b.wallLines(row, width, height, fc, st)
	}
	visible := n
	cw := (width - (n - 1)) / n
	first := 0
	if cw < 22 {
		visible = max(width/23, 1)
		cw = (width - (visible - 1)) / visible
		first = min(max(fc-visible/2, 0), n-visible)
	}
	var cols [][]string
	for c := first; c < first+visible && c < n; c++ {
		cols = append(cols, b.laneLines(row.lanes[c], cw, height, st))
	}
	out := joinCols(cols, cw, height)
	if first > 0 || first+visible < n {
		out = append(out, stDim.Render(fmt.Sprintf("  lanes %d–%d of %d · ←/→", first+1, min(first+visible, n), n)))
	}
	return out
}

// wallLines draws lanes as panels, several per line of panels.
func (b *board) wallLines(row brow, width, height, fc int, st tui.LensState) []string {
	per := max(1, width/34)
	cw := (width - (per - 1)) / per
	panelH := max(6, min(14, height/2))
	var out []string
	start := (fc / per) * per
	if start > 0 {
		out = append(out, stDim.Render(fmt.Sprintf("  ↑ %d lanes", start)))
	}
	base := b.lineBase
	for s := start; s < len(row.lanes) && len(out) < height; s += per {
		b.lineBase = base + len(out)
		var cols [][]string
		for c := s; c < s+per && c < len(row.lanes); c++ {
			cols = append(cols, b.laneLines(row.lanes[c], cw, panelH, st))
		}
		out = append(out, joinCols(cols, cw, panelH)...)
		out = append(out, "")
	}
	return out
}

func joinCols(cols [][]string, cw, height int) []string {
	h := 0
	for _, c := range cols {
		h = max(h, len(c))
	}
	h = min(h, height)
	out := make([]string, h)
	for i := range h {
		parts := make([]string, len(cols))
		for j, c := range cols {
			if i < len(c) {
				parts[j] = fit(c[i], cw)
			} else {
				parts[j] = strings.Repeat(" ", cw)
			}
		}
		out[i] = strings.Join(parts, stDim.Render("│"))
	}
	return out
}

// laneLines draws a lane: title with count, summary, a rule, then the
// cards that fit, windowed around the focus. A collapsed lane shows its
// title only.
func (b *board) laneLines(ln blane, w, h int, st tui.LensState) []string {
	title := ln.m.Name()
	count := ln.props.Count
	if count < 0 {
		count = int64(len(ln.cards))
	}
	title += fmt.Sprintf(" (%d)", count)
	if tone := vocab.DecorTone(ln.m.Decor); tone != vocab.ToneNeutral {
		title = toneDot(tone) + " " + title
	}
	head := stBold.Render(title)
	closed := b.closed(ln)
	switch {
	case closed:
		head = stDim.Render("▸ ") + head
	case b.foldable:
		head = stDim.Render("▾ ") + head
	}
	if b.focus == ln.m.ID {
		b.selFirst, b.selCount = b.lineBase, 1
	}
	out := []string{highlight(head, b.focus == ln.m.ID, w)}
	if ln.props.Summary != "" {
		out = append(out, stDim.Render(cut(one(ln.props.Summary), w)))
	}
	out = append(out, stDim.Render(strings.Repeat("─", w)))
	if closed {
		return append(out, stDim.Render(cut("  collapsed", w)))
	}
	if len(ln.cards) == 0 {
		out = append(out, stDim.Render("  (empty)"))
	}
	slots := max(1, (h-len(out)-1)/3)
	sel := -1
	for i, c := range ln.cards {
		if c.ID == b.focus {
			sel = i
		}
	}
	off := 0
	if sel >= slots {
		off = sel - slots + 1
	}
	if off > 0 {
		out = append(out, stDim.Render(fmt.Sprintf("  ↑ %d", off)))
	}
	for i := off; i < len(ln.cards) && i < off+slots; i++ {
		if ln.cards[i].ID == b.focus {
			b.selFirst, b.selCount = b.lineBase+len(out), 3
		}
		out = append(out, b.card(ln.cards[i], w, st)...)
	}
	if rest := len(ln.cards) - off - slots; rest > 0 {
		out = append(out, stDim.Render(fmt.Sprintf("  ↓ %d", rest)))
	}
	if ln.props.Count > int64(len(ln.cards)) {
		out = append(out, stDim.Render(fmt.Sprintf("  +%d more", ln.props.Count-int64(len(ln.cards)))))
	}
	if f := b.forms.ByLane[ln.m.ID]; f != "" {
		out = append(out, stDim.Render(cut("  n "+b.formLabel(f), w)))
	}
	return out
}

// card draws a card in three lines: key, label, fields.
func (b *board) card(c *halyard.Block, w int, st tui.LensState) []string {
	k := cardKey{c.ID, w, c.ID == b.focus, st.Marked[c.ID]}
	if out, ok := b.cards[k]; ok {
		return out
	}
	var key, tone, text string
	var fields string
	if c.Type == vocab.TypeRecordV1 {
		p, _, _ := vocab.DecodeRecordV1(c.Props)
		key, tone, text = recordKey(p.Key), vocab.DecorTone(c.Decor), p.Text
		fields = fieldsLine(p.Fields, false, recordLook(c, p))
	} else {
		fields = fieldsLine(rowFields(c), false, look{})
	}
	l1 := toneDot(tone)
	if k.marked {
		l1 = stMarked.Render("◆")
	}
	if b.p.Problems[c.ID] {
		l1 = tui.Styles.Problem.Render("⚠")
	}
	if key != "" {
		l1 += " " + stKey.Render(one(key))
	}
	l2 := " " + itemName(c)
	l3 := " " + fields
	if fields == "" && text != "" {
		l3 = " " + stDim.Render(one(text))
	}
	out := []string{highlight(cut(l1, w), k.selected, w), highlight(cut(l2, w), k.selected, w), highlight(cut(l3, w), k.selected, w)}
	b.cards[k] = out
	return out
}
