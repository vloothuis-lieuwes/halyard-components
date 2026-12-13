package tuilens

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// tabbed wraps a lens for tabbed pages: when every root child is tab@1,
// it draws a tab bar and gives the inner lens a page of the open tab's
// children only. < and > switch tabs. Other pages pass through.
type tabbed struct {
	env    tui.LensEnv
	text   bool // draws the page's lead and footer (vocabulary 15)
	inner  tui.LensView
	lead   []*halyard.Block
	tabs   []*halyard.Markup
	open   string // the user's choice
	active string
	full   *tui.LensPage
	// above is the lines drawn above the inner lens in the last View.
	above int
}

func withTabs(open func(tui.LensEnv) tui.LensView) func(tui.LensEnv) tui.LensView {
	return func(env tui.LensEnv) tui.LensView { return &tabbed{env: env, inner: open(env)} }
}

// withText is withTabs that also draws the page's lead blocks above the
// lens and its footer Markdown below (vocabulary 15). The inner lens gets
// the page without the lead.
func withText(open func(tui.LensEnv) tui.LensView) func(tui.LensEnv) tui.LensView {
	return func(env tui.LensEnv) tui.LensView { return &tabbed{env: env, text: true, inner: open(env)} }
}

// navAction returns the first navigation action of markup id.
func navAction(res *action.Resolver, id string) *halyard.Action {
	for _, a := range res.MarkupActions(id) {
		if a.Kind != halyard.KindSubmit && a.To != "" {
			return a
		}
	}
	return nil
}

// pageText draws a Markdown page prop in at most most lines.
func pageText(p *halyard.Page, prop string, width, most int) []string {
	s, _ := p.Props[prop].(string)
	if s == "" || most <= 0 {
		return nil
	}
	lines := markdown(s, width)
	if len(lines) > most {
		lines = append(lines[:most-1], stDim.Render("…"))
	}
	return lines
}

// tabsOf returns the root tab markup when every root child, page forms
// aside, is a tab (vocabulary 1).
func tabsOf(p *halyard.Page) ([]*page.Node, *page.Node) {
	root, err := page.Tree(p)
	if err != nil {
		return nil, nil
	}
	var tabs []*page.Node
	for _, c := range root.Children {
		switch {
		case isKind(c, vocab.TypeTabV1):
			tabs = append(tabs, c)
		case c.Markup != nil && action.IsForm(c.Markup):
		default:
			return nil, nil
		}
	}
	if len(tabs) == 0 {
		return nil, nil
	}
	return tabs, root
}

