package tuilens

import (
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// newThread draws thread@1: messages oldest first, day groups as
// headings, starting at the end and following new messages while the user
// is at the end (vocabulary 11.4).
func newThread(env tui.LensEnv) tui.LensView {
	t := &listLens{}
	t.env = env
	t.l.follow = true
	t.l.cur = 1 << 30
	t.build = func() []item {
		var items []item
		for _, c := range t.root().Children {
			if c.Markup != nil {
				items = append(items, t.markupItem(c.Markup, 0, ""))
				for _, m := range c.Children {
					if m.Block != nil {
						items = append(items, t.messageItem(m.Block))
					}
				}
				continue
			}
			if c.Block.Type == vocab.TypeStepsV1 {
				// Steps come first, such as the session's states (vocabulary 11.4).
				items = append(items, t.blockItem(c.Block, ""), blank())
				continue
			}
			items = append(items, t.messageItem(c.Block))
		}
		return items
	}
	return t
}

func (b *base) messageItem(blk *halyard.Block) item {
	p, _, ok := vocab.DecodeMessageV1(blk.Props)
	if !ok {
		return b.blockItem(blk, "")
	}
	return item{id: blk.ID, selectable: true, draw: func(w int, sel, marked bool) []string {
		lines := messageLines(blk.Name(), p, w-4)
		out := make([]string, 0, len(lines)+1)
		for i, l := range lines {
			g := "  "
			if sel {
				g = tui.Styles.Marker.Render("▌ ")
			} else if i == 0 && marked {
				g = stMarked.Render("◆ ")
			}
			out = append(out, g+l)
		}
		return append(out, "")
	}}
}

// newDashboard draws dashboard@1 in one column, as the vocabulary says a
// terminal does: each tile a header, then its blocks.
func newDashboard(env tui.LensEnv) tui.LensView {
	d := &listLens{}
	d.env = env
	d.build = func() []item {
		var items []item
		for i, c := range d.root().Children {
			if c.Markup == nil {
				items = append(items, d.blockItem(c.Block, ""))
				continue
			}
			if i > 0 {
				items = append(items, blank())
			}
			items = append(items, d.tileItem(c.Markup))
			for _, b := range c.Children {
				if b.Block != nil {
					items = append(items, d.blockItem(b.Block, "  "))
				}
			}
		}
		return items
	}
	return d
}

func (b *base) tileItem(m *halyard.Markup) item {
	r := b.env.Renderers
	return item{id: m.ID, selectable: true, draw: func(w int, sel, _ bool) []string {
		title := strings.ReplaceAll(r.DrawMarkup(m, w-4, 0), "\n", " ")
		rule := strings.Repeat("─", max(0, w-4-len([]rune(m.Name()))))
		g := "  "
		if sel {
			g = tui.Styles.Marker.Render("▌ ")
		}
		return []string{g + cut(title+" "+stDim.Render(rule), w-2)}
	}}
}
