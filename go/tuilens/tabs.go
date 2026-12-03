package tuilens

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// tabbed wraps a lens for tabbed pages: when every root child is tab@1,
// it draws a tab bar and gives the inner lens a page of the open tab's
// children only. < and > switch tabs. Other pages pass through.
type tabbed struct {
	inner  tui.LensView
	tabs   []*halyard.Markup
	open   string // the user's choice
	active string
	full   *tui.LensPage
}

func withTabs(open func(tui.LensEnv) tui.LensView) func(tui.LensEnv) tui.LensView {
	return func(env tui.LensEnv) tui.LensView { return &tabbed{inner: open(env)} }
}

// tabsOf returns the root tab markup when every root child is a tab.
func tabsOf(p *halyard.Page) ([]*halyard.Node, *halyard.Node) {
	root, err := halyard.Tree(p)
	if err != nil || len(root.Children) == 0 {
		return nil, nil
	}
	for _, c := range root.Children {
		if !isKind(c, vocab.TypeTabV1) {
			return nil, nil
		}
	}
	return root.Children, root
}

func (t *tabbed) SetPage(p *tui.LensPage) {
	t.full = p
	nodes, _ := tabsOf(p.Page)
	if nodes == nil {
		t.tabs, t.active = nil, ""
		t.inner.SetPage(p)
		return
	}
	t.tabs = nil
	var openNode *halyard.Node
	for _, n := range nodes {
		t.tabs = append(t.tabs, n.Markup)
		if n.Markup.ID == t.open {
			openNode = n
		}
	}
	if openNode == nil {
		openNode = nodes[0]
		for _, n := range nodes {
			if tp, _, _ := vocab.DecodeTabV1(n.Markup.Props); tp.Open {
				openNode = n
				break
			}
		}
	}
	t.active = openNode.Markup.ID
	sub, err := subPage(p, openNode)
	if err != nil {
		t.inner.SetPage(p)
		return
	}
	t.inner.SetPage(sub)
}

// subPage is the page of one tab's children, for the inner lens.
func subPage(p *tui.LensPage, tab *halyard.Node) (*tui.LensPage, error) {
	blocks, markup := map[string]bool{}, map[string]bool{}
	var walk func(n *halyard.Node)
	walk = func(n *halyard.Node) {
		for _, c := range n.Children {
			if c.Block != nil {
				blocks[c.Block.ID] = true
				continue
			}
			markup[c.Markup.ID] = true
			walk(c)
		}
	}
	walk(tab)
	cut := func(pg *halyard.Page) *halyard.Page {
		out := halyard.Clone(pg)
		out.Blocks = out.Blocks[:0]
		for _, b := range pg.Blocks {
			if blocks[b.ID] {
				out.Blocks = append(out.Blocks, b)
			}
		}
		out.Markup = nil
		for _, m := range pg.Markup {
			if markup[m.ID] {
				if m.Parent == tab.Markup.ID {
					m.Parent = ""
				}
				out.Markup = append(out.Markup, m)
			}
		}
		out.Links = nil
		for _, l := range pg.Links {
			if blocks[l.From] && blocks[l.To] {
				out.Links = append(out.Links, l)
			}
		}
		return out
	}
	page, raw := cut(p.Page), cut(p.Raw)
	res, err := halyard.NewResolver(page)
	if err != nil {
		return nil, err
	}
	return &tui.LensPage{Page: page, Res: res, Raw: raw, Problems: p.Problems}, nil
}

func (t *tabbed) View(width, height int, st tui.LensState) string {
	if t.tabs == nil {
		return t.inner.View(width, height, st)
	}
	var parts []string
	for _, m := range t.tabs {
		tp, _, _ := vocab.DecodeTabV1(m.Props)
		label := m.Name()
		if tp.Count >= 0 {
			label += fmt.Sprintf(" %d", tp.Count)
		}
		if m.ID == t.active {
			parts = append(parts, stSel.Render(" "+label+" "))
		} else {
			parts = append(parts, stDim.Render(" "+label+" "))
		}
	}
	bar := cut(strings.Join(parts, " ")+stDim.Render("  </> tabs"), width)
	return bar + "\n" + t.inner.View(width, height-1, st)
}

func (t *tabbed) Key(k string) (bool, tea.Cmd) {
	if t.tabs != nil && (k == "<" || k == ">") {
		cur := 0
		for i, m := range t.tabs {
			if m.ID == t.active {
				cur = i
			}
		}
		if k == "<" {
			cur = (cur - 1 + len(t.tabs)) % len(t.tabs)
		} else {
			cur = (cur + 1) % len(t.tabs)
		}
		t.open = t.tabs[cur].ID
		t.SetPage(t.full)
		return true, nil
	}
	return t.inner.Key(k)
}

func (t *tabbed) Selected() string { return t.inner.Selected() }

func (t *tabbed) Select(id string) bool { return t.inner.Select(id) }

func (t *tabbed) Activate() (bool, tea.Cmd) {
	if a, ok := t.inner.(tui.LensActivator); ok {
		return a.Activate()
	}
	return false, nil
}
