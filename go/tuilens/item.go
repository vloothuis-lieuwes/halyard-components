package tuilens

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// itemLens draws item@1, and the outline of any page with tabs: sections
// with headings, tab bars with only the open tab's children (vocabulary
// 11.5), and download links as rows that save the file.
type itemLens struct {
	listLens
	open  map[string]string // tab bar parent id → open tab id, the user's choice
	bars  []tabBar
	folds map[string]fold // part id → the user's choice to open or close it
	nav   navState
}

// fold is the user's choice for a part with a twisty, and the part's
// `collapsed` prop when the user made it. A frame that changes the prop
// drops the choice (vocabulary 2).
type fold struct{ prop, closed bool }

type tabBar struct {
	parent string
	tabs   []*halyard.Markup
	at     int // item index of the bar
}

func newItem(env tui.LensEnv) tui.LensView {
	v := &itemLens{open: map[string]string{}, folds: map[string]fold{}, nav: navState{cur: -1}}
	v.env = env
	v.build = v.rows
	return v
}

func (v *itemLens) rows() []item {
	v.bars = nil
	items := v.walk(v.root(), "", 0, nil)
	return v.downloads(items)
}

func (v *itemLens) walk(n *page.Node, parent string, depth int, items []item) []item {
	ind := strings.Repeat("  ", min(depth, 8))
	var tabs []*page.Node
	for _, c := range n.Children {
		if isKind(c, vocab.TypeTabV1) {
			tabs = append(tabs, c)
		}
	}
	barDone := false
	folds := vocab.PartFolds(n.Children)
	for i, c := range n.Children {
		switch {
		case isKind(c, vocab.TypeTabV1):
			if barDone {
				continue
			}
			barDone = true
			openID := v.openTab(parent, tabs)
			bar := tabBar{parent: parent, at: len(items)}
			for _, t := range tabs {
				bar.tabs = append(bar.tabs, t.Markup)
			}
			v.bars = append(v.bars, bar)
			items = append(items, v.barItem(bar, openID, ind))
			for _, t := range tabs {
				if t.Markup.ID == openID {
					if len(t.Children) == 0 {
						items = append(items, item{draw: func(int, bool, bool) []string { return []string{"  " + ind + stDim.Render("(empty)")} }})
					}
					items = v.walk(t, t.Markup.ID, depth, items)
				}
			}
		case c.Block != nil:
			subject := depth == 0 && i == 0 && c.Block.ID == v.page().Subject && c.Block.Label == v.page().Title
			items = append(items, v.titledItem(c.Block, ind, subject || titledChild(n, i)))
		default:
			if depth == 0 && len(items) > 0 {
				items = append(items, blank())
			}
			prop := folds[i].Collapsed
			if !folds[i].Foldable {
				// A part without a twisty keeps no choice.
				delete(v.folds, c.Markup.ID)
				items = append(items, v.markupItem(c.Markup, depth, ind))
				items = v.walk(c, c.Markup.ID, depth+1, items)
				if isKind(c, vocab.TypeGroupV1) {
					items = v.more(c, ind, items)
				}
				continue
			}
			closed := v.closed(c.Markup.ID, prop)
			items = append(items, v.partItem(c.Markup, depth, ind, prop, closed))
			if !closed {
				items = v.walk(c, c.Markup.ID, depth+1, items)
				items = v.more(c, ind, items)
			}
		}
	}
	return items
}

// closed reports whether the part with id and `collapsed` prop is drawn
// closed: the user's choice while the prop is unchanged, else the prop.
// The rows are built on every page, so a frame that changes the prop
// drops the choice.
func (v *itemLens) closed(id string, prop bool) bool {
	f, ok := v.folds[id]
	if !ok {
		return prop
	}
	if f.prop != prop {
		delete(v.folds, id)
		return prop
	}
	return f.closed
}

// partItem is the heading of a part with a twisty. Enter opens or closes it.
func (v *itemLens) partItem(m *halyard.Markup, depth int, ind string, prop, closed bool) item {
	r := v.env.Renderers
	twisty := "▾ "
	if closed {
		twisty = "▸ "
	}
	id := m.ID
	return item{id: id, selectable: true,
		act: func() tea.Cmd {
			v.setFold(id, prop, !closed)
			return nil
		},
		draw: func(w int, sel, _ bool) []string {
			tw := w - 4 - len(ind)
			s := strings.ReplaceAll(r.DrawMarkup(m, tw, depth), "\n", " ")
			g := "  "
			if sel {
				g = tui.Styles.Marker.Render("▌ ")
			}
			return []string{g + ind + stDim.Render(twisty) + cut(s, tw)}
		}}
}

// setFold records the user's choice and redraws the rows.
func (v *itemLens) setFold(id string, prop, closed bool) {
	v.folds[id] = fold{prop: prop, closed: closed}
	v.l.set(v.rows())
}

// more adds a dim row "+N more" under the children of a part whose count
// is larger than the blocks it holds on the page.
func (v *itemLens) more(n *page.Node, ind string, items []item) []item {
	p, _, _ := vocab.DecodeGroupV1(n.Markup.Props)
	shown := int64(countBlocks(n))
	if p.Count <= shown {
		return items
	}
	text := fmt.Sprintf("+%d more", p.Count-shown)
	return append(items, item{draw: func(w int, _, _ bool) []string {
		return []string{"  " + ind + "  " + stDim.Render(cut(text, w-4-len(ind)))}
	}})
}

