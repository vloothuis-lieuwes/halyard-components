package tuilens

import (
	"fmt"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// The reading aids of an item page (vocabulary 11.8): a jump list of the
// sections and a stepper over the changes in its diff@1 blocks, both under
// the g prefix of core 10.4. g c opens the contents, g n and g N step to
// the next and previous change, and g l lists the changes. A menu entry
// with the same key wins, because the app reads the prefix first.

// recountEvery is the least time between two recounts.
const recountEvery = 250 * time.Millisecond

// prefixFor is how long the g prefix waits for its second key.
const prefixFor = 2 * time.Second

// now is the clock of the aids, replaced in tests.
var now = time.Now

// navState is what the aids keep across frames.
type navState struct {
	offer vocab.NavOffer
	model vocab.NavModel
	// dirty is set when the drawn body changed since the last recount.
	dirty bool
	last  time.Time
	// cur is the index of the current change, -1 before the first move or
	// after the current change went away; change is that change.
	cur    int
	change vocab.NavChange
	// entry is the id of the entry the user last chose.
	entry string
	// gAt is when g was pressed; gCur and gTop are where the list was
	// before g moved it to the top.
	gAt        time.Time
	gCur, gTop int
	// detail is the diff block open in the detail view, or nil.
	detail *navDetail
}

// navDetail is a diff block drawn on its own, scrolled to a change.
type navDetail struct {
	block string
	top   int
	// seek is set after a move: the next View scrolls to the change.
	seek bool
}

// SetPage takes the page and marks the counts stale. It never moves the
// view: the current change stays current when it is still on the page.
func (v *itemLens) SetPage(p *tui.LensPage) {
	v.listLens.SetPage(p)
	v.nav.offer = vocab.NavigateOf(p.Page)
	v.nav.dirty = true
	v.recount(false)
}

// recount counts again when the body changed, at most once per
// recountEvery unless force is set.
func (v *itemLens) recount(force bool) {
	n := &v.nav
	if !n.offer.Any() || !n.dirty || (!force && now().Sub(n.last) < recountEvery) {
		return
	}
	n.dirty, n.last = false, now()
	n.model = vocab.BuildNav(v.root(), func(parent *page.Node, tabs []*page.Node) *page.Node {
		key := ""
		if parent.Markup != nil {
			key = parent.Markup.ID
		}
		id := v.openTab(key, tabs)
		for _, t := range tabs {
			if t.Markup.ID == id {
				return t
			}
		}
		return nil
	})
	if n.cur >= 0 {
		n.cur = vocab.KeepChange(n.change, n.model.Changes)
		if n.cur >= 0 {
			n.change = n.model.Changes[n.cur]
		}
	}
}

// diffBlock returns the diff@1 block id of the cleaned page, or nil.
func (v *itemLens) diffBlock(id string) *halyard.Block {
	for i := range v.page().Blocks {
		if b := &v.page().Blocks[i]; b.ID == id && b.Type == vocab.TypeDiffV1 {
			return b
		}
	}
	return nil
}

// navKey handles the g prefix and the keys of the detail view. It
// reports whether it used the key.
func (v *itemLens) navKey(k string) (bool, tea.Cmd) {
	n := &v.nav
	if !n.offer.Any() {
		return false, nil
	}
	if !n.gAt.IsZero() && now().Sub(n.gAt) < prefixFor {
		n.gAt = time.Time{}
		switch {
		case k == "n" && n.offer.Changes:
			v.restore()
			return true, v.step(1)
		case k == "N" && n.offer.Changes:
			v.restore()
			return true, v.step(-1)
		case k == "l" && n.offer.Changes:
			v.restore()
			return true, v.changeList()
		case k == "c" && n.offer.Contents:
			v.restore()
			return true, v.contents()
		}
	}
	n.gAt = time.Time{}
	if k == "g" {
		n.gAt, n.gCur, n.gTop = now(), v.l.cur, v.l.top
		if n.detail != nil {
			return true, nil
		}
		return false, nil
	}
	if n.detail == nil {
		return false, nil
	}
	d := n.detail
	page := max(1, v.height-3)
	switch k {
	case "up", "k":
		d.top--
	case "down", "j":
		d.top++
	case "pgup", "ctrl+u":
		d.top -= page
	case "pgdown", "ctrl+d":
		d.top += page
	case "home":
		d.top = 0
	case "G", "end":
		d.top = 1 << 30
	case "left", "h":
		n.detail = nil
		v.l.selectID(d.block)
	default:
		return false, nil
	}
	return true, nil
}

// restore puts the list back where it was before g moved it to the top.
func (v *itemLens) restore() {
	v.l.cur, v.l.top = v.nav.gCur, v.nav.gTop
}

// step moves to the next (d 1) or previous (d -1) change and opens it in
// the detail view. Before the first move, next goes to the first change
// and previous to the last.
func (v *itemLens) step(d int) tea.Cmd {
	v.recount(true)
	n := &v.nav
	m := len(n.model.Changes)
	if m == 0 {
		return nil
	}
	i := n.cur + d
	if n.cur < 0 && d < 0 {
		i = m - 1
	}
	v.goToChange(max(0, min(i, m-1)))
	return nil
}

// goToChange makes change i current and opens its block in the detail
// view, scrolled to it.
func (v *itemLens) goToChange(i int) {
	n := &v.nav
	n.cur, n.change = i, n.model.Changes[i]
	v.reveal(n.change.Block)
	n.detail = &navDetail{block: n.change.Block, seek: true}
}

// changeList offers the changes in a menu; choosing one moves to it.
func (v *itemLens) changeList() tea.Cmd {
	v.recount(true)
	cs := v.nav.model.Changes
	if len(cs) == 0 {
		return v.env.Choose(navText("No changes"), nil)
	}
	items := make([]tui.Choice, len(cs))
	for i, c := range cs {
		label := fmt.Sprintf("%d. ", i+1)
		if c.Section != "" {
			label += one(c.Section) + ": "
		}
		label += one(c.Text)
		if i == v.nav.cur {
			label = "› " + label
		}
		items[i] = tui.Choice{Label: label, Run: func() tea.Cmd {
			v.goToChange(i)
			return nil
		}}
	}
	return v.env.Choose(navText("Changes"), items)
}

// contents offers the entries in a menu; choosing one selects its heading.
func (v *itemLens) contents() tea.Cmd {
	v.recount(true)
	es := v.nav.model.Entries
	items := make([]tui.Choice, 0, len(es)+1)
	for _, e := range es {
		label := strings.Repeat("  ", e.Level) + one(e.Label)
		if e.Changed {
			label += " •"
		}
		if e.ID == v.nav.entry {
			label = "› " + label
		}
		items = append(items, tui.Choice{Label: label, Run: func() tea.Cmd {
			v.nav.entry = e.ID
			v.nav.detail = nil
			v.reveal(e.ID)
			return nil
		}})
	}
	if v.nav.model.EntriesCut {
		items = append(items, tui.Choice{Label: navText("The list is incomplete."), Run: func() tea.Cmd { return nil }})
	}
	return v.env.Choose(navText("Contents"), items)
}

// reveal opens the closed parts around block or markup id and selects it.
func (v *itemLens) reveal(id string) {
	var find func(n *page.Node) bool
	find = func(n *page.Node) bool {
		folds := vocab.PartFolds(n.Children)
		for i, c := range n.Children {
			hit := (c.Block != nil && c.Block.ID == id) || (c.Markup != nil && c.Markup.ID == id)
			if !hit && c.Markup != nil {
				hit = find(c)
				if hit && folds[i].Foldable && v.closed(c.Markup.ID, folds[i].Collapsed) {
					v.folds[c.Markup.ID] = fold{prop: folds[i].Collapsed, closed: false}
				}
			}
			if hit {
				return true
			}
		}
		return false
	}
	find(v.root())
	v.l.set(v.rows())
	v.l.selectID(id)
}

// navView draws the page with the aids: the detail view or the rows, and
// a status line with the count of changes.
func (v *itemLens) navView(width, height int, st tui.LensState) string {
	v.recount(false)
	body := height - 1
	var lines []string
	if d := v.nav.detail; d != nil {
		lines = v.detailView(d, width, body)
	} else {
		lines = strings.Split(v.listLens.View(width, body, st), "\n")
	}
	lines = append(lines[:min(len(lines), body)], make([]string, max(0, body-len(lines)))...)
	return strings.Join(append(lines, cut(v.statusLine(), width)), "\n")
}

// statusLine says where the user is among the changes, and the keys.
func (v *itemLens) statusLine() string {
	n := &v.nav
	var parts []string
	if n.offer.Changes {
		m := len(n.model.Changes)
		var s string
		switch {
		case m == 0:
			s = navText("No changes")
		case n.cur >= 0:
			s = fmt.Sprintf(navText("Change %d of %d"), n.cur+1, m)
		default:
			s = fmt.Sprintf(navText("%d changes"), m)
		}
		if n.model.Incomplete || n.model.ChangesCut {
			s += " " + navText("(incomplete)")
		}
		parts = append(parts, stBold.Render(s))
		if m > 0 {
			parts = append(parts, stDim.Render(navText("g n next · g N previous · g l list")))
		}
	}
	if n.offer.Contents {
		parts = append(parts, stDim.Render(navText("g c contents")))
	}
	if n.detail != nil {
		parts = append(parts, stDim.Render(navText("← back")))
	}
	return "  " + strings.Join(parts, stDim.Render(" · "))
}

// detailView draws the diff block d on its own, the current change marked
// with ▶ and scrolled into view after a move.
func (v *itemLens) detailView(d *navDetail, width, height int) []string {
	b := v.diffBlock(d.block)
	if b == nil {
		// A frame never moves the view, so the detail view stays open
		// and says why it is empty.
		return []string{"  " + stDim.Render(cut(navText("This change is no longer on the page."), width-2))}
	}
	p, _, _ := vocab.DecodeDiffV1(map[string]any(b.Props))
	lines, starts := diffLinesAt(p, width-4)
	first, last := -1, -1
	if c := v.nav.change; v.nav.cur >= 0 && c.Block == d.block && c.Last < len(starts) {
		first = starts[c.First]
		last = len(lines) - 1
		if c.Last+1 < len(starts) {
			last = starts[c.Last+1] - 1
		}
	}
	head := stHead.Render(cut(b.Label, width-2))
	if s := v.nav.change.Section; s != "" && first >= 0 {
		head += stDim.Render(cut("  "+s, max(0, width-2-len(b.Label))))
	}
	out := []string{"  " + head, ""}
	h := max(1, height-len(out))
	if d.seek && first >= 0 {
		d.top = first - h/3
		d.seek = false
	}
	d.top = max(0, min(d.top, len(lines)-h))
	for i := d.top; i < len(lines) && len(out) < height; i++ {
		g := "  "
		if i >= first && i <= last {
			g = tui.Styles.Marker.Render("▶ ")
		}
		out = append(out, "  "+g+lines[i])
	}
	return out
}

// navText is a text of the aids in the shell's language.
func navText(id string) string {
	if s, ok := navTables[lang()][id]; ok {
		return s
	}
	return id
}

// lang is the language of the app's own texts: nl when the app writes
// Dutch, else en. The app keeps the shell's language to itself, so the
// aids ask it to translate a text it knows.
var lang = func() string {
	if tui.T("Cancel") == "Annuleren" {
		return "nl"
	}
	return "en"
}

var navTables = map[string]map[string]string{
	"nl": {
		"No changes":                            "Geen wijzigingen",
		"Change %d of %d":                       "Wijziging %d van %d",
		"%d changes":                            "%d wijzigingen",
		"(incomplete)":                          "(onvolledig)",
		"Changes":                               "Wijzigingen",
		"Contents":                              "Inhoud",
		"The list is incomplete.":               "De lijst is onvolledig.",
		"g n next · g N previous · g l list":    "g n volgende · g N vorige · g l lijst",
		"g c contents":                          "g c inhoud",
		"← back":                                "← terug",
		"This change is no longer on the page.": "Deze wijziging staat niet meer op de pagina.",
		"Phase %d · %s":                         "Fase %d · %s",
		"Next: %s":                              "Daarna: %s",
	},
}
