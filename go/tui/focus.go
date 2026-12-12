package tui

import (
	"slices"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func nodeID(n *page.Node) string {
	if n.Block != nil {
		return n.Block.ID
	}
	if n.Markup != nil {
		return n.Markup.ID
	}
	return ""
}

// title is the name of block or markup id for a message or a control:
// its label, or the neutral word "Item". Never the id (core 3).
func (m *Model) title(id string) string {
	if b := m.block(id); b != nil && b.Label != "" {
		return b.Label
	}
	if mk := m.markup(id); mk != nil && mk.Label != "" {
		return mk.Label
	}
	return "Item"
}

func (m *Model) parentOf(id string) string {
	if m.res == nil {
		return ""
	}
	_, p := m.res.Root().Find(id)
	if p == nil {
		return ""
	}
	return nodeID(p)
}

// ancestors returns the markup ids around id, nearest first.
func (m *Model) ancestors(id string) []string {
	var out []string
	for cur := m.parentOf(id); cur != ""; cur = m.parentOf(cur) {
		out = append(out, cur)
	}
	return out
}

// order is the focus order: every markup heading and block in tree order.
func (m *Model) order() []string {
	if m.res == nil {
		return nil
	}
	var out []string
	var walk func(n *page.Node)
	walk = func(n *page.Node) {
		for _, c := range n.Children {
			if c.Markup != nil && isLayout(c.Markup) {
				walk(c)
				continue
			}
			out = append(out, nodeID(c))
			if c.Markup != nil {
				walk(c)
			}
		}
	}
	walk(m.res.Root())
	return out
}

func (m *Model) keepFocus() {
	ids := m.order()
	if len(ids) == 0 || slices.Contains(ids, m.focus) {
		return
	}
	m.focus = ""
	if m.lens == vocab.TypeBoardV1 {
		m.focus = m.boardFirst()
		return
	}
	for _, id := range ids {
		if m.block(id) != nil {
			m.focus = id
			return
		}
	}
	m.focus = ids[0]
}

func (m *Model) moveFocus(k string) {
	if m.lens == vocab.TypeBoardV1 {
		m.boardMove(k)
		return
	}
	ids := m.order()
	if len(ids) == 0 {
		return
	}
	i := slices.Index(ids, m.focus)
	switch k {
	case "up", "left":
		i--
	case "down", "right":
		i++
	case "home":
		i = 0
	case "end":
		i = len(ids) - 1
	}
	m.focus = ids[min(max(i, 0), len(ids)-1)]
}

// isLayout reports whether mk is layout markup (vocabulary 16, core 4):
// markup without a label that is not a form. It draws no heading, adds no
// indent and takes no focus; its children show in block order. This
// client draws stack@1 and grid@1 this way, in one column at
// every width: the list moves the cursor by line, and cells side by side
// would break that.
func isLayout(mk *halyard.Markup) bool { return mk.Layout() && !action.IsForm(mk) }