func countBlocks(n *page.Node) int {
	c := 0
	if n.Block != nil {
		c++
	}
	for _, k := range n.Children {
		c += countBlocks(k)
	}
	return c
}

// openTab is the open tab of a bar: the user's choice while that tab is on
// the page, else the first with open, else the first.
func (v *itemLens) openTab(parent string, tabs []*page.Node) string {
	if id, ok := v.open[parent]; ok {
		for _, t := range tabs {
			if t.Markup.ID == id {
				return id
			}
		}
	}
	for _, t := range tabs {
		if p, _, _ := vocab.DecodeTabV1(t.Markup.Props); p.Open {
			return t.Markup.ID
		}
	}
	return tabs[0].Markup.ID
}

func (v *itemLens) barItem(bar tabBar, openID, ind string) item {
	return item{draw: func(w int, _, _ bool) []string {
		var parts []string
		for _, t := range bar.tabs {
			p, _, _ := vocab.DecodeTabV1(t.Props)
			label := t.Name()
			if p.Count >= 0 {
				label += fmt.Sprintf(" %d", p.Count)
			}
			if t.ID == openID {
				parts = append(parts, stSel.Render(" "+label+" "))
			} else {
				parts = append(parts, stDim.Render(" "+label+" "))
			}
		}
		line := "  " + ind + strings.Join(parts, " ") + stDim.Render("  ←/→")
		return []string{cut(line, w), "  " + ind + stDim.Render(strings.Repeat("─", max(0, w-4-len(ind))))}
	}}
}

// downloads adds a row per download@1 link. Enter saves the file.
func (v *itemLens) downloads(items []item) []item {
	first := true
	for i := range v.page().Links {
		l := &v.page().Links[i]
		if !(l.Kind == vocab.TypeDownloadV1) {
			continue
		}
		raw := v.p.Raw.Links[i]
		rp, _, ok := vocab.DecodeDownloadV1(raw.Props)
		if !ok || !halyard.ValidPath(rp.Path) {
			continue
		}
		if first {
			first = false
			items = append(items, blank(), item{draw: func(w int, _, _ bool) []string {
				return []string{"  " + stHead.Render("Downloads")}
			}})
		}
		p, _, _ := vocab.DecodeDownloadV1(l.Props)
		name := one(p.Name)
		if name == "" {
			name = l.Name()
		}
		path, rawName := rp.Path, rp.Name
		items = append(items, item{selectable: true, act: func() tea.Cmd { return v.env.Save(path, rawName) },
			draw: func(w int, sel, _ bool) []string {
				g := "  "
				if sel {
					g = tui.Styles.Marker.Render("▌ ")
				}
				return []string{g + cut("⤓ "+name+stDim.Render("  enter to save"), w-2)}
			}})
	}
	return items
}

// View draws the rows, with the reading aids when the page offers them.
func (v *itemLens) View(width, height int, st tui.LensState) string {
	return idle(v.view(width, height, st), st.Focused)
}

func (v *itemLens) view(width, height int, st tui.LensState) string {
	if v.nav.offer.Any() && height > 2 {
		return v.navView(width, height, st)
	}
	return v.listLens.View(width, height, st)
}

// Key opens the part under the cursor with right and closes it with left.
// Elsewhere left and right switch tabs, on the bar above the cursor.
func (v *itemLens) Key(k string) (bool, tea.Cmd) {
	if ok, cmd := v.navKey(k); ok {
		return true, cmd
	}
	if k == "left" || k == "right" || k == "h" || k == "l" {
		if n, prop, ok := v.foldAt(v.l.selected()); ok {
			closed := k == "left" || k == "h"
			if v.closed(n.Markup.ID, prop) != closed {
				v.setFold(n.Markup.ID, prop, closed)
			}
			return true, nil
		}
	}
	if (k == "left" || k == "right" || k == "h" || k == "l") && len(v.bars) > 0 {
		bar := v.bars[0]
		for _, b := range v.bars {
			if b.at <= v.l.cur {
				bar = b
			}
		}
		cur := 0
		openID := v.open[bar.parent]
		for i, t := range bar.tabs {
			if t.ID == openID {
				cur = i
			}
		}
		if openID == "" {
			for i, t := range bar.tabs {
				if p, _, _ := vocab.DecodeTabV1(t.Props); p.Open {
					cur = i
					break
				}
			}
		}
		if k == "left" || k == "h" {
			cur = (cur - 1 + len(bar.tabs)) % len(bar.tabs)
		} else {
			cur = (cur + 1) % len(bar.tabs)
		}
		if a := navAction(v.p.Res, bar.tabs[cur].ID); a != nil {
			return true, v.env.Perform(a, bar.tabs[cur].ID)
		}
		v.open[bar.parent] = bar.tabs[cur].ID
		v.l.set(v.rows())
		v.nav.dirty = true
		return true, nil
	}
	return v.listLens.Key(k)
}

// foldAt finds the part with a twisty whose heading has id: its node and
// its `collapsed` prop.
func (v *itemLens) foldAt(id string) (*page.Node, bool, bool) {
	if id == "" {
		return nil, false, false
	}
	var find func(n *page.Node) (*page.Node, bool, bool)
	find = func(n *page.Node) (*page.Node, bool, bool) {
		for i, c := range n.Children {
			if c.Markup != nil && c.Markup.ID == id {
				f := vocab.PartFolds(n.Children)[i]
				return c, f.Collapsed, f.Foldable
			}
			if r, prop, ok := find(c); r != nil {
				return r, prop, ok
			}
		}
		return nil, false, false
	}
	return find(v.root())
}