func (t *tabbed) SetPage(p *tui.LensPage) {
	t.full = p
	t.lead = nil
	if t.text {
		if root, err := page.Tree(p.Page); err == nil {
			if lead := vocab.Lead(root); len(lead) > 0 {
				ids := map[string]bool{}
				for _, n := range lead {
					t.lead = append(t.lead, n.Block)
					ids[n.Block.ID] = true
				}
				if rest, err := withoutBlocks(p, ids); err == nil {
					p = rest
				}
			}
		}
	}
	if id := toolbarForm(p.Page); id != "" {
		if rest, err := withoutForm(p, id); err == nil {
			p = rest
		}
	}
	nodes, _ := tabsOf(p.Page)
	if nodes == nil {
		t.tabs, t.active = nil, ""
		t.inner.SetPage(p)
		return
	}
	t.tabs = nil
	var openNode *page.Node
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
func subPage(p *tui.LensPage, tab *page.Node) (*tui.LensPage, error) {
	blocks, markup := map[string]bool{}, map[string]bool{}
	var walk func(n *page.Node)
	walk = func(n *page.Node) {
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
		out := page.Clone(pg)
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
	res, err := action.NewResolver(page)
	if err != nil {
		return nil, err
	}
	return &tui.LensPage{Page: page, Res: res, Raw: raw, Problems: p.Problems}, nil
}

func (t *tabbed) View(width, height int, st tui.LensState) string {
	t.above = 0
	if !t.text || t.full == nil {
		return t.tabView(width, height, st)
	}
	head := t.leadLines(width, height/4)
	t.above = len(head)
	foot := pageText(t.full.Page, "footer", width, height/6)
	inner := max(3, height-len(head)-len(foot))
	out := append(head, t.tabView(width, inner, st))
	return strings.Join(append(out, foot...), "\n")
}

func (t *tabbed) tabView(width, height int, st tui.LensState) string {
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
	t.above++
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
		// A closed tab with a navigation action opens its page
		// (vocabulary 14); else it shows its children.
		if a := navAction(t.full.Res, t.tabs[cur].ID); a != nil {
			return true, t.env.Perform(a, t.tabs[cur].ID)
		}
		t.open = t.tabs[cur].ID
		t.SetPage(t.full)
		return true, nil
	}
	return t.inner.Key(k)
}

func (t *tabbed) Selected() string { return t.inner.Selected() }

// SelectedLines gives the inner lens's selected lines below the page text
// and the tab bar (tui.LensLines).
func (t *tabbed) SelectedLines() (first, count int, ok bool) {
	in, has := t.inner.(tui.LensLines)
	if !has {
		return 0, 0, false
	}
	first, count, ok = in.SelectedLines()
	return t.above + first, count, ok
}

func (t *tabbed) Select(id string) bool { return t.inner.Select(id) }

func (t *tabbed) Controls(a *halyard.Action, subject string) bool {
	c, ok := t.inner.(tui.LensControls)
	return ok && c.Controls(a, subject)
}

func (t *tabbed) Activate() (bool, tea.Cmd) {
	if a, ok := t.inner.(tui.LensActivator); ok {
		return a.Activate()
	}
	return false, nil
}

// leadLines draws the lead blocks in at most most lines. A text@1 there is
// view text, so its label is not shown (vocabulary 15).
func (t *tabbed) leadLines(width, most int) []string {
	var out []string
	for _, b := range t.lead {
		out = append(out, wrapHanging(tui.Clip(t.env.Renderers.DrawBlockTitled(b, width, false, true), 64<<10), width)...)
	}
	if most > 0 && len(out) > most {
		out = append(out[:most-1], stDim.Render("…"))
	}
	return out
}

// withoutBlocks is p without the blocks in ids.
func withoutBlocks(p *tui.LensPage, ids map[string]bool) (*tui.LensPage, error) {
	return without(p, ids, nil)
}

// withoutForm returns p without form markup id and what it holds: the
// toolbar form, which the core draws as the filter line.
func withoutForm(p *tui.LensPage, id string) (*tui.LensPage, error) {
	root, err := page.Tree(p.Page)
	if err != nil {
		return nil, err
	}
	blocks, marks := map[string]bool{}, map[string]bool{}
	var walk func(n *page.Node, in bool)
	walk = func(n *page.Node, in bool) {
		in = in || n.Markup != nil && n.Markup.ID == id
		if in && n.Block != nil {
			blocks[n.Block.ID] = true
		}
		if in && n.Markup != nil {
			marks[n.Markup.ID] = true
		}
		for _, c := range n.Children {
			walk(c, in)
		}
	}
	walk(root, false)
	return without(p, blocks, marks)
}

// without returns p without the blocks and markup with the ids given.
func without(p *tui.LensPage, ids, marks map[string]bool) (*tui.LensPage, error) {
	cut := func(pg *halyard.Page) *halyard.Page {
		out := page.Clone(pg)
		out.Blocks = out.Blocks[:0]
		for _, b := range pg.Blocks {
			if !ids[b.ID] {
				out.Blocks = append(out.Blocks, b)
			}
		}
		if len(marks) > 0 {
			out.Markup = out.Markup[:0]
			for _, m := range pg.Markup {
				if !marks[m.ID] {
					out.Markup = append(out.Markup, m)
				}
			}
		}
		return out
	}
	page, raw := cut(p.Page), cut(p.Raw)
	res, err := action.NewResolver(page)
	if err != nil {
		return nil, err
	}
	return &tui.LensPage{Page: page, Res: res, Raw: raw, Problems: p.Problems}, nil
}
