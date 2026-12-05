package tuilens

import (
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/tui"
)

// base holds what every lens keeps of its page.
type base struct {
	env tui.LensEnv
	p   *tui.LensPage
	raw *halyard.Resolver // built from p.Raw, for paths only
	// rawLabels and rawBlocks index p.Raw per change.
	rawLabels map[string]string
	rawBlocks map[string]*halyard.Block
}

func (b *base) setPage(p *tui.LensPage) {
	b.p = p
	b.raw, _ = halyard.NewResolver(p.Raw)
	b.rawLabels = make(map[string]string, len(p.Raw.Markup))
	for i := range p.Raw.Markup {
		b.rawLabels[p.Raw.Markup[i].ID] = p.Raw.Markup[i].Label
	}
	b.rawBlocks = make(map[string]*halyard.Block, len(p.Raw.Blocks))
	for i := range p.Raw.Blocks {
		b.rawBlocks[p.Raw.Blocks[i].ID] = &p.Raw.Blocks[i]
	}
}

func (b *base) page() *halyard.Page { return b.p.Page }

func (b *base) root() *halyard.Node { return b.p.Res.Root() }

// navAction returns the first navigation action of block id: it has a
// `to`, no form and no submit (vocabulary 11.1).
func (b *base) navAction(id string) *halyard.Action {
	for _, a := range b.p.Res.BlockActions(id) {
		if a.Kind != halyard.KindSubmit && a.To != "" && len(a.Form) == 0 && a.Scope.Level != halyard.LevelGesture {
			return a
		}
	}
	return nil
}

// rawAction returns the action as the server sent it.
func (b *base) rawAction(a *halyard.Action) *halyard.Action {
	i := slices.IndexFunc(b.p.Raw.Actions, func(x halyard.Action) bool { return x.ID == a.ID })
	if i < 0 {
		return a
	}
	return &b.p.Raw.Actions[i]
}

// navPath returns the path the first navigation action of block id opens,
// built from the raw page.
func (b *base) navPath(id string) string {
	a := b.navAction(id)
	if a == nil || b.raw == nil {
		return ""
	}
	to, ok := b.raw.Fill(b.rawAction(a), id, "")
	if !ok {
		return ""
	}
	return to
}

// rawLabel returns the label markup id has on the raw page: empty when the
// server sent none.
func (b *base) rawLabel(id string) string { return b.rawLabels[id] }

// rawBlock returns block id as the server sent it.
func (b *base) rawBlock(id string) *halyard.Block { return b.rawBlocks[id] }

func isKind(n *halyard.Node, kind string) bool {
	return n.Markup != nil && manifest.SameType(n.Markup.Kind, kind)
}

func isType(n *halyard.Node, typ string) bool {
	return n.Block != nil && manifest.SameType(n.Block.Type, typ)
}

// blockItem draws a block with its registered view.
func (b *base) blockItem(blk *halyard.Block, indent string) item {
	r := b.env.Renderers
	return item{id: blk.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
		return blockLines(r, blk, w, sel, marked, indent, b.p.Problems[blk.ID])
	}}
}

// blockLines draws a block through the renderers, with the selection and
// bulk marks in the gutter.
func blockLines(r *tui.Renderers, blk *halyard.Block, w int, sel, marked bool, indent string, problem bool) []string {
	s := r.DrawBlock(blk, max(10, w-2-len(indent)), sel)
	lines := wrap(tui.Clip(s, 64<<10), max(10, w-2-len(indent)), "")
	if len(lines) > 200 {
		lines = append(lines[:200], stDim.Render("…"))
	}
	if problem {
		lines = append(lines, tui.Styles.Problem.Render("⚠ see below"))
	}
	out := make([]string, len(lines))
	for i, l := range lines {
		g := "  "
		switch {
		case i == 0 && marked && sel:
			g = tui.Styles.Marker.Render("▌◆")
		case i == 0 && marked:
			g = stMarked.Render(" ◆")
		case sel:
			g = tui.Styles.Marker.Render("▌ ")
		}
		out[i] = g + indent + l
	}
	return out
}

// markupItem draws a markup header.
func (b *base) markupItem(m *halyard.Markup, depth int, indent string) item {
	r := b.env.Renderers
	return item{id: m.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
		s := strings.ReplaceAll(r.DrawMarkup(m, w-2-len(indent), depth), "\n", " ")
		g := "  "
		if sel {
			g = tui.Styles.Marker.Render("▌ ")
		}
		return []string{g + indent + cut(s, w-2-len(indent))}
	}}
}

func blank() item {
	return item{draw: func(int, bool, bool) []string { return []string{""} }}
}

// listLens is the shared shape of the vertical lenses: build makes the
// rows from the page.
type listLens struct {
	base
	l     list
	build func() []item
	// head draws lines pinned above the rows, such as table headings.
	head   func(width int) []string
	height int
}

func (v *listLens) SetPage(p *tui.LensPage) {
	v.setPage(p)
	v.l.set(v.build())
}

func (v *listLens) View(width, height int, st tui.LensState) string {
	v.height = height
	v.l.hideSel = !st.Focused
	var lines []string
	if v.head != nil {
		lines = v.head(width)
	}
	lines = append(lines, v.l.view(width, height-len(lines), st.Marked)...)
	if len(v.l.items) == 0 {
		lines = append(lines, stDim.Render("  Nothing here yet."))
	}
	return joinLines(lines, height)
}

func (v *listLens) Key(k string) (bool, tea.Cmd) {
	if k == "o" {
		if cs := v.links(v.l.selected()); len(cs) > 0 {
			return true, v.env.Choose("Links", cs)
		}
		return false, nil
	}
	return v.l.key(k, v.height-2), nil
}

// links returns the link choices of the Markdown props of block id, read
// from the raw page; the labels are cleaned.
func (b *base) links(id string) []tui.Choice {
	rb := b.rawBlock(id)
	if rb == nil {
		return nil
	}
	md, _ := rb.Props["markdown"].(string)
	if md == "" {
		return nil
	}
	return linkChoices(b.env, linksOf(md))
}

func (v *listLens) Selected() string { return v.l.selected() }

func (v *listLens) Select(id string) bool { return v.l.selectID(id) }

// Activate runs a row's own action, such as a download or an external
// entry.
func (v *listLens) Activate() (bool, tea.Cmd) {
	it, ok := v.l.current()
	if !ok || it.act == nil {
		return false, nil
	}
	return true, it.act()
}

// outline adds the rows of node n's children: markup headers and blocks,
// nested by depth.
func (b *base) outline(n *halyard.Node, depth int, items []item) []item {
	ind := ""
	for range min(depth, 8) {
		ind += "  "
	}
	for _, c := range n.Children {
		if c.Block != nil {
			items = append(items, b.blockItem(c.Block, ind))
			continue
		}
		items = append(items, b.markupItem(c.Markup, depth, ind))
		items = b.outline(c, depth+1, items)
	}
	return items
}
