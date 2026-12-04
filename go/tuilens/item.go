package tuilens

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// itemLens draws item@1, and the outline of any page with tabs: sections
// with headings, tab bars with only the open tab's children (vocabulary
// 11.5), and download links as rows that save the file.
type itemLens struct {
	listLens
	open map[string]string // tab bar parent id → open tab id, the user's choice
	bars []tabBar
}

type tabBar struct {
	parent string
	tabs   []*halyard.Markup
	at     int // item index of the bar
}

func newItem(env tui.LensEnv) tui.LensView {
	v := &itemLens{open: map[string]string{}}
	v.env = env
	v.build = v.rows
	return v
}

func (v *itemLens) rows() []item {
	v.bars = nil
	items := v.walk(v.root(), "", 0, nil)
	return v.downloads(items)
}

func (v *itemLens) walk(n *halyard.Node, parent string, depth int, items []item) []item {
	ind := strings.Repeat("  ", min(depth, 8))
	var tabs []*halyard.Node
	for _, c := range n.Children {
		if isKind(c, vocab.TypeTabV1) {
			tabs = append(tabs, c)
		}
	}
	barDone := false
	for _, c := range n.Children {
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
			items = append(items, v.blockItem(c.Block, ind))
		default:
			if depth == 0 && len(items) > 0 {
				items = append(items, blank())
			}
			items = append(items, v.markupItem(c.Markup, depth, ind))
			items = v.walk(c, c.Markup.ID, depth+1, items)
		}
	}
	return items
}

// openTab is the open tab of a bar: the user's choice while that tab is on
// the page, else the first with open, else the first.
func (v *itemLens) openTab(parent string, tabs []*halyard.Node) string {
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
		if !manifest.SameType(l.Kind, vocab.TypeDownloadV1) {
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

// Key switches tabs with left and right, on the bar above the cursor.
func (v *itemLens) Key(k string) (bool, tea.Cmd) {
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
		return true, nil
	}
	return v.listLens.Key(k)
}
