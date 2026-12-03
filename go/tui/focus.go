package tui

import (
	"slices"

	halyard "github.com/sourcehaven-bv/halyard/go"

	"github.com/sourcehaven-bv/halyard-components/go/vocab"
)

func nodeID(n *halyard.Node) string {
	if n.Block != nil {
		return n.Block.ID
	}
	if n.Markup != nil {
		return n.Markup.ID
	}
	return ""
}

func orID(title, id string) string {
	if title != "" {
		return title
	}
	return id
}

func (m *Model) title(id string) string {
	if b := m.block(id); b != nil {
		return orID(b.Props.Title(), id)
	}
	if mk := m.markup(id); mk != nil {
		return orID(mk.Props.Title(), id)
	}
	return id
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
	var walk func(n *halyard.Node)
	walk = func(n *halyard.Node) {
		for _, c := range n.Children {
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
	if m.lens == vocab.LensBoard {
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
	if m.lens == vocab.LensBoard {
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
