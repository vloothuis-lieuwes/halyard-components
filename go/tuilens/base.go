package tuilens

import (
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// base holds what every lens keeps of its page.
type base struct {
	env tui.LensEnv
	p   *tui.LensPage
	raw *action.Resolver // built from p.Raw, for paths only
	// rawLabels and rawBlocks index p.Raw per change.
	rawLabels map[string]string
	rawBlocks map[string]*halyard.Block
	// ticked holds the Markdown a text@1 block shows while a tick of it
	// is sent, by block id (vocabulary 5.3).
	ticked map[string]string
	// redraw drops the drawn rows, after ticked changes.
	redraw func()
}

func (b *base) setPage(p *tui.LensPage) {
	b.p = p
	b.ticked = nil // the page shows the stored state
	b.raw, _ = action.NewResolver(p.Raw)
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

func (b *base) root() *page.Node { return b.p.Res.Root() }

// navAction returns the first navigation action of block id: it has a
// `to` and is not a submit (vocabulary 11.1).
func (b *base) navAction(id string) *halyard.Action {
	for _, a := range b.p.Res.BlockActions(id) {
		if a.Kind != halyard.KindSubmit && a.To != "" && a.Scope.Level != halyard.LevelGesture {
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

func isKind(n *page.Node, kind string) bool {
	return n.Markup != nil && n.Markup.Kind == kind
}

func isType(n *page.Node, typ string) bool {
	return n.Block != nil && n.Block.Type == typ
}

// blockItem draws a block with its registered view.
func (b *base) blockItem(blk *halyard.Block, indent string) item {
	return b.titledItem(blk, indent, false)
}

// titledItem draws a block with its registered view; titled tells the
// view that the header just above already shows the block's name.
func (b *base) titledItem(blk *halyard.Block, indent string, titled bool) item {
	r := b.env.Renderers
	return item{id: blk.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
		shown := blk
		if md, ok := b.ticked[blk.ID]; ok {
			shown = withMarkdown(blk, md)
		}
		return blockLines(r, shown, w, sel, marked, indent, b.p.Problems[blk.ID], titled)
	}}
}

// soleTitled reports whether markup m holds only one block, named as m:
// its header then names the block too.
func soleTitled(m *halyard.Markup, children []*page.Node) bool {
	return len(children) == 1 && children[0].Block != nil && m.Name() != "" && children[0].Block.Label == m.Name()
}

// titledChild reports whether the header of n, just above its child i,
// already names it: the only block of n, or a text@1 that comes first, as
// its label is a heading too.
func titledChild(n *page.Node, i int) bool {
	if i > 0 || n.Markup == nil {
		return false
	}
	c := n.Children[0]
	return soleTitled(n.Markup, n.Children) || isType(c, vocab.TypeTextV1) && n.Markup.Name() != "" && c.Block.Label == n.Markup.Name()
}

// leadItem draws a block above the body of a lens. A text@1 there is view
// text, so its label is not shown (vocabulary 15).
func (b *base) leadItem(blk *halyard.Block) item {
	return b.titledItem(blk, "", blk.Type == vocab.TypeTextV1)
}

// blockLines draws a block through the renderers, with the selection and
// bulk marks in the gutter.
func blockLines(r *tui.Renderers, blk *halyard.Block, w int, sel, marked bool, indent string, problem, titled bool) []string {
	width := max(10, w-2-len(indent))
	lines := wrapHanging(tui.Clip(r.DrawBlockTitled(blk, width, sel, titled), 64<<10), width)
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
	// selFirst and selCount are the selected row's lines in the last View.
	selFirst, selCount int
}

func (v *listLens) SetPage(p *tui.LensPage) {
	v.setPage(p)
	v.redraw = func() { v.l.cache = map[cacheKey][]string{} }
	v.l.set(v.build())
}

func (v *listLens) View(width, height int, st tui.LensState) string {
	return idle(v.view(width, height, st), st.Focused)
}

func (v *listLens) view(width, height int, st tui.LensState) string {
	v.height = height
	var lines []string
	if v.head != nil {
		lines = v.head(width)
	}
	v.l.selCount = 0
	head := len(lines)
	lines = append(lines, v.l.view(width, height-len(lines), st.Marked)...)
	v.selFirst, v.selCount = head+v.l.selFirst, v.l.selCount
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
	if k == "x" {
		if board, a := v.placement(v.l.selected()); a != nil {
			return true, v.choosePlacement(v.l.selected(), board, a)
		}
		cmd, ok := v.chooseTick(v.l.selected())
		return ok, cmd
	}
	return v.l.key(k, v.height-2), nil
}

// links returns the link choices of block id, read from the raw page:
// its field links, its step links, then the links of its Markdown. The labels are
// cleaned.
func (b *base) links(id string) []tui.Choice {
	rb := b.rawBlock(id)
	if rb == nil {
		return nil
	}
	out := fieldLinkChoices(b.env, rb)
	out = append(out, stepChoices(b.env, rb)...)
	if md, _ := rb.Props["markdown"].(string); md != "" {
		out = append(out, linkChoices(b.env, linksOf(md))...)
	}
	return out
}

// fieldLinkChoices returns a choice per field link of raw block rb whose
// field has a value (vocabulary 2). Only http and https links open, in
// the browser after asking; OpenURL cannot open a mailto link, so the
// block shows its address only. Fields with tags have no link.
func fieldLinkChoices(env tui.LensEnv, rb *halyard.Block) []tui.Choice {
	var fs []baseline.Field
	var links []vocab.Fieldlink
	var tags []vocab.Fieldtag
	props := map[string]any(rb.Props)
	switch rb.Type {
	case vocab.TypeRecordV1:
		p, _, _ := vocab.DecodeRecordV1(props)
		fs, links, tags = p.Fields, p.FieldLinks, p.FieldTags
	default:
		return nil
	}
	var out []tui.Choice
	for i, f := range fs {
		if i == maxFields {
			break
		}
		if f.Value == "" || len(vocab.FieldTags(tags, f.Field)) > 0 {
			continue
		}
		href, kind := vocab.FieldLink(links, f.Field)
		if kind != vocab.LinkWeb {
			continue
		}
		label := one(f.Label) + ": " + one(f.Value) + "  " + one(href) + " ↗"
		out = append(out, tui.Choice{Label: label, Run: func() tea.Cmd { return env.OpenURL(href) }})
	}
	return out
}

func (v *listLens) Selected() string { return v.l.selected() }

// SelectedLines gives the lines of the selected row in the last View, for
// a review capture (tui.LensLines).
func (v *listLens) SelectedLines() (first, count int, ok bool) {
	return v.selFirst, v.selCount, v.selCount > 0
}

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
func (b *base) outline(n *page.Node, depth int, items []item) []item {
	ind := ""
	for range min(depth, 8) {
		ind += "  "
	}
	for i, c := range n.Children {
		if c.Block != nil {
			items = append(items, b.titledItem(c.Block, ind, titledChild(n, i)))
			continue
		}
		items = append(items, b.markupItem(c.Markup, depth, ind))
		items = b.outline(c, depth+1, items)
	}
	return items
}
